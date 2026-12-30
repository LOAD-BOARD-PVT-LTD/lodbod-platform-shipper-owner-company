import type { GeoCoordinate } from "@/core/contracts/domain";
import type { LogisticsPoiCategory } from "@/core/geo/types";
import { haversineMeters } from "./geoMath";

export const ONLINE_3D_ASSETS = {
  truck: "https://img.icons8.com/3d-fluency/94/truck.png",
  poi: {
    fuel: "https://img.icons8.com/3d-fluency/94/gas-station.png",
    parking: "https://img.icons8.com/3d-fluency/94/parking.png",
    workshop: "https://img.icons8.com/3d-fluency/94/wrench.png",
    weighbridge: "https://img.icons8.com/3d-fluency/94/scales.png",
    rest_area: "https://img.icons8.com/3d-fluency/94/place-marker.png",
    restaurant: "https://img.icons8.com/3d-fluency/94/restaurant.png",
    lodging: "https://img.icons8.com/3d-fluency/94/place-marker.png",
    warehouse: "https://img.icons8.com/3d-fluency/94/delivery.png",
    loading: "https://img.icons8.com/3d-fluency/94/delivery.png",
  } satisfies Record<LogisticsPoiCategory, string>,
} as const;

export interface DirectionalArrowPoint {
  lat: number;
  lng: number;
  bearingDeg: number;
}

export interface Truck3DMarkerOptions {
  bearingDeg: number;
  primaryColor?: string;
  status?: string;
  label?: string;
  size?: number;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Returns compass bearing in degrees [0, 360) where 0 = North, 90 = East, 180 = South, 270 = West.
 */
export function computeBearingDegrees(from: GeoCoordinate, to: GeoCoordinate): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);

  if (Math.abs(to.lat - from.lat) < 1e-9 && Math.abs(to.lng - from.lng) < 1e-9) {
    return 0;
  }

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function formatDurationText(seconds: number): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

function buildCumulativeDistances(points: GeoCoordinate[]): number[] {
  const cumulative: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1] + haversineMeters(points[i - 1], points[i]));
  }
  return cumulative;
}

export function interpolatePointAlongPath(
  points: GeoCoordinate[],
  fraction: number
): DirectionalArrowPoint {
  if (points.length === 0) {
    return { lat: 0, lng: 0, bearingDeg: 0 };
  }
  if (points.length === 1) {
    return { lat: points[0].lat, lng: points[0].lng, bearingDeg: 0 };
  }

  const clamped = Math.max(0, Math.min(1, fraction));
  const cumulative = buildCumulativeDistances(points);
  const total = cumulative[cumulative.length - 1];
  if (total <= 0) {
    return {
      lat: points[0].lat,
      lng: points[0].lng,
      bearingDeg: computeBearingDegrees(points[0], points[points.length - 1]),
    };
  }

  const targetDist = total * clamped;
  for (let i = 1; i < cumulative.length; i++) {
    if (cumulative[i] >= targetDist) {
      const segStart = cumulative[i - 1];
      const segLen = cumulative[i] - segStart;
      const localT = segLen > 0 ? (targetDist - segStart) / segLen : 0;
      const a = points[i - 1];
      const b = points[i];
      return {
        lat: a.lat + (b.lat - a.lat) * localT,
        lng: a.lng + (b.lng - a.lng) * localT,
        bearingDeg: computeBearingDegrees(a, b),
      };
    }
  }

  const prev = points[points.length - 2];
  const last = points[points.length - 1];
  return {
    lat: last.lat,
    lng: last.lng,
    bearingDeg: computeBearingDegrees(prev, last),
  };
}

export function sampleDirectionalArrows(
  points: GeoCoordinate[],
  maxArrows = 6
): DirectionalArrowPoint[] {
  if (points.length < 2 || maxArrows <= 0) return [];
  const cumulative = buildCumulativeDistances(points);
  const total = cumulative[cumulative.length - 1];
  if (total < 150) return [];

  const count = Math.min(maxArrows, Math.max(2, Math.floor(total / 25_000) + 2));
  const arrows: DirectionalArrowPoint[] = [];
  for (let i = 1; i <= count; i++) {
    const frac = i / (count + 1);
    arrows.push(interpolatePointAlongPath(points, frac));
  }
  return arrows;
}

/**
 * Realistic glossy online 3D truck marker (Icons8 3D Fluency) inside a directional GPS
 * compass halo rotated to `bearingDeg`, flipping cleanly East/West and falling back to an
 * inline SVG truck if the CDN cannot be reached.
 */
export function build3DTruckMarkerHtml({
  bearingDeg,
  primaryColor = "#2563EB",
  status,
  label,
  size = 58,
}: Truck3DMarkerOptions): string {
  const normalized = ((Number.isFinite(bearingDeg) ? Math.round(bearingDeg) : 0) % 360 + 360) % 360;
  const flipX = normalized > 180 ? -1 : 1;
  const isMoving =
    status === "EN_ROUTE" || status === "JOURNEY_STARTED" || status === "ACTIVE" || !status;
  const accent = escapeHtml(primaryColor);
  const safeLabel = label ? escapeHtml(label) : "";
  const imgSize = Math.round(size * 0.66);

  return `<div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;pointer-events:auto;">
  <svg width="${size}" height="${size}" viewBox="0 0 64 64" style="position:absolute;inset:0;transform:rotate(${normalized}deg);overflow:visible;pointer-events:none;">
    <circle cx="32" cy="32" r="24" fill="${isMoving ? accent : "#64748B"}" fill-opacity="0.16" stroke="${accent}" stroke-width="2" stroke-opacity="${isMoving ? "0.75" : "0.45"}"/>
    <path d="M32 1 L38 11 L32 8.5 L26 11 Z" fill="${accent}" stroke="#FFFFFF" stroke-width="1"/>
  </svg>
  <div style="position:relative;width:${imgSize + 8}px;height:${imgSize + 8}px;border-radius:50%;background:radial-gradient(circle at 35% 30%, #FFFFFF 0%, #F1F5F9 78%, #E2E8F0 100%);border:2px solid #FFFFFF;box-shadow:0 5px 14px rgba(15,23,42,0.34);display:flex;align-items:center;justify-content:center;">
    <img
      src="${ONLINE_3D_ASSETS.truck}"
      alt="3D Freight Truck"
      width="${imgSize}"
      height="${imgSize}"
      draggable="false"
      style="width:${imgSize}px;height:${imgSize}px;object-fit:contain;transform:scaleX(${flipX});filter:drop-shadow(0 2px 3px rgba(15,23,42,0.28));"
      onerror="this.style.display='none';if(this.nextElementSibling){this.nextElementSibling.style.display='block';}"
    />
    <svg width="${Math.round(imgSize * 0.72)}" height="${Math.round(imgSize * 0.72)}" viewBox="0 0 24 24" style="display:none;fill:${accent};">
      <path d="M3 6h11v9H3V6zm12 3h3l3 3.5V15h-6V9zm-9 8a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm12 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/>
    </svg>
  </div>
  ${
    safeLabel
      ? `<div style="position:absolute;bottom:-14px;left:50%;transform:translateX(-50%);background:#0F172A;color:#FFFFFF;font-size:10px;font-weight:700;padding:1px 6px;border-radius:999px;white-space:nowrap;border:1px solid rgba(255,255,255,0.72);box-shadow:0 2px 5px rgba(15,23,42,0.3);line-height:14px;">${safeLabel}</div>`
      : ""
  }
</div>`;
}

export function buildDirectionalArrowHtml(
  bearingDeg: number,
  arrowColor = "#1D4ED8"
): string {
  const safeBearing = Number.isFinite(bearingDeg) ? Math.round(bearingDeg) : 0;
  const safeColor = escapeHtml(arrowColor);
  return `<div style="width:22px;height:22px;border-radius:50%;background:#FFFFFF;border:2px solid ${safeColor};box-shadow:0 2px 6px rgba(15,23,42,0.28);display:flex;align-items:center;justify-content:center;">
  <svg width="13" height="13" viewBox="0 0 24 24" style="transform:rotate(${safeBearing}deg);display:block;">
    <path d="M12 3 L20 19 L12 15 L4 19 Z" fill="${safeColor}"/>
  </svg>
</div>`;
}

export function buildLocationPinHtml(bgColor: string, label?: string): string {
  const safeColor = escapeHtml(bgColor);
  const safeLabel = label ? escapeHtml(label) : "";
  const gradId = `pin-gloss-${safeColor.replace(/[^a-zA-Z0-9]/g, "")}`;
  return `<div style="position:relative;width:32px;height:38px;filter:drop-shadow(0 4px 6px rgba(15,23,42,0.4));">
  <svg width="32" height="38" viewBox="0 0 32 38" fill="none">
    <defs>
      <radialGradient id="${gradId}" cx="35%" cy="28%" r="70%">
        <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0.18"/>
      </radialGradient>
    </defs>
    <path d="M16 1C7.716 1 1 7.716 1 16C1 26.5 16 37 16 37C16 37 31 26.5 31 16C31 7.716 24.284 1 16 1Z" fill="${safeColor}" stroke="#FFFFFF" stroke-width="2"/>
    <path d="M16 1C7.716 1 1 7.716 1 16C1 26.5 16 37 16 37C16 37 31 26.5 31 16C31 7.716 24.284 1 16 1Z" fill="url(#${gradId})"/>
    <circle cx="16" cy="15.5" r="7.2" fill="#FFFFFF" fill-opacity="0.97"/>
    ${
      safeLabel
        ? `<text x="16" y="19" text-anchor="middle" font-size="10" font-weight="800" fill="${safeColor}" font-family="system-ui,-apple-system,sans-serif">${safeLabel}</text>`
        : `<circle cx="16" cy="15.5" r="3" fill="${safeColor}"/>`
    }
  </svg>
</div>`;
}

const POI_STYLE_MAP: Record<LogisticsPoiCategory, { bg: string; glyph: string }> = {
  fuel: { bg: "#EA580C", glyph: "F" },
  parking: { bg: "#2563EB", glyph: "P" },
  workshop: { bg: "#475569", glyph: "W" },
  weighbridge: { bg: "#7C3AED", glyph: "WB" },
  rest_area: { bg: "#0D9488", glyph: "R" },
  restaurant: { bg: "#D97706", glyph: "D" },
  lodging: { bg: "#0284C7", glyph: "H" },
  warehouse: { bg: "#15803D", glyph: "WH" },
  loading: { bg: "#B45309", glyph: "LD" },
};

export function buildPoiMarkerHtml(category: LogisticsPoiCategory, label?: string): string {
  const style = POI_STYLE_MAP[category] ?? { bg: "#334155", glyph: "S" };
  const iconUrl = ONLINE_3D_ASSETS.poi[category] ?? ONLINE_3D_ASSETS.poi.rest_area;
  const text = escapeHtml(label || style.glyph);
  const fontSize = text.length >= 2 ? 9 : 11;
  return `<div data-glyph="${text}" style="width:32px;height:32px;border-radius:10px;background:radial-gradient(circle at 30% 25%,#FFFFFF 0%,#F8FAFC 100%);border:2px solid ${style.bg};box-shadow:0 3px 8px rgba(15,23,42,0.3);display:flex;align-items:center;justify-content:center;position:relative;">
  <img src="${iconUrl}" alt="${text}" width="22" height="22" draggable="false" style="width:22px;height:22px;object-fit:contain;" onerror="this.style.display='none';if(this.nextElementSibling){this.nextElementSibling.style.display='flex';}"/>
  <span style="display:none;width:100%;height:100%;border-radius:8px;background:${style.bg};color:#FFFFFF;align-items:center;justify-content:center;font-size:${fontSize}px;font-weight:800;font-family:system-ui,-apple-system,sans-serif;">${text}</span>
</div>`;
}

export function buildUserGpsMarkerHtml(): string {
  return `<div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
  <div style="position:absolute;width:24px;height:24px;border-radius:50%;background:rgba(37,99,235,0.22);border:1.5px solid rgba(37,99,235,0.45);"></div>
  <div style="position:relative;width:12px;height:12px;border-radius:50%;background:#2563EB;border:2.5px solid #FFFFFF;box-shadow:0 1px 4px rgba(15,23,42,0.35);"></div>
</div>`;
}
