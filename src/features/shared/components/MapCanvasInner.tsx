"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { GeoCoordinate, VehicleLocationPoint } from "@/core/contracts/domain";
import type {
  FuelEstimate,
  HeatmapPoint,
  LogisticsPoiItem,
  MapBounds,
  MapLayerId,
  RoadRouteResult,
  RouteInstruction,
  RouteOption,
  TruckRouteAdvisory,
} from "@/core/geo/types";
import { color } from "@/core/theme/tokens";
import { bffFetch } from "@/features/shared/utils/bffClient";
import {
  build3DTruckMarkerHtml,
  buildDirectionalArrowHtml,
  buildLocationPinHtml,
  buildPoiMarkerHtml,
  buildUserGpsMarkerHtml,
  interpolatePointAlongPath,
  sampleDirectionalArrows,
} from "@/features/shared/utils/map3dTruck";
export { haversineMeters } from "@/features/shared/utils/geoMath";

export const MAP_MAX_ZOOM = 22;
export const PLAYBACK_SPEEDS = [0.1, 0.25, 0.5, 1, 2, 4] as const;

export const MAP_LAYERS: Record<
  MapLayerId,
  { id: MapLayerId; label: string; url: string; attribution: string; maxNativeZoom: number }
> = {
  osm: {
    id: "osm",
    label: "Map",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxNativeZoom: 19,
  },
  satellite: {
    id: "satellite",
    label: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri World Imagery",
    maxNativeZoom: 19,
  },
  terrain: {
    id: "terrain",
    label: "Terrain",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenTopoMap (CC-BY-SA)",
    maxNativeZoom: 17,
  },
};

export interface MapMarkerItem {
  id: string | number;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  color?: string;
  draggable?: boolean;
  pinLabel?: string;
}

export interface ResolvedRouteInfo {
  distanceKm: number;
  distanceMeters: number;
  durationSeconds: number;
  durationText: string;
  source: "osrm" | "fallback";
  alternatives?: RouteOption[];
  instructions?: RouteInstruction[];
  fuelEstimate?: FuelEstimate;
  truckAdvisory?: TruckRouteAdvisory;
}

export interface MapCanvasInnerProps {
  center?: GeoCoordinate;
  zoom?: number;
  height?: number | string;
  tileUrl?: string;
  defaultLayer?: MapLayerId;
  showLayerSwitcher?: boolean;
  vehicles?: VehicleLocationPoint[];
  markers?: MapMarkerItem[];
  pois?: LogisticsPoiItem[];
  heatPoints?: HeatmapPoint[];
  userLocation?: GeoCoordinate | null;
  routePoints?: GeoCoordinate[];
  checkpoints?: Array<{ id: number; name: string; lat: number; lng: number; radiusMeters: number }>;
  clusterGridDegrees?: number;
  autoRoute?: boolean;
  requestAlternatives?: boolean;
  requestSteps?: boolean;
  selectedRouteId?: string;
  showDirectionArrows?: boolean;
  showRouteTruck?: boolean;
  allowRoutePlayback?: boolean;
  fitBounds?: boolean;
  persistKey?: string;
  onSelectVehicle?: (vehicle: VehicleLocationPoint) => void;
  onSelectMarker?: (marker: MapMarkerItem) => void;
  onMapClick?: (coord: GeoCoordinate) => void;
  onMarkerDragEnd?: (id: string | number, coord: GeoCoordinate) => void;
  onRouteResolved?: (info: ResolvedRouteInfo) => void;
  onSelectRouteOption?: (option: RouteOption) => void;
  onBoundsChange?: (bounds: MapBounds) => void;
}

function createClusterIcon(bgColor: string, label: string) {
  return L.divIcon({
    className: "lodbod-map-cluster",
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    html: `<div style="width:32px;height:32px;border-radius:50%;background:${bgColor};border:2.5px solid #fff;box-shadow:0 3px 8px rgba(15,23,42,0.38);display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:700;">${label}</div>`,
  });
}

function createPinIcon(bgColor: string, label?: string) {
  return L.divIcon({
    className: "lodbod-map-pin",
    iconSize: [32, 38],
    iconAnchor: [16, 37],
    popupAnchor: [0, -34],
    html: buildLocationPinHtml(bgColor, label),
  });
}

function create3DTruckIcon(opts: {
  bearingDeg: number;
  primaryColor: string;
  status?: string;
  label?: string;
  size?: number;
}) {
  const size = opts.size ?? 78;
  const height = Math.round(size * (142 / 260)) + 12;
  return L.divIcon({
    className: "lodbod-3d-truck",
    iconSize: [size, height],
    iconAnchor: [size / 2, Math.round(height * 0.56)],
    popupAnchor: [0, -Math.round(height * 0.52)],
    html: build3DTruckMarkerHtml({ ...opts, size }),
  });
}

function createArrowIcon(bearingDeg: number, arrowColor: string) {
  return L.divIcon({
    className: "lodbod-route-arrow",
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: buildDirectionalArrowHtml(bearingDeg, arrowColor),
  });
}

function createPoiIcon(category: LogisticsPoiItem["category"]) {
  return L.divIcon({
    className: "lodbod-poi-pin",
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -14],
    html: buildPoiMarkerHtml(category),
  });
}

function createUserGpsIcon() {
  return L.divIcon({
    className: "lodbod-user-gps",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: buildUserGpsMarkerHtml(),
  });
}

function MapEventBridge({
  onMapClick,
  onBoundsChange,
  persistKey,
}: {
  onMapClick?: (coord: GeoCoordinate) => void;
  onBoundsChange?: (bounds: MapBounds) => void;
  persistKey?: string;
}) {
  const map = useMapEvents({
    click(e) {
      onMapClick?.({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
    moveend() {
      const b = map.getBounds();
      onBoundsChange?.({
        north: b.getNorth(),
        south: b.getSouth(),
        east: b.getEast(),
        west: b.getWest(),
      });
      if (persistKey && typeof window !== "undefined") {
        try {
          const c = map.getCenter();
          window.localStorage.setItem(
            `lodbod:map:${persistKey}`,
            JSON.stringify({ lat: c.lat, lng: c.lng, zoom: map.getZoom() })
          );
        } catch {
          // Ignore storage quota / privacy mode errors
        }
      }
    },
  });
  return null;
}

function MapViewportController({
  center,
  zoom,
  routePath,
  fitBoundsEnabled,
  fitKey,
}: {
  center: GeoCoordinate;
  zoom: number;
  routePath: GeoCoordinate[];
  fitBoundsEnabled: boolean;
  fitKey: string;
}) {
  const map = useMap();
  const lastCenterRef = useRef<string>(`${center.lat.toFixed(5)},${center.lng.toFixed(5)}:${zoom}`);
  const lastFitKeyRef = useRef<string>("");

  // Critical fix for Leaflet inside AntD Modals / Tabs / Drawers / Fullscreen containers:
  // Force staggered invalidateSize() + ResizeObserver so all tiles render immediately.
  useEffect(() => {
    const container = map.getContainer();
    const syncSizeAndView = () => {
      map.invalidateSize({ animate: false });
      if (fitBoundsEnabled && routePath.length >= 2) {
        const bounds = L.latLngBounds(routePath.map((p) => [p.lat, p.lng] as [number, number]));
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [44, 44], maxZoom: 18, animate: false });
        }
      }
    };

    const timers = [0, 100, 250, 500].map((ms) => setTimeout(syncSizeAndView, ms));
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && container) {
      observer = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      observer.observe(container);
    }

    return () => {
      timers.forEach((t) => clearTimeout(t));
      observer?.disconnect();
    };
  }, [map, fitBoundsEnabled, routePath]);

  useEffect(() => {
    if (fitBoundsEnabled && routePath.length >= 2 && lastFitKeyRef.current !== fitKey) {
      lastFitKeyRef.current = fitKey;
      const bounds = L.latLngBounds(routePath.map((p) => [p.lat, p.lng] as [number, number]));
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [44, 44], maxZoom: 18, animate: true });
      }
      return;
    }

    const nextKey = `${center.lat.toFixed(5)},${center.lng.toFixed(5)}:${zoom}`;
    if (!fitBoundsEnabled && lastCenterRef.current !== nextKey) {
      lastCenterRef.current = nextKey;
      map.setView([center.lat, center.lng], zoom, { animate: true });
    }
  }, [map, center.lat, center.lng, zoom, routePath, fitBoundsEnabled, fitKey]);

  return null;
}

function PlaybackCameraController({
  truckPoint,
  followActive,
  zoomTarget,
  zoomRequestNonce,
}: {
  truckPoint: { lat: number; lng: number } | null;
  followActive: boolean;
  zoomTarget: GeoCoordinate | null;
  zoomRequestNonce: number;
}) {
  const map = useMap();
  const lastZoomNonceRef = useRef(0);

  useEffect(() => {
    if (zoomRequestNonce > 0 && zoomRequestNonce !== lastZoomNonceRef.current && zoomTarget) {
      lastZoomNonceRef.current = zoomRequestNonce;
      map.setView([zoomTarget.lat, zoomTarget.lng], 19, { animate: true });
    }
  }, [map, zoomRequestNonce, zoomTarget]);

  useEffect(() => {
    if (followActive && truckPoint) {
      map.panTo([truckPoint.lat, truckPoint.lng], { animate: true, duration: 0.18 });
    }
  }, [map, followActive, truckPoint]);

  return null;
}

function inferPinLabel(marker: MapMarkerItem): string | undefined {
  if (marker.pinLabel) return marker.pinLabel;
  const lower = marker.title.toLowerCase();
  if (lower.includes("pickup") || lower.includes("origin")) return "P";
  if (lower.includes("delivery") || lower.includes("destination") || lower.includes("drop")) {
    return "D";
  }
  return undefined;
}

function readPersistedViewport(persistKey?: string): { center: GeoCoordinate; zoom: number } | null {
  if (!persistKey || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`lodbod:map:${persistKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { lat?: number; lng?: number; zoom?: number };
    if (
      Number.isFinite(parsed.lat) &&
      Number.isFinite(parsed.lng) &&
      Number.isFinite(parsed.zoom)
    ) {
      return {
        center: { lat: parsed.lat!, lng: parsed.lng! },
        zoom: Math.min(MAP_MAX_ZOOM, Math.max(4, parsed.zoom!)),
      };
    }
  } catch {
    // Ignore invalid storage data
  }
  return null;
}

export default function MapCanvasInner({
  center = { lat: 27.671041, lng: 85.307422 },
  zoom = 8,
  height = 420,
  tileUrl,
  defaultLayer = "osm",
  showLayerSwitcher = true,
  vehicles = [],
  markers = [],
  pois = [],
  heatPoints = [],
  userLocation = null,
  routePoints = [],
  checkpoints = [],
  clusterGridDegrees = 0.08,
  autoRoute,
  requestAlternatives = false,
  requestSteps = false,
  selectedRouteId,
  showDirectionArrows = true,
  showRouteTruck,
  allowRoutePlayback = true,
  fitBounds,
  persistKey,
  onSelectVehicle,
  onSelectMarker,
  onMapClick,
  onMarkerDragEnd,
  onRouteResolved,
  onSelectRouteOption,
  onBoundsChange,
}: MapCanvasInnerProps) {
  const [layerId, setLayerId] = useState<MapLayerId>(defaultLayer);
  const [localSelectedAltId, setLocalSelectedAltId] = useState<string>("route-0");

  const initialViewport = useMemo(
    () => readPersistedViewport(persistKey) ?? { center, zoom },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [persistKey]
  );

  const shouldAutoRoute =
    (autoRoute ?? true) && routePoints.length >= 2 && routePoints.length <= 10;
  const shouldFitBounds = fitBounds ?? (routePoints.length >= 2 && !onMapClick);
  const canShowPlayback =
    allowRoutePlayback &&
    (showRouteTruck ?? true) &&
    routePoints.length >= 2 &&
    vehicles.length === 0;

  const routeKey = useMemo(
    () =>
      `${routePoints
        .map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`)
        .join(";")}|alt=${requestAlternatives}|steps=${requestSteps}`,
    [routePoints, requestAlternatives, requestSteps]
  );

  const onRouteResolvedRef = useRef(onRouteResolved);
  useEffect(() => {
    onRouteResolvedRef.current = onRouteResolved;
  }, [onRouteResolved]);

  const [resolvedState, setResolvedState] = useState<{
    key: string;
    route: RoadRouteResult | null;
  } | null>(null);

  useEffect(() => {
    if (!shouldAutoRoute || !routeKey) return;
    const controller = new AbortController();

    bffFetch<RoadRouteResult>("geo/route", {
      method: "POST",
      body: {
        waypoints: routePoints,
        alternatives: requestAlternatives,
        steps: requestSteps,
      },
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        const route = res.success && res.data && res.data.geometry?.length >= 2 ? res.data : null;
        setResolvedState({ key: routeKey, route });
        setLocalSelectedAltId("route-0");
        if (route) {
          onRouteResolvedRef.current?.({
            distanceKm: route.distanceKm,
            distanceMeters: route.distanceMeters,
            durationSeconds: route.durationSeconds,
            durationText: route.durationText,
            source: route.source,
            alternatives: route.alternatives,
            instructions: route.instructions,
            fuelEstimate: route.fuelEstimate,
            truckAdvisory: route.truckAdvisory,
          });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setResolvedState({ key: routeKey, route: null });
        }
      });

    return () => {
      controller.abort();
    };
  }, [shouldAutoRoute, routeKey, routePoints, requestAlternatives, requestSteps]);

  const activeRoute = shouldAutoRoute && resolvedState?.key === routeKey ? resolvedState.route : null;
  const routeLoading = shouldAutoRoute && resolvedState?.key !== routeKey;

  const effectiveSelectedId = selectedRouteId ?? localSelectedAltId;
  const selectedAltOption = useMemo(() => {
    if (!activeRoute || effectiveSelectedId === "route-0") return null;
    return activeRoute.alternatives?.find((a) => a.id === effectiveSelectedId) ?? null;
  }, [activeRoute, effectiveSelectedId]);

  const displayPath = selectedAltOption?.geometry ?? activeRoute?.geometry ?? routePoints;
  const displayDistanceKm = selectedAltOption?.distanceKm ?? activeRoute?.distanceKm;
  const displayDurationText = selectedAltOption?.durationText ?? activeRoute?.durationText;
  const displayFuel = selectedAltOption?.fuelEstimate ?? activeRoute?.fuelEstimate;

  const [playbackActive, setPlaybackActive] = useState(false);
  const [speedIndex, setSpeedIndex] = useState<number>(2); // default 0.5x for smooth tracking
  const [playbackProgress, setPlaybackProgress] = useState(0);
  const [followTruck, setFollowTruck] = useState(true);
  const [zoomRequestNonce, setZoomRequestNonce] = useState(0);

  const playbackSpeed = PLAYBACK_SPEEDS[speedIndex] ?? 0.5;
  const hasPlaybackTruck = canShowPlayback && (playbackActive || playbackProgress > 0) && displayPath.length >= 2;

  useEffect(() => {
    if (!canShowPlayback || !playbackActive || displayPath.length < 2) return;
    const timer = setInterval(() => {
      setPlaybackProgress((prev) => {
        const next = prev + 0.0018 * playbackSpeed;
        return next >= 0.99 ? 0.01 : next;
      });
    }, 60);
    return () => clearInterval(timer);
  }, [canShowPlayback, playbackActive, playbackSpeed, displayPath.length]);

  const stopPlayback = () => {
    setPlaybackActive(false);
    setPlaybackProgress(0);
  };

  const directionalArrows = useMemo(() => {
    if (!showDirectionArrows || displayPath.length < 2) return [];
    return sampleDirectionalArrows(displayPath, 6);
  }, [showDirectionArrows, displayPath]);

  const animatedTruckPoint = useMemo(() => {
    if (!hasPlaybackTruck) return null;
    const clamped = Math.max(0.01, Math.min(0.99, playbackProgress));
    return interpolatePointAlongPath(displayPath, clamped);
  }, [hasPlaybackTruck, displayPath, playbackProgress]);

  const clusteredVehicles = useMemo(() => {
    if (vehicles.length <= 8 || clusterGridDegrees <= 0) {
      return vehicles.map((v) => ({ type: "single" as const, vehicle: v }));
    }
    const buckets = new Map<string, VehicleLocationPoint[]>();
    for (const v of vehicles) {
      const gx = Math.round(v.latitude / clusterGridDegrees);
      const gy = Math.round(v.longitude / clusterGridDegrees);
      const key = `${gx}:${gy}`;
      const list = buckets.get(key) ?? [];
      list.push(v);
      buckets.set(key, list);
    }
    return Array.from(buckets.entries()).map(([key, items]) => {
      if (items.length === 1) {
        return { type: "single" as const, vehicle: items[0] };
      }
      const avgLat = items.reduce((s, i) => s + i.latitude, 0) / items.length;
      const avgLng = items.reduce((s, i) => s + i.longitude, 0) / items.length;
      return { type: "cluster" as const, key, lat: avgLat, lng: avgLng, items };
    });
  }, [vehicles, clusterGridDegrees]);

  const activeLayer = MAP_LAYERS[layerId];
  const resolvedTileUrl = tileUrl && layerId === "osm" ? tileUrl : activeLayer.url;

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height,
        borderRadius: 12,
        overflow: "hidden",
        border: `1px solid ${color.BORDER_GREY}`,
      }}
    >
      {showLayerSwitcher && (
        <div
          className="lodbod-layer-switcher"
          style={{
            position: "absolute",
            bottom: 22,
            left: 10,
            zIndex: 500,
            background: "rgba(255,255,255,0.94)",
            border: `1px solid ${color.BORDER_GREY}`,
            borderRadius: 8,
            padding: 3,
            display: "flex",
            gap: 2,
            boxShadow: "0 2px 8px rgba(15,23,42,0.16)",
          }}
        >
          {(Object.keys(MAP_LAYERS) as MapLayerId[]).map((id) => {
            const active = layerId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setLayerId(id)}
                style={{
                  border: "none",
                  borderRadius: 6,
                  padding: "3px 8px",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  background: active ? color.PRIMARY : "transparent",
                  color: active ? "#FFFFFF" : color.TEXT_COLOR,
                }}
              >
                {MAP_LAYERS[id].label}
              </button>
            );
          })}
        </div>
      )}

      {(routeLoading || activeRoute) && (
        <div
          style={{
            position: "absolute",
            top: 10,
            right: 10,
            zIndex: 500,
            background: "rgba(15, 23, 42, 0.88)",
            color: "#FFFFFF",
            backdropFilter: "blur(6px)",
            borderRadius: 999,
            padding: "5px 12px",
            fontSize: 12,
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            gap: 6,
            boxShadow: "0 4px 12px rgba(15, 23, 42, 0.25)",
            pointerEvents: "none",
          }}
        >
          {routeLoading ? (
            <span>Routing road path...</span>
          ) : activeRoute ? (
            <>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: activeRoute.source === "osrm" ? "#22C55E" : "#F59E0B",
                  display: "inline-block",
                }}
              />
              <span>
                {activeRoute.source === "osrm" ? "Road" : "Est. Road"} · {displayDistanceKm} km · ~
                {displayDurationText}
                {displayFuel && displayFuel.litres > 0 ? ` · ${displayFuel.litres}L` : ""}
              </span>
            </>
          ) : null}
        </div>
      )}

      {canShowPlayback && displayPath.length >= 2 && (
        <div
          className="lodbod-playback-controls"
          style={{
            position: "absolute",
            bottom: 24,
            right: 10,
            zIndex: 500,
            background: "rgba(15, 23, 42, 0.92)",
            backdropFilter: "blur(6px)",
            borderRadius: 999,
            padding: "3px 4px",
            display: "flex",
            alignItems: "center",
            gap: 4,
            boxShadow: "0 4px 14px rgba(15, 23, 42, 0.34)",
            flexWrap: "nowrap",
          }}
        >
          <button
            type="button"
            title={playbackActive ? "Pause playback" : "Play 3D truck along route"}
            onClick={() => {
              if (playbackActive) {
                setPlaybackActive(false);
              } else {
                setPlaybackProgress((prev) => (prev >= 0.98 ? 0.01 : Math.max(0.01, prev)));
                setPlaybackActive(true);
              }
            }}
            style={{
              border: "none",
              borderRadius: 999,
              padding: "4px 11px",
              fontSize: 11,
              fontWeight: 700,
              cursor: "pointer",
              background: playbackActive ? "#F59E0B" : color.PRIMARY,
              color: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              gap: 4,
              whiteSpace: "nowrap",
            }}
          >
            <span>{playbackActive ? "⏸ Pause" : playbackProgress > 0 ? "▶ Resume" : "▶ Play Truck"}</span>
            {(playbackActive || playbackProgress > 0) && (
              <span style={{ opacity: 0.95 }}>{Math.round(playbackProgress * 100)}%</span>
            )}
          </button>

          {(playbackActive || playbackProgress > 0) && (
            <>
              <button
                type="button"
                aria-label="Reset playback"
                title="Reset playback & hide truck"
                onClick={stopPlayback}
                style={{
                  border: "1px solid rgba(255,255,255,0.28)",
                  borderRadius: 999,
                  padding: "3px 7px",
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                  background: "transparent",
                  color: "#FFFFFF",
                }}
              >
                ↺
              </button>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  background: "rgba(255,255,255,0.12)",
                  borderRadius: 999,
                  padding: "1px 3px",
                  gap: 2,
                }}
              >
                <button
                  type="button"
                  aria-label="Decrease playback speed"
                  title="Slower"
                  disabled={speedIndex <= 0}
                  onClick={() => setSpeedIndex((i) => Math.max(0, i - 1))}
                  style={{
                    border: "none",
                    borderRadius: 999,
                    width: 20,
                    height: 20,
                    lineHeight: "18px",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: speedIndex <= 0 ? "not-allowed" : "pointer",
                    background: "transparent",
                    color: speedIndex <= 0 ? "rgba(255,255,255,0.35)" : "#FFFFFF",
                  }}
                >
                  −
                </button>
                <span
                  data-testid="playback-speed-label"
                  style={{
                    color: "#FFFFFF",
                    fontSize: 11,
                    fontWeight: 700,
                    minWidth: 34,
                    textAlign: "center",
                  }}
                >
                  {playbackSpeed}x
                </span>
                <button
                  type="button"
                  aria-label="Increase playback speed"
                  title="Faster"
                  disabled={speedIndex >= PLAYBACK_SPEEDS.length - 1}
                  onClick={() =>
                    setSpeedIndex((i) => Math.min(PLAYBACK_SPEEDS.length - 1, i + 1))
                  }
                  style={{
                    border: "none",
                    borderRadius: 999,
                    width: 20,
                    height: 20,
                    lineHeight: "18px",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor:
                      speedIndex >= PLAYBACK_SPEEDS.length - 1 ? "not-allowed" : "pointer",
                    background: "transparent",
                    color:
                      speedIndex >= PLAYBACK_SPEEDS.length - 1
                        ? "rgba(255,255,255,0.35)"
                        : "#FFFFFF",
                  }}
                >
                  +
                </button>
              </div>

              <button
                type="button"
                aria-label="Follow truck"
                title="Keep camera following truck"
                onClick={() => setFollowTruck((f) => !f)}
                style={{
                  border: "1px solid rgba(255,255,255,0.28)",
                  borderRadius: 999,
                  padding: "3px 8px",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  background: followTruck ? "#2563EB" : "transparent",
                  color: "#FFFFFF",
                  whiteSpace: "nowrap",
                }}
              >
                Follow
              </button>
            </>
          )}

          <button
            type="button"
            aria-label="Street zoom 19x"
            title="Zoom to street level (19x) for small movements"
            onClick={() => setZoomRequestNonce((n) => n + 1)}
            style={{
              border: "1px solid rgba(255,255,255,0.28)",
              borderRadius: 999,
              padding: "3px 8px",
              fontSize: 11,
              fontWeight: 600,
              cursor: "pointer",
              background: "transparent",
              color: "#FFFFFF",
              whiteSpace: "nowrap",
            }}
          >
            19x
          </button>
        </div>
      )}

      <MapContainer
        center={[initialViewport.center.lat, initialViewport.center.lng]}
        zoom={initialViewport.zoom}
        maxZoom={MAP_MAX_ZOOM}
        zoomSnap={0.5}
        zoomDelta={0.5}
        style={{ width: "100%", height: "100%" }}
        scrollWheelZoom
      >
        <TileLayer
          key={layerId}
          attribution={activeLayer.attribution}
          url={resolvedTileUrl}
          maxNativeZoom={activeLayer.maxNativeZoom}
          maxZoom={MAP_MAX_ZOOM}
        />
        <PlaybackCameraController
          truckPoint={animatedTruckPoint}
          followActive={playbackActive && followTruck}
          zoomTarget={animatedTruckPoint ?? displayPath[0] ?? center}
          zoomRequestNonce={zoomRequestNonce}
        />
        <MapViewportController
          center={center}
          zoom={zoom}
          routePath={displayPath}
          fitBoundsEnabled={shouldFitBounds}
          fitKey={`${routeKey}:${activeRoute?.source ?? "raw"}`}
        />
        <MapEventBridge
          onMapClick={
            onMapClick
              ? (coord) => {
                  if (playbackActive) stopPlayback();
                  onMapClick(coord);
                }
              : undefined
          }
          onBoundsChange={onBoundsChange}
          persistKey={persistKey}
        />

        {/* Heatmap density circles */}
        {heatPoints.map((hp, idx) => {
          const isVeh = hp.kind === "vehicle";
          const radius = Math.min(36, 12 + hp.weight * 6);
          return (
            <CircleMarker
              key={`hp-${idx}-${hp.lat.toFixed(3)}`}
              center={[hp.lat, hp.lng]}
              radius={radius}
              pathOptions={{
                color: isVeh ? "#0284C7" : "#EA580C",
                fillColor: isVeh ? "#38BDF8" : "#F97316",
                fillOpacity: 0.32,
                weight: 1.5,
              }}
            >
              <Popup>
                <strong>{hp.label ?? (isVeh ? "Vehicle Cluster" : "Demand Zone")}</strong>
                <div>
                  {isVeh ? "Vehicles" : "Shipments"}: {hp.weight}
                </div>
              </Popup>
            </CircleMarker>
          );
        })}

        {/* Alternative dashed routes */}
        {activeRoute?.alternatives?.map((alt) => {
          const isSelected = effectiveSelectedId === alt.id;
          if (isSelected) return null;
          return (
            <Polyline
              key={alt.id}
              positions={alt.geometry.map((p) => [p.lat, p.lng])}
              pathOptions={{
                color: "#64748B",
                weight: 4,
                opacity: 0.65,
                dashArray: "8 8",
              }}
              eventHandlers={{
                click: () => {
                  setLocalSelectedAltId(alt.id);
                  onSelectRouteOption?.(alt);
                },
              }}
            >
              <Popup>
                <strong>{alt.label}</strong>
                <div>
                  {alt.distanceKm} km · ~{alt.durationText} · {alt.fuelEstimate.litres}L diesel
                </div>
              </Popup>
            </Polyline>
          );
        })}

        {/* Active road path */}
        {displayPath.length > 1 && (
          <>
            <Polyline
              positions={displayPath.map((p) => [p.lat, p.lng])}
              pathOptions={{
                color: "#1E3A8A",
                weight: 8,
                opacity: 0.22,
                lineCap: "round",
                lineJoin: "round",
              }}
            />
            <Polyline
              positions={displayPath.map((p) => [p.lat, p.lng])}
              pathOptions={{
                color: color.PRIMARY,
                weight: 4.5,
                opacity: 0.95,
                lineCap: "round",
                lineJoin: "round",
              }}
            />
            <Polyline
              positions={displayPath.map((p) => [p.lat, p.lng])}
              pathOptions={{ color: "#FFFFFF", weight: 1.5, opacity: 0.72, dashArray: "6 10" }}
            />
          </>
        )}

        {directionalArrows.map((arrow, idx) => (
          <Marker
            key={`arrow-${idx}-${arrow.lat.toFixed(4)}`}
            position={[arrow.lat, arrow.lng]}
            icon={createArrowIcon(arrow.bearingDeg, color.PRIMARY)}
            interactive={false}
          />
        ))}

        {animatedTruckPoint && (
          <Marker
            key="route-3d-truck"
            position={[animatedTruckPoint.lat, animatedTruckPoint.lng]}
            icon={create3DTruckIcon({
              bearingDeg: animatedTruckPoint.bearingDeg,
              primaryColor: color.PRIMARY,
              status: "EN_ROUTE",
              label: displayDistanceKm ? `${displayDistanceKm} km` : "Freight",
              size: 84,
            })}
            zIndexOffset={600}
          >
            <Popup>
              <div style={{ minWidth: 155 }}>
                <div style={{ fontWeight: 700, color: color.TEXT_COLOR }}>
                  3D Freight Route Preview
                </div>
                {activeRoute ? (
                  <>
                    <div>
                      Mode: {activeRoute.source === "osrm" ? "OSRM Driving Road" : "Est. Highway"}
                    </div>
                    <div>Distance: {displayDistanceKm} km</div>
                    <div>ETA: ~{displayDurationText}</div>
                    {displayFuel && <div>Est. Fuel: {displayFuel.litres}L (NPR {displayFuel.costNpr.toLocaleString()})</div>}
                  </>
                ) : (
                  <div>Directional corridor from Pickup to Delivery</div>
                )}
              </div>
            </Popup>
          </Marker>
        )}

        {userLocation && (
          <Marker
            key="user-gps"
            position={[userLocation.lat, userLocation.lng]}
            icon={createUserGpsIcon()}
            zIndexOffset={700}
          >
            <Popup>
              <strong>Your Current Location</strong>
              <div>
                {userLocation.lat.toFixed(5)}, {userLocation.lng.toFixed(5)}
              </div>
            </Popup>
          </Marker>
        )}

        {pois.map((poi) => (
          <Marker
            key={poi.id}
            position={[poi.lat, poi.lng]}
            icon={createPoiIcon(poi.category)}
          >
            <Popup>
              <div style={{ minWidth: 160 }}>
                <div style={{ fontWeight: 700, color: color.TEXT_COLOR }}>{poi.name}</div>
                <div style={{ textTransform: "capitalize", fontSize: 12 }}>
                  {poi.category.replace("_", " ")} · {(poi.distanceMeters / 1000).toFixed(1)} km
                </div>
                {poi.address && <div style={{ fontSize: 12 }}>{poi.address}</div>}
                {poi.phone && <div style={{ fontSize: 12 }}>Tel: {poi.phone}</div>}
                {poi.openingHours && <div style={{ fontSize: 11 }}>{poi.openingHours}</div>}
              </div>
            </Popup>
          </Marker>
        ))}

        {clusteredVehicles.map((item) => {
          if (item.type === "cluster") {
            return (
              <Marker
                key={`cluster-${item.key}`}
                position={[item.lat, item.lng]}
                icon={createClusterIcon(color.DARK, String(item.items.length))}
              >
                <Popup>
                  <strong>{item.items.length} Vehicles in Cluster</strong>
                  <ul style={{ margin: "6px 0 0", paddingLeft: 16 }}>
                    {item.items.slice(0, 6).map((v) => (
                      <li key={v.vehicleId}>{v.vehicleNumber}</li>
                    ))}
                  </ul>
                </Popup>
              </Marker>
            );
          }

          const v = item.vehicle;
          const pinColor =
            v.status === "EN_ROUTE" || v.status === "JOURNEY_STARTED"
              ? color.SUCCESS
              : color.PRIMARY;
          const heading = Number((v as { heading?: number }).heading ?? 0);
          return (
            <Marker
              key={`veh-${v.vehicleId}`}
              position={[v.latitude, v.longitude]}
              icon={create3DTruckIcon({
                bearingDeg: heading,
                primaryColor: pinColor,
                status: v.status,
                label: v.vehicleNumber,
                size: 78,
              })}
              zIndexOffset={500}
              eventHandlers={{
                click: () => onSelectVehicle?.(v),
              }}
            >
              <Popup>
                <div style={{ minWidth: 165 }}>
                  <div style={{ fontWeight: 700, color: color.TEXT_COLOR }}>{v.vehicleNumber}</div>
                  {v.driverName && <div>Driver: {v.driverName}</div>}
                  <div>Status: {v.status}</div>
                  <div>Speed: {v.speed} km/h</div>
                </div>
              </Popup>
            </Marker>
          );
        })}

        {markers.map((m) => (
          <Marker
            key={`m-${m.id}`}
            position={[m.lat, m.lng]}
            icon={createPinIcon(m.color ?? color.PRIMARY, inferPinLabel(m))}
            draggable={Boolean(m.draggable)}
            eventHandlers={{
              ...(onSelectMarker ? { click: () => onSelectMarker(m) } : {}),
              ...(m.draggable && onMarkerDragEnd
                ? {
                    dragend: (e) => {
                      if (playbackActive) stopPlayback();
                      const pos = e.target.getLatLng();
                      onMarkerDragEnd(m.id, { lat: pos.lat, lng: pos.lng });
                    },
                  }
                : {}),
            }}
          >
            <Popup>
              <strong>{m.title}</strong>
              {m.subtitle && <div>{m.subtitle}</div>}
              {m.draggable && (
                <div style={{ fontSize: 11, color: color.CONTENT, marginTop: 4 }}>
                  Drag pin to adjust exact street point
                </div>
              )}
            </Popup>
          </Marker>
        ))}

        {checkpoints.map((cp) => (
          <Circle
            key={`cp-${cp.id}`}
            center={[cp.lat, cp.lng]}
            radius={cp.radiusMeters}
            pathOptions={{ color: color.PRIMARY, fillColor: color.PRIMARY, fillOpacity: 0.15 }}
          >
            <Popup>
              <strong>{cp.name}</strong>
              <div>Radius: {cp.radiusMeters}m</div>
            </Popup>
          </Circle>
        ))}
      </MapContainer>
    </div>
  );
}
