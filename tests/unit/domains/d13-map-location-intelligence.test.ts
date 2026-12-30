import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

let mockAuthCtx: {
  accessToken: string;
  session: { sid: string; profile: unknown };
} | null = null;

vi.mock("@/core/auth/bffSessionHelper", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/core/auth/bffSessionHelper")>();
  return {
    ...actual,
    getAuthenticatedBffContext: async () => mockAuthCtx,
  };
});

import { GET as getSearchRoute } from "@/app/api/bff/geo/search/route";
import { POST as postRouteRoute } from "@/app/api/bff/geo/route/route";
import { POST as postMatrixRoute } from "@/app/api/bff/geo/matrix/route";
import { POST as postPoisRoute } from "@/app/api/bff/geo/nearby-pois/route";
import { POST as postRoadIntelRoute } from "@/app/api/bff/geo/road-intel/route";
import { computeLocationAnalytics } from "@/core/geo/analyticsEngine";
import {
  assessVehicleTelemetry,
  classifyTrackingHealth,
  detectGpsSpoofingSignals,
  detectProlongedStop,
  evaluateGeofenceProximity,
  evaluateRouteDeviation,
  recalculateLiveEta,
} from "@/core/geo/geofenceEngine";
import {
  distancePointToPolylineMeters,
  filterLoadsByBounds,
  filterLoadsByRadius,
  filterTrucksByEligibility,
  findBackhaulAndCorridorMatches,
} from "@/core/geo/matchingEngine";
import {
  geoCache,
  geoIntelCache,
  geoPoiCache,
  geoRouteCache,
  geoSearchCache,
  getGeoProviders,
} from "@/core/geo/providers/osmProviders";
import type { MarketplaceLoad, MarketplaceTruck } from "@/core/geo/types";
import {
  buildPoiMarkerHtml,
  buildUserGpsMarkerHtml,
} from "@/features/shared/utils/map3dTruck";

const SAMPLE_LOADS: MarketplaceLoad[] = [
  {
    id: 1,
    code: "LD-BRG-KTM",
    pickup: { lat: 27.0104, lng: 84.8777 },
    pickupLabel: "Birgunj Dry Port",
    delivery: { lat: 27.6939, lng: 85.2818 },
    deliveryLabel: "Kalanki, Kathmandu",
    weightTons: 18,
    vehicleTypeName: "10-Wheeler",
    cargoType: "Cement",
    offerPriceNpr: 68000,
    status: "CREATED",
  },
  {
    id: 2,
    code: "LD-KTM-BRG",
    pickup: { lat: 27.6881, lng: 85.2529 },
    pickupLabel: "Satungal, Kathmandu",
    delivery: { lat: 27.0112, lng: 84.8788 },
    deliveryLabel: "Birgunj ICD",
    weightTons: 14,
    vehicleTypeName: "10-Wheeler",
    cargoType: "FMCG",
    offerPriceNpr: 45000,
    status: "BIDDING_IN_PROGRESS",
  },
  {
    id: 3,
    code: "LD-BRT-DHR",
    pickup: { lat: 26.4525, lng: 87.2718 },
    pickupLabel: "Biratnagar",
    delivery: { lat: 26.8065, lng: 87.2846 },
    deliveryLabel: "Dharan",
    weightTons: 25,
    vehicleTypeName: "Trailer",
    cargoType: "Steel",
    offerPriceNpr: 52000,
    status: "EXPIRED",
  },
];

const SAMPLE_TRUCKS: MarketplaceTruck[] = [
  {
    vehicleId: 101,
    vehicleNumber: "BA-2-KHA-1111",
    lat: 27.69,
    lng: 85.28,
    capacityTons: 20,
    vehicleTypeName: "10-Wheeler",
    status: "AVAILABLE",
  },
  {
    vehicleId: 102,
    vehicleNumber: "NA-6-KHA-2222",
    lat: 27.01,
    lng: 84.88,
    capacityTons: 12,
    vehicleTypeName: "6-Wheeler",
    status: "EN_ROUTE",
  },
];

describe("D13 — Map & Location Intelligence System", () => {
  let savedDriver: string | undefined;

  beforeEach(() => {
    savedDriver = process.env.BACKEND_DRIVER;
    process.env.BACKEND_DRIVER = "mock";
    mockAuthCtx = null;
    geoCache.clear();
    geoSearchCache.clear();
    geoRouteCache.clear();
    geoPoiCache.clear();
    geoIntelCache.clear();
  });

  afterEach(() => {
    if (savedDriver === undefined) delete process.env.BACKEND_DRIVER;
    else process.env.BACKEND_DRIVER = savedDriver;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("supports EN/NE search, alternatives, turn-by-turn steps, matrix, POIs, and road intel via providers", async () => {
    const providers = getGeoProviders();

    // Mock EN & NE search
    const enHits = await providers.geocoding.search("Kalanki", { lang: "en" });
    expect(enHits[0].label).toContain("Kalanki");
    const neHits = await providers.geocoding.search("कलंकी", { lang: "ne" });
    expect(neHits[0].label).toContain("कलंकी");

    // Mock multi-stop route with fuel & truck advisory
    const mockRoute = await providers.routing.route(
      [
        { lat: 27.0104, lng: 84.8777 },
        { lat: 27.4284, lng: 85.0322 },
        { lat: 27.6939, lng: 85.2818 },
      ],
      { alternatives: true, steps: true, vehicleProfile: { weightTons: 18 } }
    );
    expect(mockRoute.geometry.length).toBeGreaterThan(10);
    expect(mockRoute.fuelEstimate.litres).toBeGreaterThan(0);
    expect(mockRoute.truckAdvisory.verifiedForHeavyTrucks).toBe(false);
    expect(mockRoute.truckAdvisory.warnings.length).toBeGreaterThan(1);
    expect(mockRoute.instructions.length).toBeGreaterThan(0);

    // Mock Distance Matrix
    const matrix = await providers.routing.matrix(
      [{ lat: 27.0104, lng: 84.8777 }],
      [
        { lat: 27.4284, lng: 85.0322 },
        { lat: 27.6939, lng: 85.2818 },
      ]
    );
    expect(matrix.distancesMeters).toHaveLength(1);
    expect(matrix.distancesMeters[0]).toHaveLength(2);
    expect(Number(matrix.distancesMeters[0][1])).toBeGreaterThan(
      Number(matrix.distancesMeters[0][0])
    );

    // Mock Overpass POIs & Road Intel
    const pois = await providers.pois.searchNearby({
      lat: 27.6939,
      lng: 85.2818,
      radiusMeters: 15_000,
      categories: ["fuel", "parking", "weighbridge"],
    });
    expect(pois.length).toBeGreaterThan(0);
    expect(pois[0].source).toBe("curated");

    const intel = await providers.roadIntel.inspectRoute(
      [{ lat: 27.812, lng: 84.539 }],
      22
    );
    expect(intel.weather.length).toBe(1);
    expect(intel.advisories.length).toBeGreaterThan(0);
  });

  it("never returns curated fake POIs when Overpass fails in rust mode", async () => {
    process.env.BACKEND_DRIVER = "rust";
    const providers = getGeoProviders();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Service Unavailable", { status: 503 }))
    );

    const pois = await providers.pois.searchNearby({
      lat: 27.6939,
      lng: 85.2818,
      radiusMeters: 15_000,
      categories: ["fuel", "parking"],
    });
    expect(pois).toEqual([]);
  });

  it("handles live OSRM alternatives/steps, Overpass POIs, and Open-Meteo rainfall alerts in rust mode", async () => {
    process.env.BACKEND_DRIVER = "rust";
    const providers = getGeoProviders();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes("router.project-osrm.org/route")) {
          return new Response(
            JSON.stringify({
              code: "Ok",
              routes: [
                {
                  distance: 135000,
                  duration: 7800,
                  geometry: {
                    coordinates: [
                      [84.8777, 27.0104],
                      [85.2818, 27.6939],
                    ],
                  },
                  legs: [
                    {
                      steps: [
                        {
                          distance: 5000,
                          duration: 400,
                          name: "NH41",
                          maneuver: { type: "depart", location: [84.8777, 27.0104] },
                        },
                      ],
                    },
                  ],
                },
                {
                  distance: 162000,
                  duration: 9600,
                  geometry: {
                    coordinates: [
                      [84.8777, 27.0104],
                      [84.4272, 27.7024],
                      [85.2818, 27.6939],
                    ],
                  },
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        if (url.includes("overpass-api.de")) {
          return new Response(
            JSON.stringify({
              elements: [
                {
                  id: 501,
                  lat: 27.694,
                  lon: 85.28,
                  tags: { amenity: "fuel", name: "Kalanki Pump" },
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        if (url.includes("open-meteo.com")) {
          return new Response(
            JSON.stringify({
              current: {
                temperature_2m: 19.5,
                precipitation: 18,
                wind_speed_10m: 16,
                weather_code: 82,
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        return new Response("Not found", { status: 404 });
      })
    );

    const route = await providers.routing.route(
      [
        { lat: 27.0104, lng: 84.8777 },
        { lat: 27.6939, lng: 85.2818 },
      ],
      { alternatives: true, steps: true }
    );
    expect(route.source).toBe("osrm");
    expect(route.alternatives).toHaveLength(1);
    expect(route.instructions[0].text).toContain("NH41");

    const pois = await providers.pois.searchNearby({
      lat: 27.6939,
      lng: 85.2818,
      radiusMeters: 3000,
      categories: ["fuel"],
    });
    expect(pois[0].source).toBe("overpass");
    expect(pois[0].name).toBe("Kalanki Pump");

    const intel = await providers.roadIntel.inspectRoute([{ lat: 27.6939, lng: 85.2818 }]);
    expect(intel.source).toBe("live");
    expect(intel.advisories.some((a) => a.title.includes("Active Rainfall Alert"))).toBe(true);
  });

  it("scores radius, bounds, truck eligibility, and backhaul corridor matching cleanly", () => {
    const ktmRadius = filterLoadsByRadius(SAMPLE_LOADS, { lat: 27.69, lng: 85.28 }, 30);
    expect(ktmRadius.map((l) => l.code)).toEqual(["LD-KTM-BRG"]);

    const easternBounds = filterLoadsByBounds(SAMPLE_LOADS, {
      north: 27.0,
      south: 26.2,
      east: 87.5,
      west: 86.8,
    });
    expect(easternBounds.map((l) => l.code)).toEqual(["LD-BRT-DHR"]);

    const availTrucks = filterTrucksByEligibility(SAMPLE_TRUCKS, {
      minCapacityTons: 15,
      onlyAvailable: true,
    });
    expect(availTrucks).toHaveLength(1);
    expect(availTrucks[0].vehicleId).toBe(101);

    const perp = distancePointToPolylineMeters(
      { lat: 27.4, lng: 85.0 },
      [
        { lat: 27.4, lng: 84.9 },
        { lat: 27.4, lng: 85.1 },
      ]
    );
    expect(perp).toBeLessThan(10);

    const backhaul = findBackhaulAndCorridorMatches(SAMPLE_LOADS, {
      currentOrigin: { lat: 27.0104, lng: 84.8777 },
      currentDestination: { lat: 27.6939, lng: 85.2818 },
      truckCapacityTons: 18,
      vehicleTypeName: "10-Wheeler",
      carrierAvailable: true,
    });
    expect(backhaul.length).toBeGreaterThan(0);
    expect(backhaul[0].load.code).toBe("LD-KTM-BRG");
    expect(backhaul[0].isReturnLoad).toBe(true);
    expect(backhaul[0].matchScore).toBeGreaterThanOrEqual(80);
  });

  it("evaluates tracking health, spoofing signals, geofences, deviation, stop, and analytics", () => {
    const now = Date.parse("2026-12-30T06:00:00Z");
    expect(classifyTrackingHealth("2026-12-30T05:59:00Z", now).status).toBe("ONLINE");
    expect(classifyTrackingHealth("2026-12-30T05:55:00Z", now).status).toBe("STALE");
    expect(classifyTrackingHealth("2026-12-30T05:00:00Z", now).status).toBe("OFFLINE");
    expect(classifyTrackingHealth(null, now).status).toBe("UNAVAILABLE");

    const spoof = detectGpsSpoofingSignals({
      current: { lat: 27.69, lng: 85.28, speedKmh: 165, accuracyMeters: 0, timestamp: "2026-12-30T06:00:00Z" },
      previous: { lat: 27.01, lng: 84.87, timestamp: "2026-12-30T05:59:30Z" },
      nowMs: now,
    });
    expect(spoof.map((s) => s.code)).toContain("IMPOSSIBLE_SPEED");
    expect(spoof.map((s) => s.code)).toContain("ACCURACY_ANOMALY");
    expect(spoof.map((s) => s.code)).toContain("TELEPORT_JUMP");

    const prox = evaluateGeofenceProximity({
      vehicleId: 101,
      vehicleNumber: "BA-2-KHA-1111",
      position: { lat: 27.0104, lng: 84.8777 },
      zones: [
        { id: "z1", kind: "PICKUP", name: "Birgunj", lat: 27.0104, lng: 84.8777, radiusMeters: 500 },
        { id: "z2", kind: "DELIVERY", name: "Kalanki", lat: 27.6939, lng: 85.2818, radiusMeters: 500 },
      ],
      previouslyInsideIds: ["z2"],
    });
    expect(prox.events.map((e) => e.eventType)).toEqual(["ARRIVAL", "DEPARTURE"]);

    expect(
      evaluateRouteDeviation(
        { lat: 27.4, lng: 85.4 },
        [
          { lat: 27.01, lng: 84.87 },
          { lat: 27.69, lng: 85.28 },
        ],
        1000
      ).isDeviated
    ).toBe(true);

    expect(
      detectProlongedStop({
        speedKmh: 0,
        stationarySinceIso: "2026-12-30T05:00:00Z",
        nowMs: now,
        thresholdMinutes: 30,
      }).isProlonged
    ).toBe(true);

    expect(recalculateLiveEta({ lat: 27.6939, lng: 85.2818 }, { lat: 27.6939, lng: 85.2818 })).toBe(
      "Arriving now"
    );

    const assessed = assessVehicleTelemetry({
      vehicleId: 101,
      vehicleNumber: "BA-2-KHA-1111",
      position: { lat: 27.6939, lng: 85.2818 },
      speedKmh: 42,
      timestamp: "2026-12-30T05:59:30Z",
      nowMs: now,
    });
    expect(assessed.healthStatus).toBe("ONLINE");

    const analytics = computeLocationAnalytics(SAMPLE_LOADS, SAMPLE_TRUCKS);
    expect(analytics.totalShipments).toBe(3);
    expect(analytics.vehicleUtilizationPct).toBe(50);
    expect(analytics.topCorridors.length).toBeGreaterThanOrEqual(2);
    expect(analytics.regionalDistribution.length).toBeGreaterThan(0);

    const wbHtml = buildPoiMarkerHtml("weighbridge");
    expect(wbHtml).toContain("WB");
    expect(wbHtml).toContain("https://img.icons8.com/3d-fluency/94/scales.png");
    expect(buildUserGpsMarkerHtml()).toContain("#2563EB");
  });

  it("enforces auth (401), Zod validation (400), and happy paths on all 5 /api/bff/geo/* routes", async () => {
    // Unauthenticated -> 401
    expect(
      (await getSearchRoute(new NextRequest("http://localhost:3100/api/bff/geo/search?q=Kalanki"))).status
    ).toBe(401);
    expect(
      (
        await postRouteRoute(
          new NextRequest("http://localhost:3100/api/bff/geo/route", {
            method: "POST",
            body: JSON.stringify({ waypoints: [] }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await postMatrixRoute(
          new NextRequest("http://localhost:3100/api/bff/geo/matrix", {
            method: "POST",
            body: JSON.stringify({ origins: [], destinations: [] }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await postPoisRoute(
          new NextRequest("http://localhost:3100/api/bff/geo/nearby-pois", {
            method: "POST",
            body: JSON.stringify({ lat: 27.7, lng: 85.3 }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await postRoadIntelRoute(
          new NextRequest("http://localhost:3100/api/bff/geo/road-intel", {
            method: "POST",
            body: JSON.stringify({ waypoints: [] }),
          })
        )
      ).status
    ).toBe(401);

    mockAuthCtx = { accessToken: "tok", session: { sid: "geo-sid", profile: {} } };

    // Invalid payloads -> 400
    expect(
      (await getSearchRoute(new NextRequest("http://localhost:3100/api/bff/geo/search?q=x"))).status
    ).toBe(400);
    expect(
      (
        await postRouteRoute(
          new NextRequest("http://localhost:3100/api/bff/geo/route", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ waypoints: [{ lat: 27.7, lng: 85.3 }] }),
          })
        )
      ).status
    ).toBe(400);
    expect(
      (
        await postMatrixRoute(
          new NextRequest("http://localhost:3100/api/bff/geo/matrix", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ origins: [], destinations: [] }),
          })
        )
      ).status
    ).toBe(400);

    // Valid requests -> 200
    expect(
      (await getSearchRoute(new NextRequest("http://localhost:3100/api/bff/geo/search?q=Kalanki&lang=en"))).status
    ).toBe(200);
    expect(
      (
        await postRouteRoute(
          new NextRequest("http://localhost:3100/api/bff/geo/route", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              waypoints: [
                { lat: 27.0104, lng: 84.8777 },
                { lat: 27.6939, lng: 85.2818 },
              ],
              alternatives: true,
              steps: true,
            }),
          })
        )
      ).status
    ).toBe(200);
    expect(
      (
        await postMatrixRoute(
          new NextRequest("http://localhost:3100/api/bff/geo/matrix", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              origins: [{ lat: 27.0104, lng: 84.8777 }],
              destinations: [{ lat: 27.6939, lng: 85.2818 }],
            }),
          })
        )
      ).status
    ).toBe(200);
    expect(
      (
        await postPoisRoute(
          new NextRequest("http://localhost:3100/api/bff/geo/nearby-pois", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ lat: 27.6939, lng: 85.2818, radiusMeters: 10000 }),
          })
        )
      ).status
    ).toBe(200);
    expect(
      (
        await postRoadIntelRoute(
          new NextRequest("http://localhost:3100/api/bff/geo/road-intel", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ waypoints: [{ lat: 27.6939, lng: 85.2818 }], vehicleWeightTons: 18 }),
          })
        )
      ).status
    ).toBe(200);
  });
});
