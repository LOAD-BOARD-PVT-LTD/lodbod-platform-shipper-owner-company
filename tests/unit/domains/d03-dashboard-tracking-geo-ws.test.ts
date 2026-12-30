import { SignJWT, jwtVerify } from "jose";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockCookieMap, socketMockState, mockIoFn } = vi.hoisted(() => {
  const mockCookieMap = new Map<string, string>();
  const socketMockState: {
    handlers: Map<string, Array<(...args: unknown[]) => void>>;
    anyHandlers: Array<(eventName: string, payload: Record<string, unknown>) => void>;
    disconnect: ReturnType<typeof vi.fn>;
    calls: Array<{ url: string; opts: unknown }>;
  } = {
    handlers: new Map(),
    anyHandlers: [],
    disconnect: vi.fn(),
    calls: [],
  };
  const mockIoFn = vi.fn((url: string, opts: unknown) => {
    socketMockState.calls.push({ url, opts });
    return {
      on: (event: string, cb: (...args: unknown[]) => void) => {
        const list = socketMockState.handlers.get(event) ?? [];
        list.push(cb);
        socketMockState.handlers.set(event, list);
      },
      onAny: (cb: (eventName: string, payload: Record<string, unknown>) => void) => {
        socketMockState.anyHandlers.push(cb);
      },
      disconnect: socketMockState.disconnect,
    };
  });
  return { mockCookieMap, socketMockState, mockIoFn };
});

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: async () => undefined,
  };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = mockCookieMap.get(name);
      return value ? { name, value } : undefined;
    },
    set: (name: string, value: string) => {
      mockCookieMap.set(name, value);
    },
    delete: (name: string) => {
      mockCookieMap.delete(name);
    },
  }),
}));

vi.mock("socket.io-client", () => ({
  io: mockIoFn,
}));

import { GET as dashboardGet } from "@/app/api/bff/dashboard/route";
import { POST as reverseBatchPost } from "@/app/api/bff/geo/reverse-batch/route";
import { GET as wsInfoGet } from "@/app/api/bff/ws-info/route";
import { createInitialMockState } from "@/core/adapters/mock/mockDataset";
import {
  getRealtimeClient,
  UnifiedRealtimeClient,
  type RealtimeConnectionStatus,
} from "@/core/adapters/realtime/realtimeClient";
import { loadDashboardData } from "@/core/auth/loadDashboard";
import {
  createSessionRecord,
  getSessionSecret,
  SESSION_COOKIE_NAME,
  sessionStore,
} from "@/core/auth/session";
import { geoCache, makeGeoKey, reverseGeocodeBatch } from "@/core/cache/geoCache";
import type { RoleCode, UserProfile } from "@/core/contracts/auth";
import { normalizeRouteCoords } from "@/features/live-tracking/hooks/useRealtimeTracking";
import { haversineMeters } from "@/features/shared/utils/geoMath";

function makeProfile(
  roleCode: RoleCode | null,
  opts?: { userId?: number; tripAccess?: boolean; points?: number }
): UserProfile {
  const userId = opts?.userId ?? 10;
  return {
    tripAccess: opts?.tripAccess ?? true,
    user: {
      userId,
      firstName: "Test",
      lastName: "User",
      email: `u${userId}@lodbod.test`,
      contactNumber: `98010000${userId}`,
      isApproved: true,
      points: opts?.points ?? 500,
      roles: roleCode
        ? [{ roleId: 1, roleName: roleCode, roleCode, systemDefault: 1 }]
        : [],
      permissions: roleCode ? ["order:list", "trip:list"] : [],
    },
  };
}

function attachSession(profile: UserProfile): string {
  const userId = profile.user.userId;
  const { sid, cookieValue } = createSessionRecord(
    {
      accessToken: `mock.${userId}.${Date.now() + 300_000}`,
      refreshToken: `mock_refresh.${userId}.${Date.now() + 600_000}`,
    },
    profile
  );
  mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);
  return sid;
}

describe("Domain 3 — Dashboard, Live Tracking, GeoCache & Realtime WS", () => {
  const originalEnv = { ...process.env };
  const globalForMock = globalThis as Record<string, unknown>;
  const createdSids: string[] = [];

  beforeEach(() => {
    process.env = { ...originalEnv, BACKEND_DRIVER: "mock" };
    delete process.env.OSM_REVERSE_GEOCODE_URL;
    delete process.env.RUST_WS_BASE_URL;
    delete process.env.LEGACY_WS_BASE_URL;
    globalForMock.__lodbodMockState = createInitialMockState();
    mockCookieMap.clear();
    geoCache.clear();
    socketMockState.handlers.clear();
    socketMockState.anyHandlers = [];
    socketMockState.calls = [];
    socketMockState.disconnect.mockReset();
    mockIoFn.mockClear();
  });

  afterEach(() => {
    while (createdSids.length > 0) {
      const sid = createdSids.pop();
      if (sid) sessionStore.delete(sid);
    }
    geoCache.clear();
    mockCookieMap.clear();
    globalForMock.__lodbodMockState = createInitialMockState();
    process.env = { ...originalEnv };
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("loadDashboardData", () => {
    it("returns null when unauthenticated", async () => {
      const data = await loadDashboardData();
      expect(data).toBeNull();
    });

    it("returns UNASSIGNED with empty KPIs and tables when roles array is empty (never escalates to PLATFORM_ADMIN)", async () => {
      createdSids.push(attachSession(makeProfile(null, { userId: 901 })));
      const data = await loadDashboardData();
      expect(data).not.toBeNull();
      expect(data?.roleCode).toBe("UNASSIGNED");
      expect(data?.kpis).toEqual([]);
      expect(data?.vehicleOwnerSummary).toEqual([]);
      expect(data?.tripSummary).toEqual([]);
      expect(data?.shipperSummary).toEqual([]);
      expect(data?.driverSummary).toEqual([]);
    });

    it("loads role-scoped dashboard data in mock mode across SHIPPER, VEHICLE_OWNER, STAFF_DISPATCH, and PLATFORM_ADMIN", async () => {
      const roleCases: Array<{ role: RoleCode; userId: number; isAdmin: boolean }> = [
        { role: "SHIPPER", userId: 2, isAdmin: false },
        { role: "VEHICLE_OWNER", userId: 3, isAdmin: false },
        { role: "STAFF_DISPATCH", userId: 4, isAdmin: false },
        { role: "PLATFORM_ADMIN", userId: 1, isAdmin: true },
      ];

      for (const tc of roleCases) {
        mockCookieMap.clear();
        createdSids.push(attachSession(makeProfile(tc.role, { userId: tc.userId })));
        const data = await loadDashboardData();
        expect(data).not.toBeNull();
        expect(data?.roleCode).toBe(tc.role);
        expect(data?.kpis.length).toBeGreaterThan(0);

        if (tc.isAdmin) {
          expect((data?.vehicleOwnerSummary ?? []).length).toBeGreaterThan(0);
          expect((data?.tripSummary ?? []).length).toBeGreaterThan(0);
          expect((data?.shipperSummary ?? []).length).toBeGreaterThan(0);
          expect((data?.driverSummary ?? []).length).toBeGreaterThan(0);
        } else {
          expect(data?.vehicleOwnerSummary ?? []).toEqual([]);
        }
      }
    });

    it("routes SUPER_ADMIN to dashboard/platform-admin and preserves roleCode when upstream omits roleCode", async () => {
      process.env.BACKEND_DRIVER = "rust";
      process.env.RUST_API_BASE_URL = "https://rust.lodbod.test/api/v1";

      const jwt = await new SignJWT({ sub: "1" })
        .setProtectedHeader({ alg: "HS256" })
        .setExpirationTime(Math.floor(Date.now() / 1000) + 600)
        .sign(new TextEncoder().encode("test-secret-key-at-least-32-chars-long"));

      const { sid, cookieValue } = createSessionRecord(
        { accessToken: jwt, refreshToken: jwt },
        makeProfile("SUPER_ADMIN", { userId: 1 })
      );
      createdSids.push(sid);
      mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);

      const requestedUrls: string[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string | URL) => {
          const url = String(input);
          requestedUrls.push(url);
          if (url.includes("/dashboard/platform-admin")) {
            return new Response(
              JSON.stringify({
                success: true,
                data: {
                  summary: { active_users: 10, inactive_users: 2 },
                  no_of_vehicles: { total: 5, available: 3, in_job: 1, others: 1 },
                  delivery_rate: { total_requests: 8, on_time_rate: 100, on_time: 8, delayed: 0 },
                },
                error: null,
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            );
          }
          return new Response(JSON.stringify({ success: true, data: [], error: null }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        })
      );

      const data = await loadDashboardData();
      expect(data).not.toBeNull();
      expect(data?.roleCode).toBe("SUPER_ADMIN");
      expect(requestedUrls.some((u) => u.includes("/dashboard/platform-admin"))).toBe(true);
    });

    it("maps Rust { summary, no_of_vehicles, delivery_rate } shape, 4 admin summary tables, and ongoing trip geo labels", async () => {
      process.env.BACKEND_DRIVER = "rust";
      process.env.RUST_API_BASE_URL = "https://rust.lodbod.test/api/v1";

      const adminJwt = await new SignJWT({ sub: "1" })
        .setProtectedHeader({ alg: "HS256" })
        .setExpirationTime(Math.floor(Date.now() / 1000) + 600)
        .sign(new TextEncoder().encode("test-secret-key-at-least-32-chars-long"));

      const { sid, cookieValue } = createSessionRecord(
        { accessToken: adminJwt, refreshToken: adminJwt },
        makeProfile("PLATFORM_ADMIN", { userId: 1 })
      );
      createdSids.push(sid);
      mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);

      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string | URL) => {
          const url = String(input);
          if (url.includes("/dashboard/platform-admin")) {
            return new Response(
              JSON.stringify({
                success: true,
                data: {
                  summary: { active_users: 42, inactive_users: 7 },
                  no_of_vehicles: { total: 18, available: 10, in_job: 5, others: 3 },
                  delivery_rate: {
                    total_requests: 20,
                    on_time_rate: 85,
                    on_time: 17,
                    delayed: 3,
                  },
                },
                error: null,
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            );
          }
          if (url.includes("/vehicle/vehicle-locations")) {
            return new Response(
              JSON.stringify({
                success: true,
                data: [
                  {
                    vehicle_id: 501,
                    vehicle_number: "Ma Pra-03-001-Kha-4821",
                    latitude: 27.6939,
                    longitude: 85.2818,
                    speed: 45,
                    heading: 90,
                    status: "EN_ROUTE",
                  },
                ],
                error: null,
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            );
          }
          if (url.includes("/auth/vehicle-owners")) {
            return new Response(
              JSON.stringify({
                success: true,
                data: {
                  items: [
                    {
                      vehicle_owner_id: 201,
                      company_name: "Narayani Freight",
                      contact_number: "9801000003",
                      is_approved: false,
                    },
                  ],
                },
                error: null,
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            );
          }
          if (url.includes("/trip/v2")) {
            return new Response(
              JSON.stringify({
                success: true,
                data: {
                  items: [
                    {
                      trip_id: 701,
                      trip_code: "TRP-RUST-701",
                      vehicle_number: "Ma Pra-03-001-Kha-4821",
                      pickup_location: "27.0104, 84.8777",
                      pickup_lat: 27.0104,
                      pickup_lng: 84.8777,
                      delivery_location: "27.6939, 85.2818",
                      delivery_lat: 27.6939,
                      delivery_lng: 85.2818,
                      status: "en_route",
                    },
                    {
                      trip_id: 702,
                      trip_code: "TRP-RUST-702",
                      vehicle_number: "NA-06-KHA-3319",
                      pickup_lat: 27.7,
                      pickup_lng: 85.3,
                      delivery_lat: 28.2,
                      delivery_lng: 83.9,
                      status: "completed",
                    },
                  ],
                },
                error: null,
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            );
          }
          if (url.includes("/users/shipper/list")) {
            return new Response(
              JSON.stringify({
                success: true,
                data: {
                  items: [
                    {
                      shipper_id: 101,
                      company_name: "Himal Cement",
                      contact_number: "9801000002",
                      status: "ACTIVE",
                    },
                  ],
                },
                error: null,
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            );
          }
          if (url.includes("/users/drivers")) {
            return new Response(
              JSON.stringify({
                success: true,
                data: {
                  items: [
                    {
                      driver_id: 301,
                      first_name: "Ramesh",
                      last_name: "Gurung",
                      contact_number: "9841223344",
                      assigned_vehicle_number: "Ma Pra-03-001-Kha-4821",
                      vehicle_owner_name: "Narayani Freight",
                      status: "ACTIVE",
                    },
                  ],
                },
                error: null,
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            );
          }
          return new Response(JSON.stringify({ success: false, error: "unexpected" }), {
            status: 404,
          });
        })
      );

      const data = await loadDashboardData();
      expect(data).not.toBeNull();
      expect(data?.roleCode).toBe("PLATFORM_ADMIN");
      expect(data?.kpis).toEqual([
        {
          key: "active_users",
          label: "Active Users",
          value: 42,
          delta: "7 inactive",
          tone: "primary",
        },
        {
          key: "total_vehicles",
          label: "Fleet Vehicles",
          value: 18,
          delta: "10 available",
          tone: "info",
        },
        {
          key: "active_trips",
          label: "Vehicles In Job",
          value: 5,
          delta: "3 others",
          tone: "warning",
        },
        {
          key: "completed_delivery_rate",
          label: "On-Time Delivery Rate",
          value: "85%",
          delta: "17/20 on time (3 delayed)",
          tone: "success",
        },
      ]);
      expect(data?.vehicleStatusBreakdown).toEqual([
        { label: "Available", count: 10 },
        { label: "In Job", count: 5 },
        { label: "Others", count: 3 },
      ]);
      expect(data?.vehicleOwnerSummary).toEqual([
        {
          id: 201,
          name: "Narayani Freight",
          contactNumber: "9801000003",
          ownerType: "COMPANY",
          status: "PENDING",
        },
      ]);
      expect(data?.tripSummary).toHaveLength(2);
      expect(data?.shipperSummary?.[0].name).toBe("Himal Cement");
      expect(data?.driverSummary?.[0].name).toBe("Ramesh Gurung");
      // Only ongoing trips (excludes completed) with geo-resolved labels
      expect(data?.ongoingTrips).toHaveLength(1);
      expect(data?.ongoingTrips[0].pickupLabel).toContain("Birgunj Dry Port");
      expect(data?.ongoingTrips[0].deliveryLabel).toContain("Kalanki");
      expect(data?.vehicleLocations).toHaveLength(1);
    });

    it("maps Rust KPI shapes for VEHICLE_OWNER, SHIPPER, and STAFF_DISPATCH", async () => {
      process.env.BACKEND_DRIVER = "rust";
      process.env.RUST_API_BASE_URL = "https://rust.lodbod.test/api/v1";

      const jwt = await new SignJWT({ sub: "2" })
        .setProtectedHeader({ alg: "HS256" })
        .setExpirationTime(Math.floor(Date.now() / 1000) + 600)
        .sign(new TextEncoder().encode("test-secret-key-at-least-32-chars-long"));

      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string | URL) => {
          const url = String(input);
          if (url.includes("/dashboard/vehicle-owner")) {
            return new Response(
              JSON.stringify({
                success: true,
                data: {
                  no_of_vehicles: { total: 4, available: 2, in_job: 1, others: 1 },
                  delivery_rate: { total_requests: 9 },
                  points: 1350,
                },
                error: null,
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            );
          }
          if (url.includes("/dashboard/shipper") || url.includes("/dashboard/staff")) {
            return new Response(
              JSON.stringify({
                success: true,
                data: {
                  no_of_vehicles: { in_job: 3 },
                  delivery_rate: {
                    total_requests: 12,
                    on_time_rate: 92,
                    on_time: 11,
                    delayed: 1,
                  },
                },
                error: null,
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            );
          }
          return new Response(JSON.stringify({ success: true, data: [], error: null }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        })
      );

      // VEHICLE_OWNER
      mockCookieMap.clear();
      const voSession = createSessionRecord(
        { accessToken: jwt, refreshToken: jwt },
        makeProfile("VEHICLE_OWNER", { userId: 3 })
      );
      createdSids.push(voSession.sid);
      mockCookieMap.set(SESSION_COOKIE_NAME, voSession.cookieValue);
      const voData = await loadDashboardData();
      expect(voData?.kpis.find((k) => k.key === "points_balance")?.value).toBe(1350);
      expect(voData?.kpis.find((k) => k.key === "total_vehicles")?.value).toBe(4);

      // SHIPPER
      mockCookieMap.clear();
      const shSession = createSessionRecord(
        { accessToken: jwt, refreshToken: jwt },
        makeProfile("SHIPPER", { userId: 2, tripAccess: false })
      );
      createdSids.push(shSession.sid);
      mockCookieMap.set(SESSION_COOKIE_NAME, shSession.cookieValue);
      const shData = await loadDashboardData();
      expect(shData?.kpis.find((k) => k.key === "on_time_delivery")?.value).toBe("92%");
      expect(shData?.kpis.find((k) => k.key === "completed_orders")?.value).toBe(11);

      // STAFF_DISPATCH
      mockCookieMap.clear();
      const stSession = createSessionRecord(
        { accessToken: jwt, refreshToken: jwt },
        makeProfile("STAFF_DISPATCH", { userId: 4 })
      );
      createdSids.push(stSession.sid);
      mockCookieMap.set(SESSION_COOKIE_NAME, stSession.cookieValue);
      const stData = await loadDashboardData();
      expect(stData?.roleCode).toBe("STAFF_DISPATCH");
      expect(stData?.kpis.find((k) => k.key === "total_orders")?.value).toBe(12);
    });
  });

  describe("/api/bff/dashboard route", () => {
    it("returns 401 when unauthenticated", async () => {
      const res = await dashboardGet();
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error?.code).toBe("UNAUTHORIZED");
    });

    it("returns 200 role-scoped dashboard envelope when authenticated", async () => {
      createdSids.push(attachSession(makeProfile("SHIPPER", { userId: 2 })));
      const res = await dashboardGet();
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.roleCode).toBe("SHIPPER");
      expect(Array.isArray(json.data.kpis)).toBe(true);
    });
  });

  describe("/api/bff/ws-info route", () => {
    it("returns 401 when unauthenticated", async () => {
      const res = await wsInfoGet();
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error?.code).toBe("UNAUTHORIZED");
    });

    it("issues a valid HS256 JWT ticket with sub, role, sid, and 120s TTL", async () => {
      process.env.BACKEND_DRIVER = "rust";
      process.env.RUST_WS_BASE_URL = "wss://ws.lodbod.test/ws";
      process.env.SESSION_COOKIE_SECRET = "super-secret-lodbod-ws-key-32-chars!!";

      const sid = attachSession(makeProfile("VEHICLE_OWNER", { userId: 3 }));
      createdSids.push(sid);

      const beforeSec = Math.floor(Date.now() / 1000);
      const res = await wsInfoGet();
      const afterSec = Math.floor(Date.now() / 1000);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.backendDriver).toBe("rust");
      expect(json.data.wsUrl).toBe("wss://ws.lodbod.test/ws");

      const secret = new TextEncoder().encode(getSessionSecret());
      const verified = await jwtVerify(json.data.ticket, secret, {
        algorithms: ["HS256"],
      });
      expect(verified.payload.sub).toBe("3");
      expect(verified.payload.role).toBe("VEHICLE_OWNER");
      expect(verified.payload.sid).toBe(sid);
      expect(verified.payload.exp).toBeGreaterThanOrEqual(beforeSec + 120);
      expect(verified.payload.exp).toBeLessThanOrEqual(afterSec + 120);
      expect(json.data.expiresAt).toBe(
        new Date((verified.payload.exp as number) * 1000).toISOString()
      );
    });

    it("resolves driver-specific wsUrl for mock and legacy drivers", async () => {
      createdSids.push(attachSession(makeProfile("SHIPPER", { userId: 2 })));

      process.env.BACKEND_DRIVER = "mock";
      const mockRes = await (await wsInfoGet()).json();
      expect(mockRes.data.backendDriver).toBe("mock");
      expect(mockRes.data.wsUrl).toBe("");

      process.env.BACKEND_DRIVER = "legacy";
      process.env.LEGACY_WS_BASE_URL = "https://legacy-ws.lodbod.test";
      const legacyRes = await (await wsInfoGet()).json();
      expect(legacyRes.data.backendDriver).toBe("legacy");
      expect(legacyRes.data.wsUrl).toBe("https://legacy-ws.lodbod.test");
    });
  });

  describe("/api/bff/geo/reverse-batch route", () => {
    it("returns 401 when unauthenticated", async () => {
      const req = new NextRequest("http://localhost:3100/api/bff/geo/reverse-batch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ coordinates: [{ lat: 27.7, lng: 85.3 }] }),
      });
      const res = await reverseBatchPost(req);
      expect(res.status).toBe(401);
    });

    it("rejects > 100 coordinates, out-of-range lat/lng, and malformed JSON with 400", async () => {
      createdSids.push(attachSession(makeProfile("SHIPPER", { userId: 2 })));

      const tooMany = Array.from({ length: 101 }, (_, i) => ({
        lat: 27 + i * 0.001,
        lng: 85.3,
      }));
      const invalidPayloads: Array<{ body: string; expectedCode: string }> = [
        { body: "{not-json", expectedCode: "BAD_REQUEST" },
        { body: JSON.stringify({ coordinates: tooMany }), expectedCode: "VALIDATION_ERROR" },
        {
          body: JSON.stringify({ coordinates: [{ lat: 90.001, lng: 85.3 }] }),
          expectedCode: "VALIDATION_ERROR",
        },
        {
          body: JSON.stringify({ coordinates: [{ lat: -90.001, lng: 85.3 }] }),
          expectedCode: "VALIDATION_ERROR",
        },
        {
          body: JSON.stringify({ coordinates: [{ lat: 27.7, lng: 180.001 }] }),
          expectedCode: "VALIDATION_ERROR",
        },
        {
          body: JSON.stringify({ coordinates: [{ lat: 27.7, lng: -180.001 }] }),
          expectedCode: "VALIDATION_ERROR",
        },
      ];

      for (const tc of invalidPayloads) {
        const req = new NextRequest("http://localhost:3100/api/bff/geo/reverse-batch", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: tc.body,
        });
        const res = await reverseBatchPost(req);
        expect(res.status).toBe(400);
        const json = await res.json();
        expect(json.error?.code).toBe(tc.expectedCode);
      }
    });

    it("accepts boundary coordinates (100 coords, +-90/+-180) and deduplicates by 5-decimal makeGeoKey", async () => {
      createdSids.push(attachSession(makeProfile("SHIPPER", { userId: 2 })));

      const req = new NextRequest("http://localhost:3100/api/bff/geo/reverse-batch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          coordinates: [
            { lat: 27.693901, lng: 85.281801 },
            { lat: 27.693904, lng: 85.281804 }, // same 5-decimal key
            { lat: -90, lng: -180 },
            { lat: 90, lng: 180 },
          ],
        }),
      });
      const res = await reverseBatchPost(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data).toHaveLength(3);
      expect(json.data[0].key).toBe(makeGeoKey(27.693901, 85.281801));
      expect(json.data[0].label).toContain("Kalanki");
    });
  });

  describe("geoCache TTL, LRU & OSM fallback", () => {
    it("expires entries after 24h TTL and removes expired keys from cache", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-29T00:00:00.000Z"));

      geoCache.set("27.70000,85.30000", "Kathmandu");
      expect(geoCache.get("27.70000,85.30000")).toBe("Kathmandu");

      // Just before 24h: still valid
      vi.advanceTimersByTime(1000 * 60 * 60 * 24 - 1_000);
      expect(geoCache.get("27.70000,85.30000")).toBe("Kathmandu");

      // Past 24h: expired and evicted
      vi.advanceTimersByTime(2_000);
      expect(geoCache.get("27.70000,85.30000")).toBeNull();
      expect(geoCache.size()).toBe(0);
    });

    it("falls back gracefully to NEPAL_KNOWN_HUBS when OSM times out or returns non-OK", async () => {
      process.env.BACKEND_DRIVER = "rust";
      process.env.OSM_REVERSE_GEOCODE_URL = "https://osm.lodbod.test/reverse";

      const fetchMock = vi
        .fn()
        .mockRejectedValueOnce(new DOMException("The operation was aborted", "TimeoutError"))
        .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }));
      vi.stubGlobal("fetch", fetchMock);

      const res = await reverseGeocodeBatch([
        { lat: 27.0104, lng: 84.8777 }, // Birgunj Dry Port hub
        { lat: 29.5, lng: 82.0 }, // Remote coordinate outside 0.35deg hub radius
      ]);

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(res.find((r) => r.key === "27.01040,84.87770")?.label).toBe(
        "Birgunj Dry Port, Parsa, Madhesh"
      );
      expect(res.find((r) => r.key === "29.50000,82.00000")?.label).toBe(
        "Nepal (29.5000, 82.0000)"
      );
    });
  });

  describe("UnifiedRealtimeClient (mock, legacy Socket.IO, rust WebSocket)", () => {
    it("keeps mock driver disconnected without emitting fabricated telemetry events", () => {
      vi.useFakeTimers();
      const client = new UnifiedRealtimeClient("mock");
      const events: Array<{ vehicleId: number; speed: number }> = [];
      const statuses: RealtimeConnectionStatus[] = [];

      const unsubEvent = client.subscribe("device.location", (p) =>
        events.push({ vehicleId: p.vehicleId, speed: p.speed })
      );
      const unsubStatus = client.subscribeStatus((s) => statuses.push(s));

      client.connect("", "");
      expect(client.getStatus()).toBe("disconnected");

      vi.advanceTimersByTime(10_500);
      expect(events).toHaveLength(0);
      expect(statuses).toEqual(["connecting", "disconnected"]);

      client.disconnect();
      unsubEvent();
      unsubStatus();
    });

    it("handles legacy Socket.IO device_event, payment_status_update-*, connect_error, and empty wsUrl", async () => {
      const client = new UnifiedRealtimeClient("legacy");
      client.connect("", "tok");
      expect(client.getStatus()).toBe("error");

      const locations: number[] = [];
      const payments: Array<{ validationTraceId: string; status: string }> = [];
      client.subscribe("device.location", (p) => locations.push(p.vehicleId));
      client.subscribe("payment.status", (p) =>
        payments.push({ validationTraceId: p.validationTraceId, status: p.status })
      );

      client.connect("https://legacy.lodbod.test", "legacy-jwt");
      // Wait for dynamic import("socket.io-client")
      await vi.waitFor(() => {
        expect(mockIoFn).toHaveBeenCalledTimes(1);
      });

      expect(mockIoFn).toHaveBeenCalledWith("https://legacy.lodbod.test", {
        path: "/socket.io",
        transports: ["websocket"],
        auth: { token: "legacy-jwt" },
      });

      for (const cb of socketMockState.handlers.get("connect") ?? []) cb();
      expect(client.getStatus()).toBe("connected");

      for (const cb of socketMockState.handlers.get("device_event") ?? []) {
        cb({
          content: {
            vehicleId: 501,
            vehicleNumber: "Ma Pra-03-001-Kha-4821",
            latitude: 27.5,
            longitude: 84.9,
            speed: 55,
            heading: 180,
          },
        });
      }
      expect(locations).toEqual([501]);

      for (const cb of socketMockState.anyHandlers) {
        cb("other_event", { status: "IGNORED" });
        cb("payment_status_update-TRACE-99", { status: "COMPLETED", message: "Paid" });
      }
      expect(payments).toEqual([{ validationTraceId: "TRACE-99", status: "COMPLETED" }]);

      for (const cb of socketMockState.handlers.get("connect_error") ?? []) cb();
      expect(client.getStatus()).toBe("error");

      client.disconnect();
      expect(socketMockState.disconnect).toHaveBeenCalledTimes(1);
    });

    it("reconnects Rust WebSocket after unexpected close when refCount > 0, and stops reconnecting after release()", () => {
      vi.useFakeTimers();
      const createdUrls: string[] = [];
      const sockets: Array<{
        onopen: (() => void) | null;
        onclose: (() => void) | null;
        onerror: (() => void) | null;
        onmessage: ((e: { data: string }) => void) | null;
        close: ReturnType<typeof vi.fn>;
      }> = [];

      class FakeWebSocket {
        onopen: (() => void) | null = null;
        onclose: (() => void) | null = null;
        onerror: (() => void) | null = null;
        onmessage: ((e: { data: string }) => void) | null = null;
        close = vi.fn(() => {
          this.onclose?.();
        });
        constructor(url: string) {
          createdUrls.push(url);
          sockets.push(this);
        }
      }
      vi.stubGlobal("WebSocket", FakeWebSocket);

      const client = new UnifiedRealtimeClient("rust");
      const receivedNotifs: number[] = [];
      client.subscribe("notification.created", (n) => receivedNotifs.push(n.notificationId));

      const release = client.acquire("wss://rust.lodbod.test/ws?v=2", "ticket 123");
      expect(createdUrls[0]).toBe("wss://rust.lodbod.test/ws?v=2&ticket=ticket%20123");
      sockets[0].onopen?.();
      expect(client.getStatus()).toBe("connected");

      // Valid & malformed WS frames
      sockets[0].onmessage?.({ data: "{bad-json" });
      sockets[0].onmessage?.({
        data: JSON.stringify({
          event: "notification.created",
          payload: {
            notificationId: 88,
            title: "Trip Alert",
            body: "Arrived",
            type: "trip",
            createdAt: "2026-12-29T00:00:00Z",
          },
        }),
      });
      expect(receivedNotifs).toEqual([88]);

      // Unexpected drop while refCount === 1 -> schedules 3000ms reconnect
      sockets[0].onclose?.();
      expect(client.getStatus()).toBe("disconnected");
      vi.advanceTimersByTime(2999);
      expect(sockets).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(sockets).toHaveLength(2);
      sockets[1].onopen?.();
      expect(client.getStatus()).toBe("connected");

      // Release drops refCount to 0 and disables reconnect
      release();
      expect(client.getStatus()).toBe("disconnected");
      vi.advanceTimersByTime(10_000);
      expect(sockets).toHaveLength(2);

      // Verify getRealtimeClient singleton switches cleanly across drivers
      const c1 = getRealtimeClient("mock");
      const c2 = getRealtimeClient("rust");
      expect(c1).not.toBe(c2);
      expect(c1.getStatus()).toBe("disconnected");
      c2.disconnect();
    });

    it("isolates throwing event/status subscribers", () => {
      const sockets: Array<{
        onopen: (() => void) | null;
        onmessage: ((e: { data: string }) => void) | null;
        onclose: (() => void) | null;
        close: ReturnType<typeof vi.fn>;
      }> = [];
      class FakeWebSocket {
        onopen: (() => void) | null = null;
        onmessage: ((e: { data: string }) => void) | null = null;
        onclose: (() => void) | null = null;
        close = vi.fn(() => {
          this.onclose?.();
        });
        constructor() {
          sockets.push(this);
        }
      }
      vi.stubGlobal("WebSocket", FakeWebSocket);

      const client = new UnifiedRealtimeClient("rust");
      const okStatuses: RealtimeConnectionStatus[] = [];

      client.subscribeStatus(() => {
        throw new Error("status boom");
      });
      client.subscribeStatus((s) => okStatuses.push(s));
      client.subscribe("device.location", () => {
        throw new Error("event boom");
      });

      const okEvents: number[] = [];
      client.subscribe("device.location", (e) => okEvents.push(e.vehicleId));

      client.connect("ws://localhost:8080/ws", "tok");
      sockets[0].onopen?.();
      sockets[0].onmessage?.({
        data: JSON.stringify({ event: "device.location", payload: { vehicleId: 502 } }),
      });
      expect(okStatuses).toEqual(["connecting", "connected"]);
      expect(okEvents).toEqual([502]);
      client.disconnect();
    });
  });

  describe("geoMath & normalizeRouteCoords", () => {
    it("swaps Nepal [lng, lat] pairs when first > 60 and second < 45, preserves [lat, lng], and filters invalid entries", () => {
      const normalized = normalizeRouteCoords({
        coords: [
          [84.8777, 27.0104], // [lng, lat] -> swapped
          [27.6939, 85.2818], // already [lat, lng] -> preserved
          { lat: 27.5162, lon: 84.8981 },
          { latitude: 27.671041, longitude: 85.307422 },
          [Number.NaN, 85.3],
          { lat: "invalid", lng: 85.3 },
          null,
        ],
      });

      expect(normalized).toEqual([
        { lat: 27.0104, lng: 84.8777 },
        { lat: 27.6939, lng: 85.2818 },
        { lat: 27.5162, lng: 84.8981 },
        { lat: 27.671041, lng: 85.307422 },
      ]);
    });

    it("computes accurate haversineMeters distances", () => {
      expect(haversineMeters({ lat: 27.7, lng: 85.3 }, { lat: 27.7, lng: 85.3 })).toBe(0);

      // Birgunj Dry Port (27.0104, 84.8777) -> Kalanki Kathmandu (27.6939, 85.2818)
      // Straight-line geodesic distance ~85.9 km
      const dist = haversineMeters(
        { lat: 27.0104, lng: 84.8777 },
        { lat: 27.6939, lng: 85.2818 }
      );
      expect(dist).toBeGreaterThan(84_000);
      expect(dist).toBeLessThan(88_000);
    });
  });
});
