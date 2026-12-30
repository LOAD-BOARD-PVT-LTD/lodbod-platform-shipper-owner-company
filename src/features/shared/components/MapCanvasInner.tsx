"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import {
  Circle,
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
import type { RoadRouteResult } from "@/core/cache/geoCache";
import { color } from "@/core/theme/tokens";
import { bffFetch } from "@/features/shared/utils/bffClient";
import {
  build3DTruckMarkerHtml,
  buildDirectionalArrowHtml,
  buildLocationPinHtml,
  interpolatePointAlongPath,
  sampleDirectionalArrows,
} from "@/features/shared/utils/map3dTruck";
export { haversineMeters } from "@/features/shared/utils/geoMath";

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
}

export interface MapCanvasInnerProps {
  center?: GeoCoordinate;
  zoom?: number;
  height?: number | string;
  tileUrl?: string;
  vehicles?: VehicleLocationPoint[];
  markers?: MapMarkerItem[];
  routePoints?: GeoCoordinate[];
  checkpoints?: Array<{ id: number; name: string; lat: number; lng: number; radiusMeters: number }>;
  clusterGridDegrees?: number;
  autoRoute?: boolean;
  showDirectionArrows?: boolean;
  showRouteTruck?: boolean;
  fitBounds?: boolean;
  onSelectVehicle?: (vehicle: VehicleLocationPoint) => void;
  onMapClick?: (coord: GeoCoordinate) => void;
  onMarkerDragEnd?: (id: string | number, coord: GeoCoordinate) => void;
  onRouteResolved?: (info: ResolvedRouteInfo) => void;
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
  const size = opts.size ?? 54;
  return L.divIcon({
    className: "lodbod-3d-truck",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2)],
    html: build3DTruckMarkerHtml(opts),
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

function ClickHandler({ onMapClick }: { onMapClick?: (coord: GeoCoordinate) => void }) {
  useMapEvents({
    click(e) {
      onMapClick?.({ lat: e.latlng.lat, lng: e.latlng.lng });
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

  useEffect(() => {
    if (fitBoundsEnabled && routePath.length >= 2 && lastFitKeyRef.current !== fitKey) {
      lastFitKeyRef.current = fitKey;
      const bounds = L.latLngBounds(routePath.map((p) => [p.lat, p.lng] as [number, number]));
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [44, 44], maxZoom: 14, animate: true });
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

function inferPinLabel(marker: MapMarkerItem): string | undefined {
  if (marker.pinLabel) return marker.pinLabel;
  const lower = marker.title.toLowerCase();
  if (lower.includes("pickup") || lower.includes("origin")) return "P";
  if (lower.includes("delivery") || lower.includes("destination") || lower.includes("drop")) {
    return "D";
  }
  return undefined;
}

export default function MapCanvasInner({
  center = { lat: 27.671041, lng: 85.307422 },
  zoom = 8,
  height = 420,
  tileUrl = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  vehicles = [],
  markers = [],
  routePoints = [],
  checkpoints = [],
  clusterGridDegrees = 0.08,
  autoRoute,
  showDirectionArrows = true,
  showRouteTruck,
  fitBounds,
  onSelectVehicle,
  onMapClick,
  onMarkerDragEnd,
  onRouteResolved,
}: MapCanvasInnerProps) {
  const shouldAutoRoute =
    (autoRoute ?? true) && routePoints.length >= 2 && routePoints.length <= 5;
  const shouldFitBounds = fitBounds ?? (routePoints.length >= 2 && !onMapClick);
  const shouldShowRouteTruck =
    (showRouteTruck ?? true) && routePoints.length >= 2 && vehicles.length === 0;

  const routeKey = useMemo(
    () =>
      routePoints
        .map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`)
        .join(";"),
    [routePoints]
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
      body: { waypoints: routePoints },
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        const route = res.success && res.data && res.data.geometry?.length >= 2 ? res.data : null;
        setResolvedState({ key: routeKey, route });
        if (route) {
          onRouteResolvedRef.current?.({
            distanceKm: route.distanceKm,
            distanceMeters: route.distanceMeters,
            durationSeconds: route.durationSeconds,
            durationText: route.durationText,
            source: route.source,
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
  }, [shouldAutoRoute, routeKey, routePoints]);

  const activeRoute = shouldAutoRoute && resolvedState?.key === routeKey ? resolvedState.route : null;
  const routeLoading = shouldAutoRoute && resolvedState?.key !== routeKey;
  const displayPath = activeRoute?.geometry ?? routePoints;

  const [animTick, setAnimTick] = useState(0);
  useEffect(() => {
    if (!shouldShowRouteTruck || displayPath.length < 2) return;
    const timer = setInterval(() => {
      setAnimTick((prev) => prev + 1);
    }, 180);
    return () => clearInterval(timer);
  }, [shouldShowRouteTruck, displayPath.length]);

  const directionalArrows = useMemo(() => {
    if (!showDirectionArrows || displayPath.length < 2) return [];
    return sampleDirectionalArrows(displayPath, 6);
  }, [showDirectionArrows, displayPath]);

  const animatedTruckPoint = useMemo(() => {
    if (!shouldShowRouteTruck || displayPath.length < 2) return null;
    const fraction = 0.08 + ((animTick * 0.014) % 0.84);
    return interpolatePointAlongPath(displayPath, fraction);
  }, [shouldShowRouteTruck, displayPath, animTick]);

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
      {(routeLoading || activeRoute) && (
        <div
          style={{
            position: "absolute",
            top: 10,
            right: 10,
            zIndex: 500,
            background: "rgba(15, 23, 42, 0.86)",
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
                {activeRoute.source === "osrm" ? "Road" : "Est. Road"} · {activeRoute.distanceKm}{" "}
                km · ~{activeRoute.durationText}
              </span>
            </>
          ) : null}
        </div>
      )}

      <MapContainer
        center={[center.lat, center.lng]}
        zoom={zoom}
        style={{ width: "100%", height: "100%" }}
        scrollWheelZoom
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url={tileUrl}
        />
        <MapViewportController
          center={center}
          zoom={zoom}
          routePath={displayPath}
          fitBoundsEnabled={shouldFitBounds}
          fitKey={`${routeKey}:${activeRoute?.source ?? "raw"}`}
        />
        {onMapClick && <ClickHandler onMapClick={onMapClick} />}

        {displayPath.length > 1 && (
          <>
            <Polyline
              positions={displayPath.map((p) => [p.lat, p.lng])}
              pathOptions={{ color: "#1E3A8A", weight: 8, opacity: 0.22, lineCap: "round", lineJoin: "round" }}
            />
            <Polyline
              positions={displayPath.map((p) => [p.lat, p.lng])}
              pathOptions={{ color: color.PRIMARY, weight: 4.5, opacity: 0.95, lineCap: "round", lineJoin: "round" }}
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
              label: activeRoute ? `${activeRoute.distanceKm} km` : "Freight",
              size: 54,
            })}
            zIndexOffset={600}
          >
            <Popup>
              <div style={{ minWidth: 150 }}>
                <div style={{ fontWeight: 700, color: color.TEXT_COLOR }}>
                  3D Freight Route Preview
                </div>
                {activeRoute ? (
                  <>
                    <div>
                      Mode: {activeRoute.source === "osrm" ? "OSRM Driving Road" : "Est. Highway"}
                    </div>
                    <div>Distance: {activeRoute.distanceKm} km</div>
                    <div>ETA: ~{activeRoute.durationText}</div>
                  </>
                ) : (
                  <div>Directional corridor from Pickup to Delivery</div>
                )}
              </div>
            </Popup>
          </Marker>
        )}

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
                size: 54,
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
            eventHandlers={
              m.draggable && onMarkerDragEnd
                ? {
                    dragend: (e) => {
                      const pos = e.target.getLatLng();
                      onMarkerDragEnd(m.id, { lat: pos.lat, lng: pos.lng });
                    },
                  }
                : undefined
            }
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
