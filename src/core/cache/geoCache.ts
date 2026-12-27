import type {
  ReverseGeocodeRequestItem,
  ReverseGeocodeResultItem,
} from "@/core/contracts/domain";

const MAX_GEO_CACHE_SIZE = 5_000;
const GEO_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

interface GeoCacheEntry {
  label: string;
  expiresAt: number;
}

class BoundedGeoCache {
  private readonly cache = new Map<string, GeoCacheEntry>();

  get(key: string): string | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.label;
  }

  set(key: string, label: string): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= MAX_GEO_CACHE_SIZE) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, {
      label,
      expiresAt: Date.now() + GEO_TTL_MS,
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
  __lodbodGeoCache?: BoundedGeoCache;
};

export const geoCache =
  globalForGeo.__lodbodGeoCache ??
  (globalForGeo.__lodbodGeoCache = new BoundedGeoCache());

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

async function resolveCoordinateUpstream(lat: number, lng: number): Promise<string> {
  const driver = (process.env.BACKEND_DRIVER || "mock").toLowerCase();
  if (driver === "mock") {
    return approximateNepalLocation(lat, lng);
  }

  const osmUrl = process.env.OSM_REVERSE_GEOCODE_URL;
  if (!osmUrl) {
    return approximateNepalLocation(lat, lng);
  }

  try {
    const url = new URL(osmUrl);
    url.searchParams.set("lat", String(lat));
    url.searchParams.set("lon", String(lng));
    url.searchParams.set("format", "json");
    const res = await fetch(url.toString(), {
      signal: AbortSignal.timeout(3000),
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const json = (await res.json()) as { display_name?: string };
      if (json.display_name) {
        return json.display_name;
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
