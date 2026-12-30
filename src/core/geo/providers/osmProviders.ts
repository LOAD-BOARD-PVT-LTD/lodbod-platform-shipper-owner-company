import type {
  GeoCoordinate,
  ReverseGeocodeRequestItem,
  ReverseGeocodeResultItem,
} from "@/core/contracts/domain";
import type {
  DistanceMatrixResult,
  FuelEstimate,
  GeocodingProvider,
  GeoProviders,
  LogisticsPoiCategory,
  LogisticsPoiItem,
  OsmSearchPlace,
  PoiProvider,
  RoadIntelAdvisory,
  RoadIntelProvider,
  RoadIntelResult,
  RoadRouteResult,
  RoadWeatherPoint,
  RouteInstruction,
  RouteOption,
  RouteRequestOptions,
  RouteVehicleProfile,
  RoutingProvider,
  SearchAddressDetails,
  SearchPlaceOptions,
} from "@/core/geo/types";

const MAX_GEO_CACHE_SIZE = 5_000;
const GEO_TTL_MS = 1000 * 60 * 60 * 24;
const MAX_SEARCH_CACHE_SIZE = 1_000;
const SEARCH_TTL_MS = 1000 * 60 * 10;
const MAX_ROUTE_CACHE_SIZE = 2_000;
const ROUTE_TTL_MS = 1000 * 60 * 30;
const MAX_POI_CACHE_SIZE = 500;
const POI_TTL_MS = 1000 * 60 * 15;
const MAX_INTEL_CACHE_SIZE = 500;
const INTEL_TTL_MS = 1000 * 60 * 15;

const DEFAULT_OSM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";
const DEFAULT_OSM_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const DEFAULT_OSRM_ROUTE_URL = "https://router.project-osrm.org/route/v1/driving";
const DEFAULT_OSRM_TABLE_URL = "https://router.project-osrm.org/table/v1/driving";
const DEFAULT_OVERPASS_URL = "https://overpass-api.de/api/interpreter";
const DEFAULT_OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";
const OSM_USER_AGENT = "LodbodPortal/1.0 (+https://lodbod.com)";

export class BoundedLruCache<T> {
  private readonly cache = new Map<string, { value: T; expiresAt: number }>();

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
  __lodbodGeoPoiCache?: BoundedLruCache<LogisticsPoiItem[]>;
  __lodbodGeoIntelCache?: BoundedLruCache<RoadIntelResult>;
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

export const geoPoiCache =
  globalForGeo.__lodbodGeoPoiCache ??
  (globalForGeo.__lodbodGeoPoiCache = new BoundedLruCache<LogisticsPoiItem[]>(
    MAX_POI_CACHE_SIZE,
    POI_TTL_MS
  ));

export const geoIntelCache =
  globalForGeo.__lodbodGeoIntelCache ??
  (globalForGeo.__lodbodGeoIntelCache = new BoundedLruCache<RoadIntelResult>(
    MAX_INTEL_CACHE_SIZE,
    INTEL_TTL_MS
  ));

export function makeGeoKey(lat: number, lng: number): string {
  return `${lat.toFixed(5)},${lng.toFixed(5)}`;
}

function getBackendDriver(): string {
  const raw = (process.env.BACKEND_DRIVER || "").toLowerCase().trim();
  if (raw === "mock" && process.env.NODE_ENV !== "production") {
    return "mock";
  }
  if (raw === "legacy") {
    return "legacy";
  }
  return "rust";
}

function haversineMetersLocal(a: GeoCoordinate, b: GeoCoordinate): number {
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

function formatDuration(seconds: number): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

function estimateFuel(distanceKm: number, profile?: RouteVehicleProfile): FuelEstimate {
  const defaultKmPerLitre =
    profile?.weightTons && profile.weightTons >= 16
      ? 3.2
      : profile?.weightTons && profile.weightTons >= 8
      ? 4.4
      : 5.2;
  const kmPerLitre = Math.max(1.5, profile?.fuelKmPerLitre ?? defaultKmPerLitre);
  const dieselPriceNpr = Math.max(50, profile?.dieselPriceNpr ?? 162);
  const litres = Number((distanceKm / kmPerLitre).toFixed(1));
  const costNpr = Math.round(litres * dieselPriceNpr);
  return { litres, costNpr, kmPerLitre, dieselPriceNpr };
}

function buildTruckAdvisory(
  waypoints: GeoCoordinate[],
  profile?: RouteVehicleProfile
): { verifiedForHeavyTrucks: false; warnings: string[] } {
  const warnings: string[] = [
    "Standard OSM/OSRM driving routes do not guarantee heavy-truck bridge, axle-load, height, or landslide clearances.",
  ];
  const minLat = Math.min(...waypoints.map((w) => w.lat));
  const maxLat = Math.max(...waypoints.map((w) => w.lat));
  const minLng = Math.min(...waypoints.map((w) => w.lng));
  const maxLng = Math.max(...waypoints.map((w) => w.lng));

  // Prithvi / Mugling corridor (Chitwan - Dhading - Kathmandu)
  if (maxLat >= 27.65 && minLat <= 27.9 && maxLng >= 84.35 && minLng <= 85.3) {
    warnings.push(
      "Mugling–Narayanghat / Prithvi Highway corridor: check monsoon landslide alerts, single-lane roadwork, and sharp gradient restrictions."
    );
  }
  // Birgunj - Hetauda - Tribhuvan Highway hill section
  if (minLat <= 27.45 && maxLat >= 27.4 && minLng <= 85.15 && maxLng >= 84.9) {
    warnings.push(
      "Hetauda–Bhimphedi / Tribhuvan Highway hill segments restrict long trailers and heavy axle loads; confirm route clearance before dispatch."
    );
  }
  if (profile?.weightTons && profile.weightTons >= 18) {
    warnings.push(
      `Heavy cargo (${profile.weightTons}T): verify Department of Roads bridge weight limits and weighbridge compliance.`
    );
  }
  return { verifiedForHeavyTrucks: false, warnings };
}

const NEPAL_KNOWN_HUBS: Array<{ name: string; ne?: string; lat: number; lng: number }> = [
  { name: "Kalanki, Kathmandu, Bagmati", ne: "कलंकी, काठमाडौं, बागमती", lat: 27.6939, lng: 85.2818 },
  { name: "Bhanimandal, Lalitpur, Bagmati", ne: "भनिमण्डल, ललितपुर, बागमती", lat: 27.671041, lng: 85.307422 },
  { name: "Birgunj Dry Port, Parsa, Madhesh", ne: "वीरगंज सुक्खा बन्दरगाह, पर्सा, मधेस", lat: 27.0104, lng: 84.8777 },
  { name: "Narayanghat, Chitwan, Bagmati", ne: "नारायणगढ, चितवन, बागमती", lat: 27.7024, lng: 84.4272 },
  { name: "Pokhara Industrial Estate, Kaski, Gandaki", ne: "पोखरा औद्योगिक क्षेत्र, कास्की, गण्डकी", lat: 28.2096, lng: 83.9856 },
  { name: "Butwal Traffic Chowk, Rupandehi, Lumbini", ne: "बुटवल ट्राफिक चोक, रूपन्देही, लुम्बिनी", lat: 27.7006, lng: 83.4484 },
  { name: "Biratnagar Customs, Morang, Koshi", ne: "विराटनगर भन्सार, मोरङ, कोशी", lat: 26.4525, lng: 87.2718 },
  { name: "Nepalgunj, Banke, Lumbini", ne: "नेपालगंज, बाँके, लुम्बिनी", lat: 28.05, lng: 81.6167 },
  { name: "Hetauda Industrial Area, Makwanpur, Bagmati", ne: "हेटौंडा औद्योगिक क्षेत्र, मकवानपुर, बागमती", lat: 27.4284, lng: 85.0322 },
  { name: "Dharan, Sunsari, Koshi", ne: "धरान, सुनसरी, कोशी", lat: 26.8065, lng: 87.2846 },
];

const NEPAL_MOCK_SEARCH_PLACES: Array<{ name: string; ne?: string; lat: number; lng: number }> = [
  ...NEPAL_KNOWN_HUBS,
  { name: "Bhaktapur Durbar Square, Bhaktapur, Bagmati", ne: "भक्तपुर दरबार क्षेत्र, भक्तपुर", lat: 27.6722, lng: 85.4298 },
  { name: "Bhairahawa, Siddharthanagar, Rupandehi, Lumbini", ne: "भैरहवा, सिद्धार्थनगर, रूपन्देही", lat: 27.5065, lng: 83.4508 },
  { name: "Itahari Chowk, Sunsari, Koshi", ne: "इटहरी चोक, सुनसरी", lat: 26.6646, lng: 87.2718 },
  { name: "Janakpur, Dhanusha, Madhesh", ne: "जनकपुर, धनुषा, मधेस", lat: 26.7271, lng: 85.9255 },
  { name: "Dhangadhi, Kailali, Sudurpashchim", ne: "धनगढी, कैलाली, सुदूरपश्चिम", lat: 28.6852, lng: 80.5877 },
  { name: "Mugling, Chitwan, Bagmati", ne: "मुग्लिङ, चितवन, बागमती", lat: 27.8548, lng: 84.5608 },
  { name: "Pathlaiya, Bara, Madhesh", ne: "पथलैया, बारा, मधेस", lat: 27.1856, lng: 84.9693 },
  { name: "Simara, Bara, Madhesh", ne: "सिमरा, बारा, मधेस", lat: 27.1636, lng: 84.9803 },
  { name: "Banepa, Kavrepalanchok, Bagmati", ne: "बनेपा, काभ्रेपलाञ्चोक", lat: 27.6298, lng: 85.5214 },
  { name: "Dhulikhel, Kavrepalanchok, Bagmati", ne: "धुलिखेल, काभ्रेपलाञ्चोक", lat: 27.6221, lng: 85.5428 },
];

const CURATED_NEPAL_POIS: Array<Omit<LogisticsPoiItem, "distanceMeters" | "source">> = [
  { id: "poi-1", category: "fuel", name: "NOC Fuel Station — Kalanki", lat: 27.6945, lng: 85.2798, address: "Ring Road, Kalanki" },
  { id: "poi-2", category: "parking", name: "Kalanki Heavy Truck Parking", lat: 27.6912, lng: 85.2764, address: "Naikap, Kathmandu" },
  { id: "poi-3", category: "weighbridge", name: "Thankot Axle Weighbridge", lat: 27.6904, lng: 85.2063, address: "Tribhuvan Highway, Thankot" },
  { id: "poi-4", category: "workshop", name: "Prithvi Highway Truck Garage", lat: 27.7165, lng: 85.1582, address: "Dharke, Dhading" },
  { id: "poi-5", category: "warehouse", name: "Birgunj Dry Port ICD Warehouse", lat: 27.0112, lng: 84.8788, address: "Sirsiya, Birgunj" },
  { id: "poi-6", category: "fuel", name: "Pathlaiya Highway Diesel Pump", lat: 27.1852, lng: 84.9701, address: "Mahendra Highway, Pathlaiya" },
  { id: "poi-7", category: "weighbridge", name: "Hetauda Industrial Weighbridge", lat: 27.4295, lng: 85.0338, address: "HID, Hetauda" },
  { id: "poi-8", category: "rest_area", name: "Mugling Driver Rest Stop", lat: 27.8554, lng: 84.5612, address: "Mugling Bazaar, Chitwan" },
  { id: "poi-9", category: "restaurant", name: "Highway Dhaba & Tea Stop", lat: 27.8495, lng: 84.5732, address: "Kurintar, Chitwan" },
  { id: "poi-10", category: "lodging", name: "Narayanghat Driver Lodge", lat: 27.7031, lng: 84.4265, address: "Pulchowk, Narayanghat" },
  { id: "poi-11", category: "loading", name: "Satungal Logistics Loading Bay", lat: 27.6881, lng: 85.2529, address: "Satungal, Kathmandu" },
  { id: "poi-12", category: "parking", name: "Birgunj Customs Truck Yard", lat: 27.0079, lng: 84.8721, address: "Raxaul-Birgunj Border" },
  { id: "poi-13", category: "fuel", name: "Pokhara Industrial Fuel Depot", lat: 28.2089, lng: 83.9875, address: "Kundahar, Pokhara" },
  { id: "poi-14", category: "warehouse", name: "Bhairahawa ICD Freight Terminal", lat: 27.5082, lng: 83.4521, address: "Siddharthanagar, Rupandehi" },
  { id: "poi-15", category: "workshop", name: "Butwal Heavy Motors Service", lat: 27.6992, lng: 83.4495, address: "Chauraha, Butwal" },
];

const CURATED_ROAD_ADVISORIES: RoadIntelAdvisory[] = [
  {
    id: "adv-mugling-landslide",
    type: "landslide_flood",
    severity: "HIGH",
    corridor: "Mugling – Narayanghat",
    title: "Seasonal Landslide Watch Zone",
    description: "Steep rock-cut slopes between Kalikhola and Simaltal experience monsoon slips. Verify live Department of Roads status before heavy dispatch.",
    sourceLabel: "Nepal Highway Freight Advisory (curated)",
    verified: false,
    lat: 27.812,
    lng: 84.539,
  },
  {
    id: "adv-nagdhunga-construction",
    type: "construction",
    severity: "MEDIUM",
    corridor: "Nagdhunga – Naubise",
    title: "Tunnel Approach & Steep Gradient Traffic",
    description: "Heavy freight climbing queues occur frequently during peak hours; expect 30–60 min variance near Nagdhunga checkpoint.",
    sourceLabel: "Nepal Highway Freight Advisory (curated)",
    verified: false,
    lat: 27.716,
    lng: 85.197,
  },
  {
    id: "adv-kanti-weight",
    type: "bridge_weight",
    severity: "HIGH",
    corridor: "Tribhuvan / Kanti Highway",
    title: "Heavy Axle-Load & Narrow Bridge Check",
    description: "Several hill bridges and switchbacks restrict multi-axle trailers above 18T gross weight.",
    sourceLabel: "Nepal Highway Freight Advisory (curated)",
    verified: false,
    lat: 27.492,
    lng: 85.085,
    maxWeightTons: 18,
  },
  {
    id: "adv-east-west-flood",
    type: "seasonal",
    severity: "MEDIUM",
    corridor: "Pathlaiya – Birgunj – Narayanghat",
    title: "Monsoon River Crossing Watch",
    description: "Low-elevation Terai highway sections can see waterlogging after intense rainfall (>25 mm/hr).",
    sourceLabel: "Nepal Highway Freight Advisory (curated)",
    verified: false,
    lat: 27.185,
    lng: 84.969,
  },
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

function extractAddressDetails(
  name?: string,
  addr?: Record<string, string | undefined>
): SearchAddressDetails | undefined {
  if (!addr) return undefined;
  const details: SearchAddressDetails = {
    province: addr.state,
    district: addr.county || addr.district,
    municipality: addr.city || addr.town || addr.municipality || addr.village,
    ward: addr.city_district || addr.suburb,
    road: addr.road,
    landmark: name || addr.amenity || addr.building || addr.industrial,
  };
  const hasAny = Object.values(details).some(Boolean);
  return hasAny ? details : undefined;
}

function formatOsmAddress(json: {
  name?: string;
  display_name?: string;
  address?: Record<string, string | undefined>;
}): string | null {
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

export class NominatimGeocodingProvider implements GeocodingProvider {
  private async resolveCoordinateUpstream(lat: number, lng: number): Promise<string> {
    if (getBackendDriver() === "mock") {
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
        if (formatted) return formatted;
      }
    } catch {
      // Graceful fallback
    }
    return approximateNepalLocation(lat, lng);
  }

  async reverseBatch(coords: ReverseGeocodeRequestItem[]): Promise<ReverseGeocodeResultItem[]> {
    const deduped = new Map<string, ReverseGeocodeRequestItem>();
    for (const c of coords) {
      if (Number.isFinite(c.lat) && Number.isFinite(c.lng)) {
        const key = makeGeoKey(c.lat, c.lng);
        if (!deduped.has(key)) deduped.set(key, c);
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
          const label = await this.resolveCoordinateUpstream(miss.lat, miss.lng);
          geoCache.set(miss.key, label);
          return { key: miss.key, lat: miss.lat, lng: miss.lng, label };
        })
      );
      results.push(...resolvedMisses);
    }

    return results;
  }

  private async queryNominatim(
    baseUrl: string,
    query: string,
    limit: number,
    lang: "en" | "ne",
    countryCode?: string
  ): Promise<OsmSearchPlace[]> {
    const url = new URL(baseUrl);
    url.searchParams.set("q", query);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("limit", String(limit));
    if (countryCode) url.searchParams.set("countrycodes", countryCode);

    const res = await fetch(url.toString(), {
      signal: AbortSignal.timeout(4000),
      headers: {
        Accept: "application/json",
        "Accept-Language": lang === "ne" ? "ne,en;q=0.8" : "en",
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
        lang,
        addressDetails: extractAddressDetails(entry.name, entry.address),
      });
    }
    return out;
  }

  async search(query: string, options?: SearchPlaceOptions): Promise<OsmSearchPlace[]> {
    const cleaned = query.trim();
    const safeLimit = Math.min(10, Math.max(1, Math.floor(options?.limit ?? 6)));
    const lang: "en" | "ne" = options?.lang === "ne" ? "ne" : "en";
    if (cleaned.length < 2) return [];

    const driver = getBackendDriver();
    const cacheKey = `${driver}:${lang}:${cleaned.toLowerCase()}:${safeLimit}`;
    const cached = geoSearchCache.get(cacheKey);
    if (cached) return cached;

    const searchMock = (): OsmSearchPlace[] => {
      const lower = cleaned.toLowerCase();
      return NEPAL_MOCK_SEARCH_PLACES.filter(
        (p) => p.name.toLowerCase().includes(lower) || (p.ne && p.ne.includes(cleaned))
      )
        .slice(0, safeLimit)
        .map((p, idx) => ({
          placeId: `mock-${idx}-${p.lat.toFixed(4)}`,
          label: lang === "ne" && p.ne ? p.ne : p.name,
          displayName: `${lang === "ne" && p.ne ? p.ne : p.name}, Nepal`,
          lat: p.lat,
          lng: p.lng,
          type: "city",
          lang,
        }));
    };

    if (driver === "mock") {
      const matches = searchMock();
      geoSearchCache.set(cacheKey, matches);
      return matches;
    }

    const baseUrl = process.env.OSM_SEARCH_URL?.trim() || DEFAULT_OSM_SEARCH_URL;
    try {
      let hits = await this.queryNominatim(baseUrl, cleaned, safeLimit, lang, "np");
      if (hits.length === 0 && cleaned.length >= 3) {
        hits = await this.queryNominatim(baseUrl, cleaned, safeLimit, lang);
      }
      if (hits.length > 0) {
        geoSearchCache.set(cacheKey, hits);
        return hits;
      }
    } catch {
      return [];
    }

    return [];
  }
}

interface OsrmStep {
  distance?: number;
  duration?: number;
  name?: string;
  maneuver?: {
    type?: string;
    modifier?: string;
    location?: [number, number];
  };
}

interface OsrmRoute {
  distance?: number;
  duration?: number;
  geometry?: { coordinates?: Array<[number, number]> };
  legs?: Array<{ steps?: OsrmStep[] }>;
}

function parseOsrmInstructions(route: OsrmRoute): RouteInstruction[] {
  const instructions: RouteInstruction[] = [];
  let idx = 1;
  for (const leg of route.legs ?? []) {
    for (const step of leg.steps ?? []) {
      const mType = step.maneuver?.type ?? "continue";
      const modifier = step.maneuver?.modifier;
      const road = step.name?.trim();
      let verb = "Continue";
      if (mType === "depart") verb = "Depart";
      else if (mType === "arrive") verb = "Arrive at destination";
      else if (mType === "turn" || mType === "fork" || mType === "end of road") {
        verb = modifier ? `Turn ${modifier}` : "Turn";
      } else if (mType === "roundabout" || mType === "rotary") {
        verb = "Enter roundabout";
      }
      const distMeters = Math.round(Number(step.distance ?? 0));
      const text =
        mType === "arrive"
          ? verb
          : road
          ? `${verb} onto ${road}`
          : verb;
      const loc = step.maneuver?.location;
      instructions.push({
        index: idx++,
        text,
        distanceMeters: distMeters,
        durationSeconds: Math.round(Number(step.duration ?? 0)),
        maneuverType: mType,
        modifier,
        roadName: road || undefined,
        location:
          Array.isArray(loc) && loc.length >= 2 ? { lng: loc[0], lat: loc[1] } : undefined,
      });
    }
  }
  return instructions.slice(0, 40);
}

function buildFallbackRoute(
  waypoints: GeoCoordinate[],
  vehicleProfile?: RouteVehicleProfile
): RoadRouteResult {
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

  const distanceMeters = Math.round(straightMeters * 1.25);
  const distanceKm = Number((distanceMeters / 1000).toFixed(1));
  const durationSeconds = Math.max(60, Math.round((distanceKm / 38) * 3600));
  const fuelEstimate = estimateFuel(distanceKm, vehicleProfile);
  const instructions: RouteInstruction[] = [
    {
      index: 1,
      text: "Depart origin along primary highway corridor",
      distanceMeters: Math.round(distanceMeters * 0.5),
      durationSeconds: Math.round(durationSeconds * 0.5),
      maneuverType: "depart",
      location: waypoints[0],
    },
    {
      index: 2,
      text: "Arrive at destination",
      distanceMeters: 0,
      durationSeconds: 0,
      maneuverType: "arrive",
      location: last,
    },
  ];

  return {
    geometry,
    distanceMeters,
    distanceKm,
    durationSeconds,
    durationText: formatDuration(durationSeconds),
    source: "fallback",
    alternatives: [],
    instructions,
    fuelEstimate,
    truckAdvisory: buildTruckAdvisory(waypoints, vehicleProfile),
  };
}

export class OsrmRoutingProvider implements RoutingProvider {
  async route(
    waypoints: GeoCoordinate[],
    options?: RouteRequestOptions
  ): Promise<RoadRouteResult> {
    const valid = waypoints.filter(
      (w) =>
        Number.isFinite(w.lat) &&
        Number.isFinite(w.lng) &&
        Math.abs(w.lat) <= 90 &&
        Math.abs(w.lng) <= 180
    );
    if (valid.length < 2) {
      return {
        geometry: valid,
        distanceMeters: 0,
        distanceKm: 0,
        durationSeconds: 0,
        durationText: "0 min",
        source: "fallback",
        alternatives: [],
        instructions: [],
        fuelEstimate: estimateFuel(0, options?.vehicleProfile),
        truckAdvisory: buildTruckAdvisory(valid, options?.vehicleProfile),
      };
    }

    const wantAlt = Boolean(options?.alternatives);
    const wantSteps = Boolean(options?.steps);
    const driver = getBackendDriver();
    const wpKey = valid.map((w) => `${w.lat.toFixed(5)},${w.lng.toFixed(5)}`).join(";");
    const routeKey = `${driver}:${wpKey}:alt=${wantAlt}:steps=${wantSteps}:wt=${options?.vehicleProfile?.weightTons ?? 0}`;
    const cached = geoRouteCache.get(routeKey);
    if (cached) return cached;

    if (driver === "mock") {
      const fallback = buildFallbackRoute(valid, options?.vehicleProfile);
      geoRouteCache.set(routeKey, fallback);
      return fallback;
    }

    const baseUrl = (process.env.OSRM_ROUTE_URL?.trim() || DEFAULT_OSRM_ROUTE_URL).replace(/\/+$/, "");
    const coordPath = valid.map((w) => `${w.lng.toFixed(6)},${w.lat.toFixed(6)}`).join(";");
    const params = new URLSearchParams({
      overview: "full",
      geometries: "geojson",
      steps: wantSteps ? "true" : "false",
      alternatives: wantAlt ? "true" : "false",
    });
    const url = `${baseUrl}/${coordPath}?${params.toString()}`;

    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(5500),
        headers: {
          Accept: "application/json",
          "User-Agent": OSM_USER_AGENT,
        },
      });
      if (res.ok) {
        const json = (await res.json()) as { code?: string; routes?: OsrmRoute[] };
        const routes = Array.isArray(json.routes) ? json.routes : [];
        const primary = routes[0];
        const rawCoords = primary?.geometry?.coordinates;
        if (json.code === "Ok" && primary && Array.isArray(rawCoords) && rawCoords.length >= 2) {
          const toOption = (r: OsrmRoute, idx: number): RouteOption | null => {
            const coords = r.geometry?.coordinates;
            if (!Array.isArray(coords) || coords.length < 2) return null;
            const geometry = coords
              .filter(
                (pt) =>
                  Array.isArray(pt) &&
                  pt.length >= 2 &&
                  Number.isFinite(pt[0]) &&
                  Number.isFinite(pt[1])
              )
              .map(([lng, lat]) => ({ lat, lng }));
            if (geometry.length < 2) return null;
            const distanceMeters = Math.max(0, Math.round(Number(r.distance ?? 0)));
            const durationSeconds = Math.max(60, Math.round(Number(r.duration ?? 0)));
            const distanceKm = Number((distanceMeters / 1000).toFixed(1));
            return {
              id: `route-${idx}`,
              label: idx === 0 ? "Primary Road Route" : `Alternative Route ${idx}`,
              geometry,
              distanceMeters,
              distanceKm,
              durationSeconds,
              durationText: formatDuration(durationSeconds),
              fuelEstimate: estimateFuel(distanceKm, options?.vehicleProfile),
              instructions: wantSteps ? parseOsrmInstructions(r) : [],
            };
          };

          const primaryOpt = toOption(primary, 0);
          if (primaryOpt) {
            const alternatives: RouteOption[] = [];
            for (let i = 1; i < routes.length; i++) {
              const alt = toOption(routes[i], i);
              if (alt) alternatives.push(alt);
            }
            const result: RoadRouteResult = {
              geometry: primaryOpt.geometry,
              distanceMeters: primaryOpt.distanceMeters,
              distanceKm: primaryOpt.distanceKm,
              durationSeconds: primaryOpt.durationSeconds,
              durationText: primaryOpt.durationText,
              source: "osrm",
              alternatives,
              instructions: primaryOpt.instructions,
              fuelEstimate: primaryOpt.fuelEstimate,
              truckAdvisory: buildTruckAdvisory(valid, options?.vehicleProfile),
            };
            geoRouteCache.set(routeKey, result);
            return result;
          }
        }
      }
    } catch {
      // Fallback below
    }

    return buildFallbackRoute(valid, options?.vehicleProfile);
  }

  async matrix(
    origins: GeoCoordinate[],
    destinations: GeoCoordinate[]
  ): Promise<DistanceMatrixResult> {
    const buildFallbackMatrix = (): DistanceMatrixResult => {
      const distancesMeters: Array<Array<number | null>> = [];
      const durationsSeconds: Array<Array<number | null>> = [];
      for (const o of origins) {
        const dRow: Array<number | null> = [];
        const tRow: Array<number | null> = [];
        for (const d of destinations) {
          const dist = Math.round(haversineMetersLocal(o, d) * 1.25);
          dRow.push(dist);
          tRow.push(Math.max(60, Math.round((dist / 1000 / 38) * 3600)));
        }
        distancesMeters.push(dRow);
        durationsSeconds.push(tRow);
      }
      return {
        origins,
        destinations,
        distancesMeters,
        durationsSeconds,
        source: "fallback",
      };
    };

    if (origins.length === 0 || destinations.length === 0 || getBackendDriver() === "mock") {
      return buildFallbackMatrix();
    }

    const baseUrl = (process.env.OSRM_TABLE_URL?.trim() || DEFAULT_OSRM_TABLE_URL).replace(/\/+$/, "");
    const allPts = [...origins, ...destinations];
    const coordPath = allPts.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
    const srcIdx = origins.map((_, i) => i).join(";");
    const dstIdx = destinations.map((_, i) => origins.length + i).join(";");
    const url = `${baseUrl}/${coordPath}?sources=${srcIdx}&destinations=${dstIdx}&annotations=distance,duration`;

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
          distances?: Array<Array<number | null>>;
          durations?: Array<Array<number | null>>;
        };
        if (json.code === "Ok" && Array.isArray(json.distances) && Array.isArray(json.durations)) {
          return {
            origins,
            destinations,
            distancesMeters: json.distances,
            durationsSeconds: json.durations,
            source: "osrm",
          };
        }
      }
    } catch {
      // Fallback below
    }

    return buildFallbackMatrix();
  }
}

const POI_OVERPASS_FILTERS: Record<LogisticsPoiCategory, string[]> = {
  fuel: ['["amenity"="fuel"]'],
  parking: ['["amenity"="parking"]'],
  workshop: ['["shop"="car_repair"]', '["craft"="auto_mechanic"]'],
  weighbridge: ['["amenity"="weighbridge"]', '["man_made"="weighbridge"]'],
  rest_area: ['["highway"="rest_area"]', '["highway"="services"]'],
  restaurant: ['["amenity"="restaurant"]'],
  lodging: ['["tourism"="hotel"]', '["tourism"="motel"]', '["tourism"="guest_house"]'],
  warehouse: ['["building"="warehouse"]', '["landuse"="industrial"]'],
  loading: ['["amenity"="loading_dock"]', '["industrial"="logistics"]'],
};

function classifyOverpassElement(tags: Record<string, string | undefined>): LogisticsPoiCategory {
  if (tags.amenity === "fuel") return "fuel";
  if (tags.amenity === "parking") return "parking";
  if (tags.amenity === "weighbridge" || tags.man_made === "weighbridge") return "weighbridge";
  if (tags.shop === "car_repair" || tags.craft === "auto_mechanic") return "workshop";
  if (tags.highway === "rest_area" || tags.highway === "services") return "rest_area";
  if (tags.amenity === "restaurant") return "restaurant";
  if (tags.tourism === "hotel" || tags.tourism === "motel" || tags.tourism === "guest_house") {
    return "lodging";
  }
  if (tags.amenity === "loading_dock" || tags.industrial === "logistics") return "loading";
  return "warehouse";
}

export class OverpassPoiProvider implements PoiProvider {
  async searchNearby(params: {
    lat: number;
    lng: number;
    radiusMeters: number;
    categories?: LogisticsPoiCategory[];
    limit?: number;
  }): Promise<LogisticsPoiItem[]> {
    const safeRadius = Math.min(25_000, Math.max(500, Math.round(params.radiusMeters || 5_000)));
    const safeLimit = Math.min(50, Math.max(1, params.limit ?? 25));
    const cats: LogisticsPoiCategory[] =
      params.categories && params.categories.length > 0
        ? params.categories
        : ["fuel", "parking", "workshop", "weighbridge", "warehouse"];
    const catKey = [...cats].sort().join(",");
    const driver = getBackendDriver();
    const cacheKey = `${driver}:${params.lat.toFixed(3)},${params.lng.toFixed(3)}:${safeRadius}:${catKey}`;
    const cached = geoPoiCache.get(cacheKey);
    if (cached) return cached;

    const getCuratedFallback = (): LogisticsPoiItem[] =>
      CURATED_NEPAL_POIS.filter((p) => cats.includes(p.category))
        .map((p) => ({
          ...p,
          distanceMeters: Math.round(
            haversineMetersLocal({ lat: params.lat, lng: params.lng }, { lat: p.lat, lng: p.lng })
          ),
          source: "curated" as const,
        }))
        .sort((a, b) => a.distanceMeters - b.distanceMeters)
        .slice(0, safeLimit);

    if (driver === "mock") {
      const mockItems = getCuratedFallback();
      geoPoiCache.set(cacheKey, mockItems);
      return mockItems;
    }

    const clauses: string[] = [];
    for (const cat of cats) {
      for (const expr of POI_OVERPASS_FILTERS[cat] ?? []) {
        clauses.push(`node${expr}(around:${safeRadius},${params.lat},${params.lng});`);
      }
    }
    const overpassQuery = `[out:json][timeout:6];(${clauses.join("")});out center ${safeLimit};`;
    const overpassUrl = process.env.OVERPASS_API_URL?.trim() || DEFAULT_OVERPASS_URL;

    try {
      const res = await fetch(overpassUrl, {
        method: "POST",
        signal: AbortSignal.timeout(6000),
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": OSM_USER_AGENT,
        },
        body: `data=${encodeURIComponent(overpassQuery)}`,
      });
      if (res.ok) {
        const json = (await res.json()) as {
          elements?: Array<{
            id: number;
            lat?: number;
            lon?: number;
            center?: { lat: number; lon: number };
            tags?: Record<string, string | undefined>;
          }>;
        };
        const items: LogisticsPoiItem[] = [];
        for (const el of json.elements ?? []) {
          const lat = el.lat ?? el.center?.lat;
          const lng = el.lon ?? el.center?.lon;
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          const tags = el.tags ?? {};
          const category = classifyOverpassElement(tags);
          const dist = Math.round(
            haversineMetersLocal({ lat: params.lat, lng: params.lng }, { lat: lat!, lng: lng! })
          );
          items.push({
            id: `osm-${el.id}`,
            category,
            name: tags.name || tags["name:en"] || `${category.replace("_", " ")} #${el.id}`,
            lat: lat!,
            lng: lng!,
            distanceMeters: dist,
            address: [tags["addr:street"], tags["addr:city"]].filter(Boolean).join(", ") || undefined,
            phone: tags.phone || tags["contact:phone"],
            openingHours: tags.opening_hours,
            source: "overpass",
          });
        }
        if (items.length > 0) {
          const sorted = items.sort((a, b) => a.distanceMeters - b.distanceMeters).slice(0, safeLimit);
          geoPoiCache.set(cacheKey, sorted);
          return sorted;
        }
      }
    } catch {
      return [];
    }

    return [];
  }
}

function wmoCodeToCondition(code?: number): string {
  if (code === undefined || code === null) return "Unknown";
  if (code === 0) return "Clear";
  if (code <= 3) return "Partly Cloudy";
  if (code <= 48) return "Fog / Low Visibility";
  if (code <= 67) return "Rain (Wet Highway)";
  if (code <= 77) return "Snow / Slippery";
  if (code <= 82) return "Heavy Rain Showers";
  if (code >= 95) return "Thunderstorm Risk";
  return "Cloudy";
}

export class OpenMeteoRoadIntelProvider implements RoadIntelProvider {
  async inspectRoute(
    waypoints: GeoCoordinate[],
    vehicleWeightTons?: number
  ): Promise<RoadIntelResult> {
    const valid = waypoints.filter((w) => Number.isFinite(w.lat) && Number.isFinite(w.lng));
    const samplePts = valid.length > 0 ? valid.slice(0, 4) : [{ lat: 27.6939, lng: 85.2818 }];
    const driver = getBackendDriver();
    const cacheKey = `${driver}:${samplePts.map((p) => `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`).join(";")}:${vehicleWeightTons ?? 0}`;
    const cached = geoIntelCache.get(cacheKey);
    if (cached) return cached;

    const matchingAdvisories = CURATED_ROAD_ADVISORIES.filter((adv) => {
      if (adv.maxWeightTons && vehicleWeightTons && vehicleWeightTons > adv.maxWeightTons) {
        return true;
      }
      return samplePts.some(
        (p) =>
          haversineMetersLocal(p, { lat: adv.lat, lng: adv.lng }) <= 90_000
      );
    });
    const advisories = matchingAdvisories.length > 0 ? matchingAdvisories : CURATED_ROAD_ADVISORIES.slice(0, 2);

    const buildFallbackWeather = (): RoadWeatherPoint[] =>
      samplePts.map((p, idx) => ({
        lat: p.lat,
        lng: p.lng,
        label: idx === 0 ? "Origin Area" : idx === samplePts.length - 1 ? "Destination Area" : `Waypoint ${idx + 1}`,
        temperatureC: null,
        precipitationMm: null,
        windKmh: null,
        condition: "Weather unavailable (fallback)",
        source: "fallback",
      }));

    if (driver === "mock") {
      const result: RoadIntelResult = {
        weather: samplePts.map((p, idx) => ({
          lat: p.lat,
          lng: p.lng,
          label: idx === 0 ? "Origin Area" : idx === samplePts.length - 1 ? "Destination Area" : `Waypoint ${idx + 1}`,
          temperatureC: 24,
          precipitationMm: 0.4,
          windKmh: 9,
          condition: "Partly Cloudy",
          source: "fallback",
        })),
        advisories,
        source: "fallback",
        disclaimer:
          "Road advisories combine weather signals with curated Nepal highway notes; always confirm official Department of Roads closures for heavy freight.",
      };
      geoIntelCache.set(cacheKey, result);
      return result;
    }

    const meteoBase = process.env.OPEN_METEO_URL?.trim() || DEFAULT_OPEN_METEO_URL;
    try {
      const weather = await Promise.all(
        samplePts.map(async (p, idx): Promise<RoadWeatherPoint> => {
          const url = new URL(meteoBase);
          url.searchParams.set("latitude", p.lat.toFixed(4));
          url.searchParams.set("longitude", p.lng.toFixed(4));
          url.searchParams.set(
            "current",
            "temperature_2m,precipitation,wind_speed_10m,weather_code"
          );
          const res = await fetch(url.toString(), { signal: AbortSignal.timeout(4000) });
          if (!res.ok) throw new Error("weather non-ok");
          const json = (await res.json()) as {
            current?: {
              temperature_2m?: number;
              precipitation?: number;
              wind_speed_10m?: number;
              weather_code?: number;
            };
          };
          const c = json.current;
          return {
            lat: p.lat,
            lng: p.lng,
            label:
              idx === 0
                ? "Origin Weather"
                : idx === samplePts.length - 1
                ? "Destination Weather"
                : `Corridor Pt ${idx + 1}`,
            temperatureC: c?.temperature_2m ?? null,
            precipitationMm: c?.precipitation ?? null,
            windKmh: c?.wind_speed_10m ?? null,
            condition: wmoCodeToCondition(c?.weather_code),
            source: "open-meteo",
          };
        })
      );

      const rainAlerts: RoadIntelAdvisory[] = weather
        .filter((w) => (w.precipitationMm ?? 0) >= 5)
        .map((w, i) => ({
          id: `live-rain-${i}`,
          type: "landslide_flood",
          severity: (w.precipitationMm ?? 0) >= 15 ? "HIGH" : "MEDIUM",
          corridor: w.label,
          title: `Active Rainfall Alert (${w.precipitationMm} mm)`,
          description: "Elevated wet-road braking distance and hill-corridor slip risk detected from live weather telemetry.",
          sourceLabel: "Open-Meteo Live Weather",
          verified: true,
          lat: w.lat,
          lng: w.lng,
        }));

      const result: RoadIntelResult = {
        weather,
        advisories: rainAlerts,
        source: "live",
        disclaimer:
          "Weather and active precipitation alerts are fetched live from Open-Meteo. Verify official bridge, axle-load, and closure notices with Department of Roads before heavy dispatch.",
      };
      geoIntelCache.set(cacheKey, result);
      return result;
    } catch {
      return {
        weather: buildFallbackWeather(),
        advisories: [],
        source: "fallback",
        disclaimer:
          "Live weather telemetry was unreachable. Verify official Department of Roads advisories before dispatch.",
      };
    }
  }
}

let cachedProviders: GeoProviders | null = null;

export function getGeoProviders(): GeoProviders {
  if (!cachedProviders) {
    cachedProviders = {
      geocoding: new NominatimGeocodingProvider(),
      routing: new OsrmRoutingProvider(),
      pois: new OverpassPoiProvider(),
      roadIntel: new OpenMeteoRoadIntelProvider(),
    };
  }
  return cachedProviders;
}
