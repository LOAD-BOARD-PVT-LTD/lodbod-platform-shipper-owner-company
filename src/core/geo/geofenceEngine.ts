import type { GeoCoordinate } from "@/core/contracts/domain";
import { distancePointToPolylineMeters } from "./matchingEngine";
import type {
  GeofenceEvent,
  GeofenceZone,
  GpsSpoofingSignal,
  TelemetryAssessment,
  TrackingHealthStatus,
} from "./types";

function haversineMeters(a: GeoCoordinate, b: GeoCoordinate): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function classifyTrackingHealth(
  lastTimestampIso?: string | null,
  nowMs = Date.now(),
  onlineThresholdSec = 120,
  staleThresholdSec = 900
): { status: TrackingHealthStatus; ageSeconds: number | null } {
  if (!lastTimestampIso) {
    return { status: "UNAVAILABLE", ageSeconds: null };
  }
  const tsMs = Date.parse(lastTimestampIso);
  if (!Number.isFinite(tsMs)) {
    return { status: "UNAVAILABLE", ageSeconds: null };
  }
  const ageSeconds = Math.max(0, Math.round((nowMs - tsMs) / 1000));
  if (ageSeconds <= onlineThresholdSec) return { status: "ONLINE", ageSeconds };
  if (ageSeconds <= staleThresholdSec) return { status: "STALE", ageSeconds };
  return { status: "OFFLINE", ageSeconds };
}

export function detectGpsSpoofingSignals(params: {
  current: GeoCoordinate & { speedKmh: number; accuracyMeters?: number | null; timestamp?: string | null };
  previous?: GeoCoordinate & { timestamp?: string | null };
  nowMs?: number;
}): GpsSpoofingSignal[] {
  const signals: GpsSpoofingSignal[] = [];
  const nowMs = params.nowMs ?? Date.now();
  const { current, previous } = params;

  if (current.speedKmh > 140) {
    signals.push({
      code: "IMPOSSIBLE_SPEED",
      severity: "HIGH",
      message: `Reported speed ${Math.round(current.speedKmh)} km/h exceeds realistic freight highway limit.`,
    });
  }

  if (
    current.accuracyMeters !== undefined &&
    current.accuracyMeters !== null &&
    (current.accuracyMeters === 0 || current.accuracyMeters > 250)
  ) {
    signals.push({
      code: "ACCURACY_ANOMALY",
      severity: current.accuracyMeters === 0 ? "MEDIUM" : "LOW",
      message:
        current.accuracyMeters === 0
          ? "Zero-meter reported accuracy can indicate mock/spoofed GPS injection."
          : `Weak GPS fix accuracy (±${Math.round(current.accuracyMeters)} m).`,
    });
  }

  if (current.timestamp) {
    const curMs = Date.parse(current.timestamp);
    if (Number.isFinite(curMs) && curMs - nowMs > 60_000) {
      signals.push({
        code: "FUTURE_TIMESTAMP",
        severity: "HIGH",
        message: "GPS timestamp is ahead of server clock by more than 60 seconds.",
      });
    }

    if (previous?.timestamp && Number.isFinite(curMs)) {
      const prevMs = Date.parse(previous.timestamp);
      const dtSec = (curMs - prevMs) / 1000;
      if (Number.isFinite(prevMs) && dtSec > 1) {
        const distMeters = haversineMeters(previous, current);
        const impliedKmh = (distMeters / dtSec) * 3.6;
        if (distMeters > 1000 && impliedKmh > 160) {
          signals.push({
            code: "TELEPORT_JUMP",
            severity: "HIGH",
            message: `Location jumped ${(distMeters / 1000).toFixed(1)} km in ${Math.round(dtSec)}s (${Math.round(impliedKmh)} km/h).`,
          });
        }
      }
    }
  }

  return signals;
}

export function evaluateGeofenceProximity(params: {
  vehicleId: number;
  vehicleNumber: string;
  position: GeoCoordinate;
  zones: GeofenceZone[];
  previouslyInsideIds?: string[];
  timestamp?: string;
}): { insideZoneIds: string[]; events: GeofenceEvent[] } {
  const prevSet = new Set(params.previouslyInsideIds ?? []);
  const insideZoneIds: string[] = [];
  const events: GeofenceEvent[] = [];
  const ts = params.timestamp ?? new Date().toISOString();

  for (const zone of params.zones) {
    const dist = haversineMeters(params.position, { lat: zone.lat, lng: zone.lng });
    const inside = dist <= zone.radiusMeters;
    if (inside) {
      insideZoneIds.push(zone.id);
      if (!prevSet.has(zone.id)) {
        events.push({
          id: `arr-${params.vehicleId}-${zone.id}`,
          vehicleId: params.vehicleId,
          vehicleNumber: params.vehicleNumber,
          zoneId: zone.id,
          zoneKind: zone.kind,
          zoneName: zone.name,
          eventType: "ARRIVAL",
          distanceMeters: Math.round(dist),
          timestamp: ts,
          message: `${params.vehicleNumber} entered ${zone.kind.toLowerCase()} geofence "${zone.name}"`,
        });
      }
    } else if (prevSet.has(zone.id)) {
      events.push({
        id: `dep-${params.vehicleId}-${zone.id}`,
        vehicleId: params.vehicleId,
        vehicleNumber: params.vehicleNumber,
        zoneId: zone.id,
        zoneKind: zone.kind,
        zoneName: zone.name,
        eventType: "DEPARTURE",
        distanceMeters: Math.round(dist),
        timestamp: ts,
        message: `${params.vehicleNumber} departed ${zone.kind.toLowerCase()} geofence "${zone.name}"`,
      });
    }
  }

  return { insideZoneIds, events };
}

export function evaluateRouteDeviation(
  position: GeoCoordinate,
  plannedRoute: GeoCoordinate[],
  thresholdMeters = 1_500
): { deviationMeters: number | null; isDeviated: boolean } {
  if (plannedRoute.length < 2) {
    return { deviationMeters: null, isDeviated: false };
  }
  const deviationMeters = Math.round(distancePointToPolylineMeters(position, plannedRoute));
  return {
    deviationMeters,
    isDeviated: deviationMeters > thresholdMeters,
  };
}

export function detectProlongedStop(params: {
  speedKmh: number;
  stationarySinceIso?: string | null;
  nowMs?: number;
  thresholdMinutes?: number;
}): { stoppedMinutes: number | null; isProlonged: boolean } {
  if (params.speedKmh > 3) {
    return { stoppedMinutes: 0, isProlonged: false };
  }
  if (!params.stationarySinceIso) {
    return { stoppedMinutes: null, isProlonged: false };
  }
  const startMs = Date.parse(params.stationarySinceIso);
  if (!Number.isFinite(startMs)) {
    return { stoppedMinutes: null, isProlonged: false };
  }
  const nowMs = params.nowMs ?? Date.now();
  const stoppedMinutes = Math.max(0, Math.round((nowMs - startMs) / 60_000));
  return {
    stoppedMinutes,
    isProlonged: stoppedMinutes >= (params.thresholdMinutes ?? 30),
  };
}

export function recalculateLiveEta(
  current: GeoCoordinate,
  destination: GeoCoordinate,
  currentSpeedKmh?: number
): string {
  const roadKm = (haversineMeters(current, destination) / 1000) * 1.25;
  if (roadKm < 0.5) return "Arriving now";
  const effectiveSpeed = Math.max(22, Math.min(75, currentSpeedKmh && currentSpeedKmh > 12 ? currentSpeedKmh : 38));
  const totalMinutes = Math.max(1, Math.round((roadKm / effectiveSpeed) * 60));
  if (totalMinutes < 60) return `~${totalMinutes} min`;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return m > 0 ? `~${h}h ${m}m` : `~${h}h`;
}

export function assessVehicleTelemetry(params: {
  vehicleId: number;
  vehicleNumber: string;
  position: GeoCoordinate;
  speedKmh: number;
  timestamp?: string | null;
  accuracyMeters?: number | null;
  zones?: GeofenceZone[];
  plannedRoute?: GeoCoordinate[];
  destination?: GeoCoordinate;
  nowMs?: number;
}): TelemetryAssessment {
  const health = classifyTrackingHealth(params.timestamp, params.nowMs);
  const spoofingSignals = detectGpsSpoofingSignals({
    current: {
      ...params.position,
      speedKmh: params.speedKmh,
      accuracyMeters: params.accuracyMeters,
      timestamp: params.timestamp,
    },
    nowMs: params.nowMs,
  });
  const proximity = evaluateGeofenceProximity({
    vehicleId: params.vehicleId,
    vehicleNumber: params.vehicleNumber,
    position: params.position,
    zones: params.zones ?? [],
    timestamp: params.timestamp ?? undefined,
  });
  const dev = evaluateRouteDeviation(params.position, params.plannedRoute ?? []);
  const stop = detectProlongedStop({
    speedKmh: params.speedKmh,
    stationarySinceIso: params.speedKmh <= 3 ? params.timestamp : null,
    nowMs: params.nowMs,
  });

  return {
    vehicleId: params.vehicleId,
    vehicleNumber: params.vehicleNumber,
    healthStatus: health.status,
    ageSeconds: health.ageSeconds,
    accuracyMeters: params.accuracyMeters ?? null,
    speedKmh: params.speedKmh,
    spoofingSignals,
    insideZones: proximity.insideZoneIds,
    routeDeviationMeters: dev.deviationMeters,
    isDeviated: dev.isDeviated,
    prolongedStopMinutes: stop.stoppedMinutes,
    etaText: params.destination
      ? recalculateLiveEta(params.position, params.destination, params.speedKmh)
      : null,
  };
}
