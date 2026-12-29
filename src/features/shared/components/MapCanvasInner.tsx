"use client";

import React, { useMemo } from "react";
import L from "leaflet";
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { GeoCoordinate, VehicleLocationPoint } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
export { haversineMeters } from "@/features/shared/utils/geoMath";

export interface MapMarkerItem {
  id: string | number;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  color?: string;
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
  onSelectVehicle?: (vehicle: VehicleLocationPoint) => void;
  onMapClick?: (coord: GeoCoordinate) => void;
}

function createPinIcon(bgColor: string, label?: string) {
  return L.divIcon({
    className: "lodbod-map-pin",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="width:28px;height:28px;border-radius:50%;background:${bgColor};border:2px solid #fff;box-shadow:0 2px 6px rgba(16,24,40,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;">${
      label ?? ""
    }</div>`,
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
  onSelectVehicle,
  onMapClick,
}: MapCanvasInnerProps) {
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
        width: "100%",
        height,
        borderRadius: 12,
        overflow: "hidden",
        border: `1px solid ${color.BORDER_GREY}`,
      }}
    >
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
        {onMapClick && <ClickHandler onMapClick={onMapClick} />}

        {clusteredVehicles.map((item) => {
          if (item.type === "cluster") {
            return (
              <Marker
                key={`cluster-${item.key}`}
                position={[item.lat, item.lng]}
                icon={createPinIcon(color.DARK, String(item.items.length))}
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
          return (
            <Marker
              key={`veh-${v.vehicleId}`}
              position={[v.latitude, v.longitude]}
              icon={createPinIcon(pinColor, "T")}
              eventHandlers={{
                click: () => onSelectVehicle?.(v),
              }}
            >
              <Popup>
                <div style={{ minWidth: 160 }}>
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
            icon={createPinIcon(m.color ?? color.PRIMARY)}
          >
            <Popup>
              <strong>{m.title}</strong>
              {m.subtitle && <div>{m.subtitle}</div>}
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

        {routePoints.length > 1 && (
          <Polyline
            positions={routePoints.map((p) => [p.lat, p.lng])}
            pathOptions={{ color: color.PRIMARY, weight: 4 }}
          />
        )}
      </MapContainer>
    </div>
  );
}
