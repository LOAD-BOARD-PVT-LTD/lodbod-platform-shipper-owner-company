import type { GeoCoordinate } from "@/core/contracts/domain";
import type { LogisticsPoiCategory } from "@/core/geo/types";
import { haversineMeters } from "./geoMath";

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
 * Crisp 3D-shaded isometric top-down freight truck SVG facing compass `bearingDeg`
 * (0 deg = North / straight up). Pure inline SVG keeps bundle weight negligible on Workers.
 */
export function build3DTruckMarkerHtml({
  bearingDeg,
  primaryColor = "#2563EB",
  status,
  label,
  size = 54,
}: Truck3DMarkerOptions): string {
  const safeBearing = Number.isFinite(bearingDeg) ? Math.round(bearingDeg) : 0;
  const isMoving =
    status === "EN_ROUTE" || status === "JOURNEY_STARTED" || status === "ACTIVE" || !status;
  const accent = escapeHtml(primaryColor);
  const safeLabel = label ? escapeHtml(label) : "";
  const pulseRing = isMoving
    ? `<circle cx="32" cy="32" r="24" fill="${accent}" fill-opacity="0.14" stroke="${accent}" stroke-opacity="0.45" stroke-width="1.5"/>`
    : "";

  return `<div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;pointer-events:auto;">
  <svg width="${size}" height="${size}" viewBox="0 0 64 64" style="transform:rotate(${safeBearing}deg);filter:drop-shadow(2px 6px 5px rgba(15,23,42,0.38));overflow:visible;">
    ${pulseRing}
    <g>
      <!-- Ground contact shadow (offset for 3D elevation) -->
      <rect x="22" y="13" width="22" height="42" rx="4" fill="rgba(15,23,42,0.34)" transform="translate(2.5,3)"/>
      <!-- Wheels (rear dual axle + front steering axle) -->
      <rect x="18" y="42" width="4" height="8" rx="1.5" fill="#0F172A"/>
      <rect x="42" y="42" width="4" height="8" rx="1.5" fill="#0F172A"/>
      <rect x="18" y="30" width="4" height="7" rx="1.5" fill="#0F172A"/>
      <rect x="42" y="30" width="4" height="7" rx="1.5" fill="#0F172A"/>
      <rect x="19" y="14" width="3.5" height="6.5" rx="1.5" fill="#0F172A"/>
      <rect x="41.5" y="14" width="3.5" height="6.5" rx="1.5" fill="#0F172A"/>
      <!-- 3D Cargo Trailer body & beveled side walls -->
      <rect x="20.5" y="24" width="23" height="29" rx="2.5" fill="#CBD5E1" stroke="#475569" stroke-width="0.8"/>
      <rect x="22" y="25" width="20" height="26.5" rx="1.8" fill="#F8FAFC"/>
      <rect x="23" y="26" width="18" height="24.5" rx="1.2" fill="#FFFFFF"/>
      <!-- Cargo roof structural ribs (3D bevel highlights) -->
      <line x1="23.5" y1="31" x2="40.5" y2="31" stroke="#E2E8F0" stroke-width="1.2"/>
      <line x1="23.5" y1="36.5" x2="40.5" y2="36.5" stroke="#E2E8F0" stroke-width="1.2"/>
      <line x1="23.5" y1="42" x2="40.5" y2="42" stroke="#E2E8F0" stroke-width="1.2"/>
      <line x1="23.5" y1="47" x2="40.5" y2="47" stroke="#E2E8F0" stroke-width="1.2"/>
      <!-- Branded side racing stripe on trailer roof -->
      <rect x="29.5" y="26.5" width="5" height="23.5" rx="1" fill="${accent}" fill-opacity="0.88"/>
      <!-- Fifth-wheel hitch gap -->
      <rect x="26" y="21.5" width="12" height="3" fill="#334155"/>
      <!-- 3D Truck Cab -->
      <rect x="21.5" y="9" width="21" height="14" rx="4" fill="${accent}" stroke="#0F172A" stroke-opacity="0.35" stroke-width="0.8"/>
      <!-- Cab roof bevel highlight -->
      <rect x="24" y="13.5" width="16" height="7.5" rx="2" fill="#FFFFFF" fill-opacity="0.22"/>
      <!-- Windshield (glass gradient effect) -->
      <path d="M23.5 13 C23.5 10.7 25.5 10.3 32 10.3 C38.5 10.3 40.5 10.7 40.5 13 L39.5 15 L24.5 15 Z" fill="#0F172A"/>
      <path d="M25.5 11.4 L32 11.2 L30 14 L25 14 Z" fill="#38BDF8" fill-opacity="0.55"/>
      <!-- Side mirrors -->
      <rect x="18" y="12.5" width="3" height="2" rx="0.8" fill="#1E293B"/>
      <rect x="43" y="12.5" width="3" height="2" rx="0.8" fill="#1E293B"/>
      <!-- LED Headlights & subtle beams -->
      <rect x="23" y="8.2" width="4" height="1.6" rx="0.6" fill="#FEF08A"/>
      <rect x="37" y="8.2" width="4" height="1.6" rx="0.6" fill="#FEF08A"/>
      <polygon points="23,8 27,8 29,2 21,2" fill="rgba(254,240,138,0.28)"/>
      <polygon points="37,8 41,8 43,2 35,2" fill="rgba(254,240,138,0.28)"/>
      <!-- Rear brake lights -->
      <rect x="22.5" y="51.8" width="3.5" height="1.4" rx="0.5" fill="#EF4444"/>
      <rect x="38" y="51.8" width="3.5" height="1.4" rx="0.5" fill="#EF4444"/>
    </g>
  </svg>
  ${
    safeLabel
      ? `<div style="position:absolute;bottom:-14px;left:50%;transform:translateX(-50%);background:#0F172A;color:#FFFFFF;font-size:10px;font-weight:700;padding:1px 6px;border-radius:999px;white-space:nowrap;border:1px solid rgba(255,255,255,0.65);box-shadow:0 2px 5px rgba(15,23,42,0.3);line-height:14px;">${safeLabel}</div>`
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
  return `<div style="position:relative;width:32px;height:38px;filter:drop-shadow(0 3px 5px rgba(15,23,42,0.38));">
  <svg width="32" height="38" viewBox="0 0 32 38" fill="none">
    <path d="M16 1C7.716 1 1 7.716 1 16C1 26.5 16 37 16 37C16 37 31 26.5 31 16C31 7.716 24.284 1 16 1Z" fill="${safeColor}" stroke="#FFFFFF" stroke-width="2"/>
    <circle cx="16" cy="15.5" r="7" fill="#FFFFFF" fill-opacity="0.96"/>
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
  const text = escapeHtml(label || style.glyph);
  const fontSize = text.length >= 2 ? 9 : 11;
  return `<div style="width:26px;height:26px;border-radius:8px;background:${style.bg};border:2px solid #FFFFFF;box-shadow:0 2px 6px rgba(15,23,42,0.34);display:flex;align-items:center;justify-content:center;color:#FFFFFF;font-size:${fontSize}px;font-weight:800;font-family:system-ui,-apple-system,sans-serif;">${text}</div>`;
}

export function buildUserGpsMarkerHtml(): string {
  return `<div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
  <div style="position:absolute;width:24px;height:24px;border-radius:50%;background:rgba(37,99,235,0.22);border:1.5px solid rgba(37,99,235,0.45);"></div>
  <div style="position:relative;width:12px;height:12px;border-radius:50%;background:#2563EB;border:2.5px solid #FFFFFF;box-shadow:0 1px 4px rgba(15,23,42,0.35);"></div>
</div>`;
}
