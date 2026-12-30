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
  clearClientGeoRouteCache,
  fetchCachedRoadRoute,
} from "@/features/shared/utils/clientGeoRoute";
import {
  ONLINE_3D_ASSETS,
  TRUCK_3D_MODEL_FALLBACK,
  TRUCK_3D_MODEL_SRC,
  build3DTruckMarkerHtml,
  computeBearingDegrees,
  computeZoomScaledTruckSize,
  formatClockDuration,
  formatDurationText,
  interpolatePointAlongPath,
  interpolateRouteTelemetry,
  lerpAngleDegrees,
  sampleDirectionalArrows,
  shortestAngleDelta,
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
    expect(ONLINE_3D_ASSETS.truck).toBe(TRUCK_3D_MODEL_SRC);
    expect(TRUCK_3D_MODEL_FALLBACK).toBe("/images/truck-3d-model.png");
    expect(TRUCK_3D_MODEL_SRC).toBe("/images/truck-3d-model.png");
    expect(svg).toContain("<svg");
    expect(svg).toContain("rotate(45)");
    expect(svg).toContain(TRUCK_3D_MODEL_FALLBACK);
    expect(svg).toContain("/images/truck-3d-model.png");
    expect(svg).toContain("scaleX(1)");
    expect(svg).toContain("BA-2-KHA &lt;123&gt;");

    const westTruck = build3DTruckMarkerHtml({
      bearingDeg: 270,
      primaryColor: "#2563EB",
      status: "EN_ROUTE",
    });
    expect(westTruck).toContain("rotate(270)");
    expect(westTruck).toContain("scaleX(-1)");

    const leftTurnTruck = build3DTruckMarkerHtml({
      bearingDeg: 90,
      turnState: "left",
      size: 28,
    });
    expect(leftTurnTruck).toContain('data-turn="left"');
    expect(leftTurnTruck).toContain('data-zoom-size="28"');
    expect(leftTurnTruck).toContain('data-role="blinker-left" class="lodbod-turn-blink"');

    const reversingTruck = build3DTruckMarkerHtml({
      bearingDeg: 90,
      reversing: true,
      size: 64,
    });
    expect(reversingTruck).toContain('data-reversing="true"');
    expect(reversingTruck).toContain('data-role="reverse-lights" style="opacity:1;"');
    expect(reversingTruck).toContain('data-role="rev-badge"');
    expect(reversingTruck).toContain(">REV</div>");
  });

  it("scales truck size with zoom, wraps shortest angles, formats clock durations, and computes turn/reverse telemetry", () => {
    // Compact at low/regional zooms, auto-scales smoothly larger at street zooms
    expect(computeZoomScaledTruckSize(7)).toBe(22);
    expect(computeZoomScaledTruckSize(8)).toBeLessThanOrEqual(30);
    expect(computeZoomScaledTruckSize(10)).toBeLessThanOrEqual(30);
    expect(computeZoomScaledTruckSize(18)).toBeGreaterThanOrEqual(75);
    expect(computeZoomScaledTruckSize(22)).toBeGreaterThan(computeZoomScaledTruckSize(18));
    expect(computeZoomScaledTruckSize(12)).toBeGreaterThan(computeZoomScaledTruckSize(10));
    expect(computeZoomScaledTruckSize(16)).toBeGreaterThan(computeZoomScaledTruckSize(12));

    // Shortest angle wrap-around across 355 <-> 5
    expect(shortestAngleDelta(355, 5)).toBeCloseTo(10, 5);
    expect(shortestAngleDelta(5, 355)).toBeCloseTo(-10, 5);
    expect(lerpAngleDegrees(355, 5, 0.5)).toBeCloseTo(0, 5);
    expect(lerpAngleDegrees(5, 355, 0.5)).toBeCloseTo(0, 5);

    // Clock duration formatting
    expect(formatClockDuration(0)).toBe("00:00");
    expect(formatClockDuration(125)).toBe("02:05");
    expect(formatClockDuration(3725)).toBe("01:02:05");

    // 90-degree right turn (North -> East) and left turn (North -> West)
    const rightTurnPath = [
      { lat: 27.0, lng: 85.0 },
      { lat: 27.002, lng: 85.0 },
      { lat: 27.002, lng: 85.002 },
    ];
    const leftTurnPath = [
      { lat: 27.0, lng: 85.0 },
      { lat: 27.002, lng: 85.0 },
      { lat: 27.002, lng: 84.998 },
    ];

    const straightSample = interpolateRouteTelemetry(rightTurnPath, 0.1, {
      totalDistanceKm: 100,
      totalDurationSeconds: 7200,
    });
    expect(straightSample.turnState).toBe("straight");
    expect(straightSample.maneuver).toBe("cruising");
    expect(straightSample.elapsedSeconds).toBe(720);
    expect(straightSample.remainingSeconds).toBe(6480);
    expect(straightSample.coveredKm).toBe(10);

    const rightCornerSample = interpolateRouteTelemetry(rightTurnPath, 0.5, {
      totalDistanceKm: 100,
      totalDurationSeconds: 7200,
    });
    expect(rightCornerSample.turnState).toBe("right");
    expect(rightCornerSample.maneuver).toBe("turning_right");
    expect(rightCornerSample.speedKmh).toBeLessThan(straightSample.speedKmh);

    const leftCornerSample = interpolateRouteTelemetry(leftTurnPath, 0.5, {
      totalDistanceKm: 100,
      totalDurationSeconds: 7200,
    });
    expect(leftCornerSample.turnState).toBe("left");
    expect(leftCornerSample.maneuver).toBe("turning_left");

    const reverseSample = interpolateRouteTelemetry(rightTurnPath, 0.5, {
      totalDistanceKm: 100,
      totalDurationSeconds: 7200,
      reversing: true,
    });
    expect(reverseSample.maneuver).toBe("reversing");
    expect(reverseSample.reversing).toBe(true);
    expect(reverseSample.speedKmh).toBeLessThanOrEqual(12);
    expect(reverseSample.coveredKm).toBe(50);
  });

  it("caches sequential calls and deduplicates concurrent in-flight POST /api/bff/geo/route requests", async () => {
    clearClientGeoRouteCache();
    let resolvePending!: (value: Response) => void;
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolvePending = resolve;
        })
    );
    vi.stubGlobal("fetch", fetchMock);

    const wpA = [
      { lat: 27.0104, lng: 84.8777 },
      { lat: 27.6939, lng: 85.2818 },
    ];
    const wpB = [
      { lat: 27.0104, lng: 84.8777 },
      { lat: 28.2096, lng: 83.9856 },
    ];

    const routePayload = {
      success: true,
      data: {
        source: "osrm",
        distanceKm: 135.2,
        distanceMeters: 135200,
        durationSeconds: 7800,
        durationText: "2h 10m",
        geometry: wpA,
        alternatives: [],
        instructions: [],
        fuelEstimate: { litres: 26, costNpr: 4212, co2Kg: 70 },
        truckAdvisory: { verifiedForHeavyTrucks: false, warnings: [] },
      },
    };

    // Two concurrent identical calls -> only 1 fetch POST
    const p1 = fetchCachedRoadRoute({
      waypoints: wpA,
      alternatives: true,
      steps: true,
      vehicleProfile: { weightTons: 10 },
    });
    const p2 = fetchCachedRoadRoute({
      waypoints: wpA,
      alternatives: true,
      steps: true,
      vehicleProfile: { weightTons: 10 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolvePending(
      new Response(JSON.stringify(routePayload), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1?.distanceKm).toBe(135.2);
    expect(r2?.distanceKm).toBe(135.2);

    // Subsequent sequential call hits cache -> still 1 fetch POST
    const r3 = await fetchCachedRoadRoute({
      waypoints: wpA,
      alternatives: true,
      steps: true,
      vehicleProfile: { weightTons: 10 },
    });
    expect(r3?.distanceKm).toBe(135.2);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Different destination triggers a fresh POST
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: { ...routePayload.data, distanceKm: 205.5, geometry: wpB },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const r4 = await fetchCachedRoadRoute({
      waypoints: wpB,
      alternatives: true,
      steps: true,
      vehicleProfile: { weightTons: 10 },
    });
    expect(r4?.distanceKm).toBe(205.5);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    clearClientGeoRouteCache();
  });
});
