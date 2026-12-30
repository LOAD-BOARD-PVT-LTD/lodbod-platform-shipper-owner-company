import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchRoadRoute,
  geoCache,
  geoRouteCache,
  geoSearchCache,
  makeGeoKey,
  reverseGeocodeBatch,
  searchOsmPlaces,
} from "@/core/cache/geoCache";
import {
  build3DTruckMarkerHtml,
  computeBearingDegrees,
  formatDurationText,
  interpolatePointAlongPath,
  sampleDirectionalArrows,
} from "@/features/shared/utils/map3dTruck";

describe("geoCache & reverseGeocodeBatch", () => {
  const originalDriver = process.env.BACKEND_DRIVER;
  const originalOsmUrl = process.env.OSM_REVERSE_GEOCODE_URL;
  const originalOsmSearchUrl = process.env.OSM_SEARCH_URL;
  const originalOsrmUrl = process.env.OSRM_ROUTE_URL;

  beforeEach(() => {
    geoCache.clear();
    geoSearchCache.clear();
    geoRouteCache.clear();
    process.env.BACKEND_DRIVER = "mock";
    delete process.env.OSM_REVERSE_GEOCODE_URL;
    delete process.env.OSM_SEARCH_URL;
    delete process.env.OSRM_ROUTE_URL;
  });

  afterEach(() => {
    geoCache.clear();
    geoSearchCache.clear();
    geoRouteCache.clear();
    process.env.BACKEND_DRIVER = originalDriver;
    if (originalOsmUrl) {
      process.env.OSM_REVERSE_GEOCODE_URL = originalOsmUrl;
    } else {
      delete process.env.OSM_REVERSE_GEOCODE_URL;
    }
    if (originalOsmSearchUrl) {
      process.env.OSM_SEARCH_URL = originalOsmSearchUrl;
    } else {
      delete process.env.OSM_SEARCH_URL;
    }
    if (originalOsrmUrl) {
      process.env.OSRM_ROUTE_URL = originalOsrmUrl;
    } else {
      delete process.env.OSRM_ROUTE_URL;
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("rounds coordinates to 5 decimal places in makeGeoKey", () => {
    expect(makeGeoKey(27.671041234, 85.30742289)).toBe("27.67104,85.30742");
    expect(makeGeoKey(27.6710449, 85.3074249)).toBe("27.67104,85.30742");
    expect(makeGeoKey(27.7, 85.3)).toBe("27.70000,85.30000");
  });

  it("deduplicates batch requests sharing the same 5-decimal key and uses cache hits", async () => {
    process.env.BACKEND_DRIVER = "rust";
    process.env.OSM_REVERSE_GEOCODE_URL = "https://osm.lodbod.test/reverse";

    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      return new Response(
        JSON.stringify({ display_name: `Resolved: ${new URL(url).searchParams.get("lat")}` }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const firstBatch = await reverseGeocodeBatch([
      { lat: 27.6710411, lng: 85.3074211 },
      { lat: 27.6710449, lng: 85.3074249 }, // Rounds to same 5-decimal key
      { lat: Number.NaN, lng: 85.3 }, // Filtered out
      { lat: 27.0104, lng: 84.8777 },
    ]);

    expect(firstBatch).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(geoCache.size()).toBe(2);

    // Second batch hits cache with zero upstream calls
    const secondBatch = await reverseGeocodeBatch([
      { lat: 27.6710419, lng: 85.3074221 },
      { lat: 27.0104, lng: 84.8777 },
    ]);
    expect(secondBatch).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("enforces maxSize (5,000) with LRU eviction", () => {
    geoCache.set("k-oldest", "Oldest Place");
    geoCache.set("k-hot", "Hot Place");

    // Access k-hot so k-oldest is the least recently used
    expect(geoCache.get("k-hot")).toBe("Hot Place");

    for (let i = 0; i < 5_002; i++) {
      geoCache.set(`k-${i}`, `Label ${i}`);
    }

    expect(geoCache.size()).toBe(5_000);
    expect(geoCache.get("k-oldest")).toBeNull();
    // k-hot was touched after k-oldest, then 5002 entries were added (> 5000 total capacity),
    // wait: k-hot + 5002 = 5003 > 5000, so let's verify k-4999 is retained while size stays 5,000
    expect(geoCache.get("k-4999")).toBe("Label 4999");

    // Explicit LRU preservation check at exact boundary:
    geoCache.clear();
    for (let i = 0; i < 5_000; i++) {
      geoCache.set(`b-${i}`, `Val ${i}`);
    }
    // Touch b-0 so b-1 becomes the oldest LRU
    expect(geoCache.get("b-0")).toBe("Val 0");
    geoCache.set("b-new", "Val New");

    expect(geoCache.size()).toBe(5_000);
    expect(geoCache.get("b-1")).toBeNull();
    expect(geoCache.get("b-0")).toBe("Val 0");
    expect(geoCache.get("b-new")).toBe("Val New");
  });

  it("defaults to Nominatim reverse geocode with User-Agent in non-mock mode", async () => {
    process.env.BACKEND_DRIVER = "rust";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          name: "Bhatbhateni Supermarket",
          address: {
            road: "Ring Road",
            suburb: "Kalanki",
            city: "Kathmandu",
            state: "Bagmati Province",
          },
          display_name: "Bhatbhateni Supermarket, Ring Road, Kalanki, Kathmandu, Nepal",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await reverseGeocodeBatch([{ lat: 27.6934, lng: 85.2815 }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain("https://nominatim.openstreetmap.org/reverse");
    expect(calledUrl).toContain("format=jsonv2");
    expect(calledUrl).toContain("zoom=18");
    const headers = calledInit.headers as Record<string, string>;
    expect(headers["User-Agent"]).toContain("LodbodPortal");
    expect(res[0].label).toContain("Kalanki");
  });

  it("searches places via mock hubs and Nominatim in non-mock mode with caching", async () => {
    const mockHits = await searchOsmPlaces("Kalanki", 5);
    expect(mockHits.length).toBeGreaterThan(0);
    expect(mockHits[0].label).toContain("Kalanki");

    process.env.BACKEND_DRIVER = "rust";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            place_id: 99,
            name: "Mugling Bazaar",
            lat: "27.8548",
            lon: "84.5608",
            type: "village",
            display_name: "Mugling Bazaar, Ichchhakamana, Chitwan, Bagmati Province, Nepal",
            address: {
              village: "Mugling Bazaar",
              county: "Chitwan",
              state: "Bagmati Province",
            },
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const first = await searchOsmPlaces("Mugling", 5);
    expect(first).toHaveLength(1);
    expect(first[0].lat).toBeCloseTo(27.8548, 4);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await searchOsmPlaces("Mugling", 5);
    expect(second).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fetches OSRM driving road route geometry and falls back gracefully on error", async () => {
    process.env.BACKEND_DRIVER = "rust";
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: "Ok",
          routes: [
            {
              distance: 132450,
              duration: 13800,
              geometry: {
                type: "LineString",
                coordinates: [
                  [84.8777, 27.0104],
                  [84.97, 27.18],
                  [85.0322, 27.4284],
                  [85.2818, 27.6939],
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const route = await fetchRoadRoute([
      { lat: 27.0104, lng: 84.8777 },
      { lat: 27.6939, lng: 85.2818 },
    ]);
    expect(route.source).toBe("osrm");
    expect(route.distanceKm).toBe(132.4);
    expect(route.durationText).toBe("3h 50m");
    expect(route.geometry).toHaveLength(4);
    expect(route.geometry[0]).toEqual({ lat: 27.0104, lng: 84.8777 });

    // Error fallback (different coords so cache doesn't mask it)
    fetchMock.mockRejectedValueOnce(new Error("OSRM down"));
    const fallback = await fetchRoadRoute([
      { lat: 27.02, lng: 84.88 },
      { lat: 28.2, lng: 83.98 },
    ]);
    expect(fallback.source).toBe("fallback");
    expect(fallback.geometry.length).toBeGreaterThan(2);
    expect(fallback.distanceKm).toBeGreaterThan(100);
  });

  it("computes bearing, directional arrows, interpolated truck point, and 3D SVG HTML", () => {
    const northBearing = computeBearingDegrees(
      { lat: 27.0, lng: 85.0 },
      { lat: 28.0, lng: 85.0 }
    );
    expect(northBearing).toBeCloseTo(0, 0);

    const eastBearing = computeBearingDegrees(
      { lat: 27.0, lng: 85.0 },
      { lat: 27.0, lng: 86.0 }
    );
    expect(eastBearing).toBeCloseTo(90, 0);

    const path = [
      { lat: 27.0104, lng: 84.8777 },
      { lat: 27.4284, lng: 85.0322 },
      { lat: 27.6939, lng: 85.2818 },
    ];
    const arrows = sampleDirectionalArrows(path, 4);
    expect(arrows.length).toBeGreaterThanOrEqual(2);
    expect(arrows.length).toBeLessThanOrEqual(4);

    const mid = interpolatePointAlongPath(path, 0.5);
    expect(mid.lat).toBeGreaterThan(27.01);
    expect(mid.lat).toBeLessThan(27.69);

    expect(formatDurationText(2700)).toBe("45 min");
    expect(formatDurationText(5400)).toBe("1h 30m");

    const svg = build3DTruckMarkerHtml({
      bearingDeg: 45,
      primaryColor: "#2563EB",
      status: "EN_ROUTE",
      label: "BA-2-KHA <123>",
    });
    expect(svg).toContain("<svg");
    expect(svg).toContain("rotate(45deg)");
    expect(svg).toContain("https://img.icons8.com/3d-fluency/94/truck.png");
    expect(svg).toContain("scaleX(1)");
    expect(svg).toContain("BA-2-KHA &lt;123&gt;");

    const westTruck = build3DTruckMarkerHtml({
      bearingDeg: 270,
      primaryColor: "#2563EB",
      status: "EN_ROUTE",
    });
    expect(westTruck).toContain("rotate(270deg)");
    expect(westTruck).toContain("scaleX(-1)");
  });
});
