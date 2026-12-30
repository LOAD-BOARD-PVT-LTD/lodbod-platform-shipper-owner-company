import type { GeoCoordinate } from "@/core/contracts/domain";
import type { LogisticsPoiCategory } from "@/core/geo/types";
import { haversineMeters } from "./geoMath";

export const ONLINE_TRUCK_3D_ASSET_URL =
  "https://img.icons8.com/3d-fluency/188/truck.png";
export const TRUCK_3D_MODEL_FALLBACK = "/images/truck-3d-model.png";
export const TRUCK_3D_MODEL_SRC =
  process.env.NEXT_PUBLIC_TRUCK_3D_ASSET_URL || ONLINE_TRUCK_3D_ASSET_URL;

export const ONLINE_3D_ASSETS = {
  truck: TRUCK_3D_MODEL_SRC,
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

export type TruckTurnState = "straight" | "left" | "right";
export type TruckManeuverState =
  | "cruising"
  | "turning_left"
  | "turning_right"
  | "reversing"
  | "paused";

export interface DirectionalArrowPoint {
  lat: number;
  lng: number;
  bearingDeg: number;
}

export interface RouteTelemetrySample {
  lat: number;
  lng: number;
  bearingDeg: number;
  turnState: TruckTurnState;
  turnDeltaDeg: number;
  reversing: boolean;
  maneuver: TruckManeuverState;
  speedKmh: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  coveredKm: number;
  totalKm: number;
  totalDurationSeconds: number;
  progress: number;
}

export interface Truck3DMarkerOptions {
  bearingDeg: number;
  primaryColor?: string;
  status?: string;
  label?: string;
  size?: number;
  turnState?: TruckTurnState;
  reversing?: boolean;
  turnDeltaDeg?: number;
  showLabel?: boolean;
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
 * Compact at low/regional zooms (z=7 → 22px, z=10 → 29px) and smoothly scales up
 * as you zoom in for street-level tracking (z=16 → 62px, z=19 → 85px, z=22 → 112px).
 */
export function computeZoomScaledTruckSize(zoom: number): number {
  const safeZoom = Number.isFinite(zoom) ? zoom : 12;
  const clampedZoom = Math.min(22, Math.max(5, safeZoom));
  return Math.round(
    Math.max(22, Math.min(112, 22 + Math.pow(Math.max(0, clampedZoom - 7), 1.58) * 1.25))
  );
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

/**
 * Returns the shortest signed angle difference in (-180, 180].
 */
export function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  let delta = (((toDeg - fromDeg) % 360) + 540) % 360 - 180;
  if (delta === -180) delta = 180;
  return delta;
}

/**
 * Smoothly interpolates between two compass angles along the shortest arc, returning [0, 360).
 */
export function lerpAngleDegrees(fromDeg: number, toDeg: number, alpha: number): number {
  const t = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 0));
  return (((fromDeg + shortestAngleDelta(fromDeg, toDeg) * t) % 360) + 360) % 360;
}

export function formatDurationText(seconds: number): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

/**
 * Formats seconds as HH:MM:SS (when >= 1h) or MM:SS (clamped >= 0).
 */
export function formatClockDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function buildCumulativeDistances(points: GeoCoordinate[]): number[] {
  const cumulative: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1] + haversineMeters(points[i - 1], points[i]));
  }
  return cumulative;
}

/**
 * Binary-search lookup of position and bearing at a given distance along a precomputed path.
 */
export function samplePointAtDistance(
  points: GeoCoordinate[],
  cumulative: number[],
  targetDist: number
): DirectionalArrowPoint {
  if (points.length === 0) {
    return { lat: 0, lng: 0, bearingDeg: 0 };
  }
  if (points.length === 1) {
    return { lat: points[0].lat, lng: points[0].lng, bearingDeg: 0 };
  }

  const total = cumulative[cumulative.length - 1] ?? 0;
  if (total <= 0) {
    return {
      lat: points[0].lat,
      lng: points[0].lng,
      bearingDeg: computeBearingDegrees(points[0], points[points.length - 1]),
    };
  }

  const clamped = Math.max(0, Math.min(total, targetDist));
  if (clamped >= total) {
    const prev = points[points.length - 2];
    const last = points[points.length - 1];
    return {
      lat: last.lat,
      lng: last.lng,
      bearingDeg: computeBearingDegrees(prev, last),
    };
  }

  let lo = 1;
  let hi = cumulative.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cumulative[mid] < clamped) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }

  const segStart = cumulative[lo - 1];
  const segLen = cumulative[lo] - segStart;
  const localT = segLen > 0 ? (clamped - segStart) / segLen : 0;
  const a = points[lo - 1];
  const b = points[lo];
  return {
    lat: a.lat + (b.lat - a.lat) * localT,
    lng: a.lng + (b.lng - a.lng) * localT,
    bearingDeg: computeBearingDegrees(a, b),
  };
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
  const total = cumulative[cumulative.length - 1] ?? 0;
  return samplePointAtDistance(points, cumulative, total * clamped);
}

export function interpolateRouteTelemetry(
  points: GeoCoordinate[],
  fraction: number,
  options: {
    totalDistanceKm?: number;
    totalDurationSeconds?: number;
    reversing?: boolean;
    paused?: boolean;
    cumulative?: number[];
  } = {}
): RouteTelemetrySample {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  const cumulative = options.cumulative ?? buildCumulativeDistances(points);
  const totalMeters = cumulative[cumulative.length - 1] ?? 0;
  const targetDist = totalMeters * clamped;
  const here = samplePointAtDistance(points, cumulative, targetDist);

  const reversing = Boolean(options.reversing);
  const paused = Boolean(options.paused);

  const lookAheadMeters = Math.min(80, Math.max(20, totalMeters * 0.015));
  const probeDist = reversing
    ? Math.max(0, targetDist - lookAheadMeters)
    : Math.min(totalMeters, targetDist + lookAheadMeters);
  let turnDeltaDeg = 0;
  if (totalMeters > 1 && Math.abs(probeDist - targetDist) > 0.5) {
    const probePoint = samplePointAtDistance(points, cumulative, probeDist);
    turnDeltaDeg = reversing
      ? shortestAngleDelta(probePoint.bearingDeg, here.bearingDeg)
      : shortestAngleDelta(here.bearingDeg, probePoint.bearingDeg);
  }

  let turnState: TruckTurnState = "straight";
  if (turnDeltaDeg < -7) turnState = "left";
  else if (turnDeltaDeg > 7) turnState = "right";

  const totalKm =
    options.totalDistanceKm && options.totalDistanceKm > 0
      ? options.totalDistanceKm
      : Number((totalMeters / 1000).toFixed(1));

  const fallbackAvgKmh = 46;
  const totalDurationSeconds =
    options.totalDurationSeconds && options.totalDurationSeconds > 0
      ? Math.round(options.totalDurationSeconds)
      : totalKm > 0
        ? Math.max(60, Math.round((totalKm / fallbackAvgKmh) * 3600))
        : 60;

  const rawAvgKmh =
    totalDurationSeconds > 0 ? totalKm / (totalDurationSeconds / 3600) : fallbackAvgKmh;
  const baseKmh = Math.min(68, Math.max(22, rawAvgKmh || fallbackAvgKmh));
  const absTurn = Math.abs(turnDeltaDeg);

  let speedKmh = Math.round(baseKmh);
  if (paused) {
    speedKmh = 0;
  } else if (reversing) {
    speedKmh = absTurn > 7 ? 9 : 12;
  } else if (absTurn > 14) {
    speedKmh = Math.round(baseKmh * 0.55);
  } else if (absTurn > 7) {
    speedKmh = Math.round(baseKmh * 0.78);
  }

  let maneuver: TruckManeuverState = "cruising";
  if (paused) maneuver = "paused";
  else if (reversing) maneuver = "reversing";
  else if (turnState === "left") maneuver = "turning_left";
  else if (turnState === "right") maneuver = "turning_right";

  const coveredKm = Number((totalKm * clamped).toFixed(1));
  const elapsedSeconds = Math.round(totalDurationSeconds * clamped);
  const remainingSeconds = Math.max(0, Math.round(totalDurationSeconds * (1 - clamped)));

  return {
    lat: here.lat,
    lng: here.lng,
    bearingDeg: here.bearingDeg,
    turnState,
    turnDeltaDeg,
    reversing,
    maneuver,
    speedKmh,
    elapsedSeconds,
    remainingSeconds,
    coveredKm,
    totalKm,
    totalDurationSeconds,
    progress: clamped,
  };
}

/**
 * Mirrors East/West and adds natural slope pitch + subtle turn banking so N/S curves feel lively.
 */
export function computeTruckVisualTransform(
  bearingDeg: number,
  turnDeltaDeg = 0,
  bobPx = 0
): { flipX: 1 | -1; pitchDeg: number; transform: string } {
  const normalized = ((Number.isFinite(bearingDeg) ? bearingDeg : 0) % 360 + 360) % 360;
  const flipX: 1 | -1 = normalized > 180 ? -1 : 1;
  const rad = (normalized * Math.PI) / 180;
  const slopePitch = -Math.cos(rad) * 26;
  const bank = Math.max(-8, Math.min(8, (Number.isFinite(turnDeltaDeg) ? turnDeltaDeg : 0) * 0.25));
  const pitchDeg = Math.round((slopePitch + bank) * 10) / 10;
  const y = Number.isFinite(bobPx) ? bobPx : 0;
  return {
    flipX,
    pitchDeg,
    transform: `translateY(${y.toFixed(1)}px) scaleX(${flipX}) rotate(${pitchDeg}deg)`,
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
    arrows.push(samplePointAtDistance(points, cumulative, total * frac));
  }
  return arrows;
}

/**
 * Online 3D truck marker (with automatic local Scania fallback + inline SVG fallback) featuring
 * zoom-responsive compact sizing, directional compass arrow, headlight cones, blinking amber
 * turn signals, white/red reverse lamps, and pulsing REV badge for direct 60 FPS DOM updates.
 */
export function build3DTruckMarkerHtml({
  bearingDeg,
  primaryColor = "#2563EB",
  status,
  label,
  size = 44,
  turnState = "straight",
  reversing = false,
  turnDeltaDeg = 0,
  showLabel = true,
}: Truck3DMarkerOptions): string {
  const normalized = ((Number.isFinite(bearingDeg) ? Math.round(bearingDeg) : 0) % 360 + 360) % 360;
  const visual = computeTruckVisualTransform(normalized, turnDeltaDeg, 0);
  const isMoving =
    status === "EN_ROUTE" || status === "JOURNEY_STARTED" || status === "ACTIVE" || !status;
  const accent = escapeHtml(primaryColor);
  const safeLabel = label ? escapeHtml(label) : "";
  const w = Math.max(22, Math.round(size));
  const h = Math.round(w * 0.72);
  const containerH = h + 12;
  const leftBlinkClass = turnState === "left" ? "lodbod-turn-blink" : "";
  const rightBlinkClass = turnState === "right" ? "lodbod-turn-blink" : "";

  return `<div data-role="truck-root" data-reversing="${reversing ? "true" : "false"}" data-turn="${turnState}" data-zoom-size="${w}" style="position:relative;width:${w}px;height:${containerH}px;display:flex;align-items:center;justify-content:center;pointer-events:auto;">
  <svg data-role="truck-svg" width="${w}" height="${containerH}" viewBox="0 0 80 80" style="position:absolute;inset:0;overflow:visible;pointer-events:none;">
    <g data-role="truck-compass" transform="translate(40,40) rotate(${normalized})">
      <ellipse cx="0" cy="0" rx="22" ry="12" fill="${isMoving ? accent : "#64748B"}" fill-opacity="0.16" stroke="${reversing ? "#DC2626" : accent}" stroke-width="1.5" stroke-opacity="${isMoving ? "0.7" : "0.4"}"/>
      <g data-role="headlights" style="opacity:${reversing ? "0" : isMoving ? "0.85" : "0.25"};">
        <polygon points="-7,-14 -14,-34 -1,-34" fill="#FEF08A" fill-opacity="0.34"/>
        <polygon points="7,-14 1,-34 14,-34" fill="#FEF08A" fill-opacity="0.34"/>
      </g>
      <g data-role="reverse-lights" style="opacity:${reversing ? "1" : "0"};">
        <line x1="-10" y1="15" x2="10" y2="15" stroke="#EF4444" stroke-width="3.2" stroke-linecap="round"/>
        <polygon points="-8,15 -14,32 -1,32" fill="#FFFFFF" fill-opacity="0.55"/>
        <polygon points="8,15 1,32 14,32" fill="#FFFFFF" fill-opacity="0.55"/>
      </g>
      <circle data-role="blinker-left" class="${leftBlinkClass}" cx="-13" cy="-10" r="3.4" fill="#F59E0B" stroke="#78350F" stroke-width="0.7" style="opacity:${turnState === "left" ? "1" : "0"};"/>
      <circle data-role="blinker-right" class="${rightBlinkClass}" cx="13" cy="-10" r="3.4" fill="#F59E0B" stroke="#78350F" stroke-width="0.7" style="opacity:${turnState === "right" ? "1" : "0"};"/>
      <path d="M0 -21 L5.5 -11 L0 -13.5 L-5.5 -11 Z" fill="${reversing ? "#DC2626" : accent}" stroke="#FFFFFF" stroke-width="0.9"/>
    </g>
  </svg>
  <img
    data-role="truck-img"
    src="${escapeHtml(TRUCK_3D_MODEL_SRC)}"
    alt="3D Freight Truck"
    width="${w}"
    height="${h}"
    draggable="false"
    style="position:relative;width:${w}px;height:${h}px;object-fit:contain;transform:${visual.transform};transform-origin:center center;will-change:transform;filter:drop-shadow(0 4px 5px rgba(15,23,42,0.45));pointer-events:auto;"
    onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='${TRUCK_3D_MODEL_FALLBACK}';}else{this.style.display='none';if(this.nextElementSibling){this.nextElementSibling.style.display='block';}}"
  />
  <svg width="28" height="28" viewBox="0 0 24 24" style="display:none;position:relative;fill:${accent};">
    <path d="M3 6h11v9H3V6zm12 3h3l3 3.5V15h-6V9zm-9 8a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm12 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/>
  </svg>
  <div data-role="rev-badge" class="${reversing ? "lodbod-rev-badge" : ""}" style="position:absolute;top:-11px;left:50%;transform:translateX(-50%);background:#DC2626;color:#FFFFFF;font-size:9px;font-weight:800;letter-spacing:0.04em;padding:0 5px;border-radius:999px;border:1px solid #FFFFFF;box-shadow:0 2px 4px rgba(15,23,42,0.35);line-height:13px;display:${reversing ? "block" : "none"};pointer-events:none;">REV</div>
  ${
    safeLabel
      ? `<div data-role="truck-label" style="position:absolute;bottom:-11px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,0.92);color:#FFFFFF;font-size:10px;font-weight:700;padding:1px 6px;border-radius:999px;white-space:nowrap;border:1px solid rgba(255,255,255,0.75);box-shadow:0 2px 5px rgba(15,23,42,0.35);line-height:14px;display:${showLabel ? "block" : "none"};pointer-events:none;">${safeLabel}</div>`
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
