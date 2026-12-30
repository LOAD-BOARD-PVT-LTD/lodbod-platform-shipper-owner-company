import type {
  GeoCoordinate,
  ReverseGeocodeRequestItem,
  ReverseGeocodeResultItem,
} from "@/core/contracts/domain";

const MAX_GEO_CACHE_SIZE = 5_000;
const GEO_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

const MAX_SEARCH_CACHE_SIZE = 1_000;
const SEARCH_TTL_MS = 1000 * 60 * 10; // 10 minutes

const MAX_ROUTE_CACHE_SIZE = 2_000;
const ROUTE_TTL_MS = 1000 * 60 * 30; // 30 minutes

const DEFAULT_OSM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";
const DEFAULT_OSM_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const DEFAULT_OSRM_ROUTE_URL = "https://router.project-osrm.org/route/v1/driving";
const OSM_USER_AGENT = "LodbodPortal/1.0 (+https://lodbod.com)";

export interface OsmSearchPlace {
  placeId: string;
  label: string;
  displayName: string;
  lat: number;
  lng: number;
  type?: string;
}

export interface RoadRouteResult {
  geometry: GeoCoordinate[];
  distanceMeters: number;
  distanceKm: number;
  durationSeconds: number;
  durationText: string;
  source: "osrm" | "fallback";
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class BoundedLruCache<T> {
  private readonly cache = new Map<string, CacheEntry<T>>();

  constructor(
    private readonly maxSize: number,
    private readonly ttlMs: number
  ) {}

  get(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxSize) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  size(): number {
    return this.cache.size;
  }

  clear(): void {
    this.cache.clear();
  }
}

const globalForGeo = globalThis as unknown as {
  __lodbodGeoCache?: BoundedLruCache<string>;
  __lodbodGeoSearchCache?: BoundedLruCache<OsmSearchPlace[]>;
  __lodbodGeoRouteCache?: BoundedLruCache<RoadRouteResult>;
};

export const geoCache =
  globalForGeo.__lodbodGeoCache ??
  (globalForGeo.__lodbodGeoCache = new BoundedLruCache<string>(MAX_GEO_CACHE_SIZE, GEO_TTL_MS));

export const geoSearchCache =
  globalForGeo.__lodbodGeoSearchCache ??
  (globalForGeo.__lodbodGeoSearchCache = new BoundedLruCache<OsmSearchPlace[]>(
    MAX_SEARCH_CACHE_SIZE,
    SEARCH_TTL_MS
  ));

export const geoRouteCache =
  globalForGeo.__lodbodGeoRouteCache ??
  (globalForGeo.__lodbodGeoRouteCache = new BoundedLruCache<RoadRouteResult>(
    MAX_ROUTE_CACHE_SIZE,
    ROUTE_TTL_MS
  ));

export function makeGeoKey(lat: number, lng: number): string {
  return `${lat.toFixed(5)},${lng.toFixed(5)}`;
}

const NEPAL_KNOWN_HUBS: Array<{ name: string; lat: number; lng: number }> = [
  { name: "Kalanki, Kathmandu, Bagmati", lat: 27.6939, lng: 85.2818 },
  { name: "Bhanimandal, Lalitpur, Bagmati", lat: 27.671041, lng: 85.307422 },
  { name: "Birgunj Dry Port, Parsa, Madhesh", lat: 27.0104, lng: 84.8777 },
  { name: "Narayanghat, Chitwan, Bagmati", lat: 27.7024, lng: 84.4272 },
  { name: "Pokhara Industrial Estate, Kaski, Gandaki", lat: 28.2096, lng: 83.9856 },
  { name: "Butwal Traffic Chowk, Rupandehi, Lumbini", lat: 27.7006, lng: 83.4484 },
  { name: "Biratnagar Customs, Morang, Koshi", lat: 26.4525, lng: 87.2718 },
  { name: "Nepalgunj, Banke, Lumbini", lat: 28.05, lng: 81.6167 },
  { name: "Hetauda Industrial Area, Makwanpur, Bagmati", lat: 27.4284, lng: 85.0322 },
  { name: "Dharan, Sunsari, Koshi", lat: 26.8065, lng: 87.2846 },
];

const NEPAL_MOCK_SEARCH_PLACES: Array<{ name: string; lat: number; lng: number }> = [
  ...NEPAL_KNOWN_HUBS,
  { name: "Bhaktapur Durbar Square, Bhaktapur, Bagmati", lat: 27.6722, lng: 85.4298 },
  { name: "Bhairahawa, Siddharthanagar, Rupandehi, Lumbini", lat: 27.5065, lng: 83.4508 },
  { name: "Itahari Chowk, Sunsari, Koshi", lat: 26.6646, lng: 87.2718 },
  { name: "Janakpur, Dhanusha, Madhesh", lat: 26.7271, lng: 85.9255 },
  { name: "Dhangadhi, Kailali, Sudurpashchim", lat: 28.6852, lng: 80.5877 },
  { name: "Mugling, Chitwan, Bagmati", lat: 27.8548, lng: 84.5608 },
  { name: "Pathlaiya, Bara, Madhesh", lat: 27.1856, lng: 84.9693 },
  { name: "Simara, Bara, Madhesh", lat: 27.1636, lng: 84.9803 },
  { name: "Banepa, Kavrepalanchok, Bagmati", lat: 27.6298, lng: 85.5214 },
  { name: "Dhulikhel, Kavrepalanchok, Bagmati", lat: 27.6221, lng: 85.5428 },
];

function approximateNepalLocation(lat: number, lng: number): string {
  let closest = NEPAL_KNOWN_HUBS[0];
  let minDist = Number.POSITIVE_INFINITY;
  for (const hub of NEPAL_KNOWN_HUBS) {
    const d = Math.hypot(lat - hub.lat, lng - hub.lng);
    if (d < minDist) {
      minDist = d;
      closest = hub;
    }
  }
  if (minDist < 0.35) {
    return closest.name;
  }
  return `Nepal (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
}

function formatOsmAddress(
  json: {
    name?: string;
    display_name?: string;
    address?: Record<string, string | undefined>;
  }
): string | null {
  const addr = json.address;
  if (addr && typeof addr === "object") {
    const parts: string[] = [];
    const pushUnique = (val?: string) => {
      const cleaned = val?.trim();
      if (!cleaned) return;
      if (!parts.some((p) => p.toLowerCase() === cleaned.toLowerCase())) {
        parts.push(cleaned);
      }
    };

    pushUnique(
      json.name ||
        addr.amenity ||
        addr.building ||
        addr.industrial ||
        addr.shop ||
        addr.office
    );
    pushUnique(addr.road);
    pushUnique(addr.neighbourhood || addr.suburb || addr.quarter || addr.hamlet);
    pushUnique(addr.city_district || addr.village || addr.town || addr.city || addr.municipality);
    pushUnique(addr.county || addr.district);
    pushUnique(addr.state);

    if (parts.length > 0) {
      return parts.slice(0, 5).join(", ");
    }
  }

  return json.display_name?.trim() || null;
}

function formatDuration(seconds: number): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

function haversineMetersLocal(a: GeoCoordinate, b: GeoCoordinate): number {
  const R = 6371000;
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

function buildFallbackRoute(waypoints: GeoCoordinate[]): RoadRouteResult {
  const geometry: GeoCoordinate[] = [];
  let straightMeters = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const start = waypoints[i];
    const end = waypoints[i + 1];
    straightMeters += haversineMetersLocal(start, end);
    const segments = 12;
    for (let s = 0; s < segments; s++) {
      const t = s / segments;
      geometry.push({
        lat: Number((start.lat + (end.lat - start.lat) * t).toFixed(6)),
        lng: Number((start.lng + (end.lng - start.lng) * t).toFixed(6)),
      });
    }
  }
  const last = waypoints[waypoints.length - 1];
  geometry.push({ lat: last.lat, lng: last.lng });

  // Road-factor estimate (~1.25x straight-line distance in Nepal highway terrain)
  const distanceMeters = Math.round(straightMeters * 1.25);
  const distanceKm = Number((distanceMeters / 1000).toFixed(1));
  // Average Nepal freight highway speed ~38 km/h
  const durationSeconds = Math.max(60, Math.round((distanceKm / 38) * 3600));

  return {
    geometry,
    distanceMeters,
    distanceKm,
    durationSeconds,
    durationText: formatDuration(durationSeconds),
    source: "fallback",
  };
}

async function resolveCoordinateUpstream(lat: number, lng: number): Promise<string> {
  const driver = (process.env.BACKEND_DRIVER || "mock").toLowerCase();
  if (driver === "mock") {
    return approximateNepalLocation(lat, lng);
  }

  const osmUrl = process.env.OSM_REVERSE_GEOCODE_URL?.trim() || DEFAULT_OSM_REVERSE_URL;

  try {
    const url = new URL(osmUrl);
    url.searchParams.set("lat", String(lat));
    url.searchParams.set("lon", String(lng));
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("zoom", "18");

    const res = await fetch(url.toString(), {
      signal: AbortSignal.timeout(4000),
      headers: {
        Accept: "application/json",
        "Accept-Language": "en",
        "User-Agent": OSM_USER_AGENT,
      },
    });
    if (res.ok) {
      const json = (await res.json()) as {
        name?: string;
        display_name?: string;
        address?: Record<string, string | undefined>;
      };
      const formatted = formatOsmAddress(json);
      if (formatted) {
        return formatted;
      }
    }
  } catch {
    // Graceful fallback so coordinate lists never fail if OSM times out
  }
  return approximateNepalLocation(lat, lng);
}

export async function reverseGeocodeBatch(
  coords: ReverseGeocodeRequestItem[]
): Promise<ReverseGeocodeResultItem[]> {
  const deduped = new Map<string, ReverseGeocodeRequestItem>();
  for (const c of coords) {
    if (Number.isFinite(c.lat) && Number.isFinite(c.lng)) {
      const key = makeGeoKey(c.lat, c.lng);
      if (!deduped.has(key)) {
        deduped.set(key, c);
      }
    }
  }

  const results: ReverseGeocodeResultItem[] = [];
  const misses: Array<{ key: string; lat: number; lng: number }> = [];

  for (const [key, item] of deduped.entries()) {
    const cached = geoCache.get(key);
    if (cached) {
      results.push({ key, lat: item.lat, lng: item.lng, label: cached });
    } else {
      misses.push({ key, lat: item.lat, lng: item.lng });
    }
  }

  if (misses.length > 0) {
    const resolvedMisses = await Promise.all(
      misses.map(async (miss) => {
        const label = await resolveCoordinateUpstream(miss.lat, miss.lng);
        geoCache.set(miss.key, label);
        return {
          key: miss.key,
          lat: miss.lat,
          lng: miss.lng,
          label,
        };
      })
    );
    results.push(...resolvedMisses);
  }

  return results;
}

interface NominatimSearchHit {
  place_id?: number | string;
  osm_id?: number | string;
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
  type?: string;
  address?: Record<string, string | undefined>;
}

async function queryNominatimSearch(
  baseUrl: string,
  query: string,
  limit: number,
  countryCode?: string
): Promise<OsmSearchPlace[]> {
  const url = new URL(baseUrl);
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("limit", String(limit));
  if (countryCode) {
    url.searchParams.set("countrycodes", countryCode);
  }

  const res = await fetch(url.toString(), {
    signal: AbortSignal.timeout(4000),
    headers: {
      Accept: "application/json",
      "Accept-Language": "en",
      "User-Agent": OSM_USER_AGENT,
    },
  });
  if (!res.ok) return [];
  const raw = (await res.json()) as unknown;
  if (!Array.isArray(raw)) return [];

  const out: OsmSearchPlace[] = [];
  for (const entry of raw as NominatimSearchHit[]) {
    const lat = Number(entry.lat);
    const lng = Number(entry.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const displayName = entry.display_name?.trim() || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    const label = formatOsmAddress(entry) || displayName;
    out.push({
      placeId: String(entry.place_id ?? entry.osm_id ?? `${lat.toFixed(5)}_${lng.toFixed(5)}`),
      label,
      displayName,
      lat,
      lng,
      type: entry.type,
    });
  }
  return out;
}

export async function searchOsmPlaces(query: string, limit = 6): Promise<OsmSearchPlace[]> {
  const cleaned = query.trim();
  const safeLimit = Math.min(10, Math.max(1, Math.floor(limit || 6)));
  if (cleaned.length < 2) return [];

  const driver = (process.env.BACKEND_DRIVER || "mock").toLowerCase();
  const cacheKey = `${driver}:${cleaned.toLowerCase()}:${safeLimit}`;
  const cached = geoSearchCache.get(cacheKey);
  if (cached) return cached;

  if (driver === "mock") {
    const lower = cleaned.toLowerCase();
    const matches = NEPAL_MOCK_SEARCH_PLACES.filter((p) =>
      p.name.toLowerCase().includes(lower)
    )
      .slice(0, safeLimit)
      .map((p, idx) => ({
        placeId: `mock-${idx}-${p.lat.toFixed(4)}`,
        label: p.name,
        displayName: `${p.name}, Nepal`,
        lat: p.lat,
        lng: p.lng,
        type: "city",
      }));
    geoSearchCache.set(cacheKey, matches);
    return matches;
  }

  const baseUrl = process.env.OSM_SEARCH_URL?.trim() || DEFAULT_OSM_SEARCH_URL;
  try {
    let hits = await queryNominatimSearch(baseUrl, cleaned, safeLimit, "np");
    if (hits.length === 0 && cleaned.length >= 3) {
      hits = await queryNominatimSearch(baseUrl, cleaned, safeLimit);
    }
    if (hits.length > 0) {
      geoSearchCache.set(cacheKey, hits);
      return hits;
    }
  } catch {
    // Fall back to curated Nepal logistics hubs if Nominatim times out
  }

  const lower = cleaned.toLowerCase();
  return NEPAL_MOCK_SEARCH_PLACES.filter((p) => p.name.toLowerCase().includes(lower))
    .slice(0, safeLimit)
    .map((p, idx) => ({
      placeId: `hub-${idx}-${p.lat.toFixed(4)}`,
      label: p.name,
      displayName: `${p.name}, Nepal`,
      lat: p.lat,
      lng: p.lng,
      type: "hub",
    }));
}

export async function fetchRoadRoute(waypoints: GeoCoordinate[]): Promise<RoadRouteResult> {
  const valid = waypoints.filter(
    (w) => Number.isFinite(w.lat) && Number.isFinite(w.lng) && Math.abs(w.lat) <= 90 && Math.abs(w.lng) <= 180
  );
  if (valid.length < 2) {
    return {
      geometry: valid,
      distanceMeters: 0,
      distanceKm: 0,
      durationSeconds: 0,
      durationText: "0 min",
      source: "fallback",
    };
  }

  const driver = (process.env.BACKEND_DRIVER || "mock").toLowerCase();
  const routeKey = `${driver}:${valid.map((w) => `${w.lat.toFixed(5)},${w.lng.toFixed(5)}`).join(";")}`;
  const cached = geoRouteCache.get(routeKey);
  if (cached) return cached;

  if (driver === "mock") {
    const fallback = buildFallbackRoute(valid);
    geoRouteCache.set(routeKey, fallback);
    return fallback;
  }

  const baseUrl = (process.env.OSRM_ROUTE_URL?.trim() || DEFAULT_OSRM_ROUTE_URL).replace(/\/+$/, "");
  const coordPath = valid.map((w) => `${w.lng.toFixed(6)},${w.lat.toFixed(6)}`).join(";");
  const url = `${baseUrl}/${coordPath}?overview=full&geometries=geojson&steps=false`;

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(5000),
      headers: {
        Accept: "application/json",
        "User-Agent": OSM_USER_AGENT,
      },
    });
    if (res.ok) {
      const json = (await res.json()) as {
        code?: string;
        routes?: Array<{
          distance?: number;
          duration?: number;
          geometry?: {
            type?: string;
            coordinates?: Array<[number, number]>;
          };
        }>;
      };
      const primary = json.routes?.[0];
      const rawCoords = primary?.geometry?.coordinates;
      if (json.code === "Ok" && primary && Array.isArray(rawCoords) && rawCoords.length >= 2) {
        const geometry = rawCoords
          .filter((pt) => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
          .map(([lng, lat]) => ({ lat, lng }));
        if (geometry.length >= 2) {
          const distanceMeters = Math.max(0, Math.round(Number(primary.distance ?? 0)));
          const durationSeconds = Math.max(60, Math.round(Number(primary.duration ?? 0)));
          const result: RoadRouteResult = {
            geometry,
            distanceMeters,
            distanceKm: Number((distanceMeters / 1000).toFixed(1)),
            durationSeconds,
            durationText: formatDuration(durationSeconds),
            source: "osrm",
          };
          geoRouteCache.set(routeKey, result);
          return result;
        }
      }
    }
  } catch {
    // Graceful fallback if OSRM times out or is unreachable
  }

  return buildFallbackRoute(valid);
}
