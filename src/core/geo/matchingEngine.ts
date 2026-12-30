import type { GeoCoordinate } from "@/core/contracts/domain";
import type {
  BackhaulMatchResult,
  MapBounds,
  MarketplaceLoad,
  MarketplaceTruck,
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

function pointToSegmentDistanceMeters(
  point: GeoCoordinate,
  start: GeoCoordinate,
  end: GeoCoordinate
): number {
  const refLatRad = (point.lat * Math.PI) / 180;
  const mPerDegLat = 111_320;
  const mPerDegLng = 111_320 * Math.cos(refLatRad);

  const px = (point.lng - start.lng) * mPerDegLng;
  const py = (point.lat - start.lat) * mPerDegLat;
  const bx = (end.lng - start.lng) * mPerDegLng;
  const by = (end.lat - start.lat) * mPerDegLat;
  const segLenSq = bx * bx + by * by;

  if (segLenSq <= 1e-6) {
    return Math.hypot(px, py);
  }
  const t = Math.max(0, Math.min(1, (px * bx + py * by) / segLenSq));
  return Math.hypot(px - bx * t, py - by * t);
}

export function distancePointToPolylineMeters(
  point: GeoCoordinate,
  polyline: GeoCoordinate[]
): number {
  if (polyline.length === 0) return Number.POSITIVE_INFINITY;
  if (polyline.length === 1) return haversineMeters(point, polyline[0]);

  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < polyline.length - 1; i++) {
    const d = pointToSegmentDistanceMeters(point, polyline[i], polyline[i + 1]);
    if (d < min) min = d;
  }
  return min;
}

export function isPointInBounds(point: GeoCoordinate, bounds: MapBounds): boolean {
  return (
    point.lat <= bounds.north &&
    point.lat >= bounds.south &&
    point.lng <= bounds.east &&
    point.lng >= bounds.west
  );
}

export function filterLoadsByRadius(
  loads: MarketplaceLoad[],
  center: GeoCoordinate,
  radiusKm: number
): MarketplaceLoad[] {
  const maxMeters = Math.max(1, radiusKm) * 1000;
  return loads.filter((load) => haversineMeters(center, load.pickup) <= maxMeters);
}

export function filterLoadsByBounds(
  loads: MarketplaceLoad[],
  bounds: MapBounds
): MarketplaceLoad[] {
  return loads.filter(
    (load) => isPointInBounds(load.pickup, bounds) || isPointInBounds(load.delivery, bounds)
  );
}

export interface TruckEligibilityFilter {
  minCapacityTons?: number;
  vehicleType?: string;
  onlyAvailable?: boolean;
  center?: GeoCoordinate;
  radiusKm?: number;
  bounds?: MapBounds;
}

export function filterTrucksByEligibility(
  trucks: MarketplaceTruck[],
  filter: TruckEligibilityFilter
): MarketplaceTruck[] {
  const typeNeedle = filter.vehicleType?.trim().toLowerCase() ?? "";
  return trucks.filter((truck) => {
    if (
      filter.minCapacityTons !== undefined &&
      truck.capacityTons < filter.minCapacityTons
    ) {
      return false;
    }
    if (typeNeedle && !truck.vehicleTypeName.toLowerCase().includes(typeNeedle)) {
      return false;
    }
    if (filter.onlyAvailable) {
      const s = truck.status.toUpperCase();
      if (s === "MAINTENANCE" || s === "OFF_DUTY" || s === "INACTIVE" || s === "EN_ROUTE") {
        return false;
      }
    }
    if (filter.center && filter.radiusKm !== undefined) {
      if (
        haversineMeters(filter.center, { lat: truck.lat, lng: truck.lng }) >
        filter.radiusKm * 1000
      ) {
        return false;
      }
    }
    if (filter.bounds && !isPointInBounds({ lat: truck.lat, lng: truck.lng }, filter.bounds)) {
      return false;
    }
    return true;
  });
}

export interface BackhaulMatchOptions {
  currentOrigin: GeoCoordinate;
  currentDestination: GeoCoordinate;
  plannedRoute?: GeoCoordinate[];
  truckCapacityTons: number;
  vehicleTypeName: string;
  carrierAvailable?: boolean;
  maxDetourKm?: number;
  corridorThresholdKm?: number;
}

function normalizeVehicleType(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function findBackhaulAndCorridorMatches(
  loads: MarketplaceLoad[],
  opts: BackhaulMatchOptions
): BackhaulMatchResult[] {
  const carrierAvailable = opts.carrierAvailable ?? true;
  const maxDetourKm = opts.maxDetourKm ?? 120;
  const corridorThresholdKm = opts.corridorThresholdKm ?? 60;
  const route =
    opts.plannedRoute && opts.plannedRoute.length >= 2
      ? opts.plannedRoute
      : [opts.currentOrigin, opts.currentDestination];
  const baseDistanceKm =
    (haversineMeters(opts.currentOrigin, opts.currentDestination) / 1000) * 1.25;
  const desiredType = normalizeVehicleType(opts.vehicleTypeName);

  const results: BackhaulMatchResult[] = [];

  for (const load of loads) {
    const pickupToDestKm =
      (haversineMeters(opts.currentDestination, load.pickup) / 1000) * 1.25;
    const deliveryToOrigKm =
      (haversineMeters(load.delivery, opts.currentOrigin) / 1000) * 1.25;
    const loadLenKm = (haversineMeters(load.pickup, load.delivery) / 1000) * 1.25;
    const pickupCorridorKm =
      (distancePointToPolylineMeters(load.pickup, route) / 1000) * 1.2;
    const dropCorridorKm =
      (distancePointToPolylineMeters(load.delivery, route) / 1000) * 1.2;
    const corridorDistanceKm = Number(
      Math.max(pickupCorridorKm, dropCorridorKm).toFixed(1)
    );

    const isReturnLoad = pickupToDestKm <= 90 && deliveryToOrigKm <= 120;
    const detourKm = Number(
      Math.max(
        0,
        isReturnLoad
          ? pickupToDestKm + deliveryToOrigKm * 0.35
          : pickupCorridorKm + dropCorridorKm - Math.min(baseDistanceKm * 0.1, loadLenKm * 0.1)
      ).toFixed(1)
    );

    if (!isReturnLoad && detourKm > maxDetourKm && corridorDistanceKm > corridorThresholdKm) {
      continue;
    }

    const capacityFit = opts.truckCapacityTons >= load.weightTons;
    const loadType = normalizeVehicleType(load.vehicleTypeName);
    const categoryMatch =
      !desiredType ||
      !loadType ||
      desiredType.includes(loadType) ||
      loadType.includes(desiredType);

    let score = 0;
    // Proximity / return-leg fit (40 pts)
    if (isReturnLoad) {
      score += Math.max(15, 40 - pickupToDestKm * 0.25);
    } else {
      score += Math.max(5, 34 - corridorDistanceKm * 0.45);
    }
    // Detour efficiency (20 pts)
    score += Math.max(0, 20 - detourKm * 0.2);
    // Capacity fit (20 pts)
    if (capacityFit) {
      const utilization = opts.truckCapacityTons > 0 ? load.weightTons / opts.truckCapacityTons : 0.5;
      score += 12 + Math.min(8, utilization * 8);
    }
    // Vehicle category match (12 pts)
    if (categoryMatch) score += 12;
    // Carrier availability (8 pts)
    if (carrierAvailable) score += 8;

    const matchScore = Math.max(0, Math.min(100, Math.round(score)));
    const reason = isReturnLoad
      ? `Return load near destination (${pickupToDestKm.toFixed(1)} km away)`
      : `Corridor match (${corridorDistanceKm.toFixed(1)} km off route, ${detourKm.toFixed(1)} km detour)`;

    results.push({
      load,
      matchScore,
      pickupToOriginKm: Number(deliveryToOrigKm.toFixed(1)),
      deliveryToDropKm: Number(pickupToDestKm.toFixed(1)),
      corridorDistanceKm,
      detourKm,
      capacityFit,
      categoryMatch,
      isReturnLoad,
      reason,
    });
  }

  return results.sort((a, b) => b.matchScore - a.matchScore);
}
