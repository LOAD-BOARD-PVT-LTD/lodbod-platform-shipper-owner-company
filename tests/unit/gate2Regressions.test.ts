import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockCookieMap = new Map<string, string>();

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

import { GET as proxyGet, POST as proxyPost } from "@/app/api/bff/proxy/[...path]/route";
import { POST as refreshPost } from "@/app/api/bff/auth/refresh/route";
import { LegacyRestAdapter } from "@/core/adapters/legacy/legacyRestAdapter";
import { MockRestAdapter } from "@/core/adapters/mock/mockRestAdapter";
import {
  UnifiedRealtimeClient,
  type RealtimeConnectionStatus,
} from "@/core/adapters/realtime/realtimeClient";
import { RustRestAdapter } from "@/core/adapters/rust/rustRestAdapter";
import { loadDashboardData } from "@/core/auth/loadDashboard";
import {
  createSessionRecord,
  SESSION_COOKIE_NAME,
  sessionStore,
} from "@/core/auth/session";
import {
  getInFlightRefreshCount,
  refreshSessionTokensSingleFlight,
} from "@/core/auth/tokenRefresh";
import type { SessionTokens, UserProfile } from "@/core/contracts/auth";

function makeShipperProfile(userId = 2): UserProfile {
  return {
    user: {
      userId,
      firstName: "Sita",
      lastName: "Shrestha",
      email: "shipper@lodbod.test",
      contactNumber: "9801000002",
      isApproved: true,
      roles: [{ roleId: 2, roleName: "Shipper", roleCode: "SHIPPER", systemDefault: 1 }],
      permissions: ["order:list", "order:create"],
    },
    shipperId: 101,
  };
}

function makeUnassignedProfile(userId = 999): UserProfile {
  return {
    user: {
      userId,
      firstName: "No",
      lastName: "Role",
      email: "norole@lodbod.test",
      contactNumber: "9801000999",
      isApproved: true,
      roles: [],
      permissions: [],
    },
  };
}

describe("Gate 2 Reviewer & Challenger regression suite", () => {
  const originalDriver = process.env.BACKEND_DRIVER;

  beforeEach(() => {
    mockCookieMap.clear();
    process.env.BACKEND_DRIVER = "mock";
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env.BACKEND_DRIVER = originalDriver;
    vi.unstubAllGlobals();
  });

  describe("/api/bff/proxy/[...path] hardening", () => {
    it("blocks %3f / %23 query/fragment smuggling and %252e%252e%252f double-encoded traversal with 403", async () => {
      const smuggledPaths = [
        ["order%3fadmin=1"],
        ["order%23fragment"],
        ["order", "%252e%252e%252fusers"],
        ["%252e%252e", "etc", "passwd"],
        ["order", "%2e%2e%5csecret"],
      ];

      for (const segments of smuggledPaths) {
        const req = new NextRequest(
          `http://localhost:3100/api/bff/proxy/${segments.join("/")}`
        );
        const res = await proxyGet(req, { params: Promise.resolve({ path: segments }) });
        expect(res.status).toBe(403);
        const json = await res.json();
        expect(json.error?.code).toBe("FORBIDDEN_PATH");
      }
    });

    it("blocks unauthenticated auth/password & auth/user-password (401), allows Postman refund routes (200), and blocks non-Postman refund/requests (403)", async () => {
      for (const segs of [
        ["auth", "password"],
        ["auth", "user-password"],
      ]) {
        const req = new NextRequest(`http://localhost:3100/api/bff/proxy/${segs.join("/")}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ password: "Password123!" }),
        });
        const res = await proxyPost(req, { params: Promise.resolve({ path: segs }) });
        expect(res.status).toBe(401);
      }

      const { sid, cookieValue } = createSessionRecord(
        {
          accessToken: `mock.2.${Date.now() + 300_000}`,
          refreshToken: "ref-2",
        },
        makeShipperProfile()
      );
      mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);

      try {
        for (const segs of [
          ["order", "refund-request"],
          ["subscription", "refund-request"],
          ["payment", "point-refund-request"],
        ]) {
          const req = new NextRequest(`http://localhost:3100/api/bff/proxy/${segs.join("/")}`);
          const res = await proxyGet(req, { params: Promise.resolve({ path: segs }) });
          expect(res.status).toBe(200);
        }
        const forbiddenReq = new NextRequest("http://localhost:3100/api/bff/proxy/refund/requests");
        const forbiddenRes = await proxyGet(forbiddenReq, {
          params: Promise.resolve({ path: ["refund", "requests"] }),
        });
        expect(forbiddenRes.status).toBe(403);
        const forbiddenJson = await forbiddenRes.json();
        expect(forbiddenJson.error?.code).toBe("FORBIDDEN_PATH");
      } finally {
        sessionStore.delete(sid);
      }
    });

    it("rejects oversized multipart/form-data (> 5 MB) with 413 PAYLOAD_TOO_LARGE", async () => {
      const { sid, cookieValue } = createSessionRecord(
        {
          accessToken: `mock.2.${Date.now() + 300_000}`,
          refreshToken: "ref-2",
        },
        makeShipperProfile()
      );
      mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);

      try {
        // Test 1: content-length header > 5 MB
        const reqHeader = new NextRequest("http://localhost:3100/api/bff/proxy/order", {
          method: "POST",
          headers: {
            "content-type": "multipart/form-data; boundary=----lodbod",
            "content-length": String(5 * 1024 * 1024 + 1024),
          },
          body: "small",
        });
        const resHeader = await proxyPost(reqHeader, {
          params: Promise.resolve({ path: ["order"] }),
        });
        expect(resHeader.status).toBe(413);
        expect((await resHeader.json()).error?.code).toBe("PAYLOAD_TOO_LARGE");

        // Test 2: streamed body > 5 MB without declared content-length
        const oversizedBody = new Uint8Array(5 * 1024 * 1024 + 256);
        const reqStream = new NextRequest("http://localhost:3100/api/bff/proxy/order", {
          method: "POST",
          headers: {
            "content-type": "multipart/form-data; boundary=----lodbod",
          },
          body: oversizedBody,
        });
        const resStream = await proxyPost(reqStream, {
          params: Promise.resolve({ path: ["order"] }),
        });
        expect(resStream.status).toBe(413);
        expect((await resStream.json()).error?.code).toBe("PAYLOAD_TOO_LARGE");
      } finally {
        sessionStore.delete(sid);
      }
    });

    it("preserves upstream 401, 403, and 502 status codes instead of collapsing to 400", async () => {
      process.env.BACKEND_DRIVER = "rust";
      process.env.RUST_API_BASE_URL = "http://rust.lodbod.test:8080/api/v1";

      const { sid, cookieValue } = createSessionRecord(
        {
          accessToken: `mock.2.${Date.now() + 300_000}`,
          refreshToken: "ref-2",
        },
        makeShipperProfile()
      );
      mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);

      try {
        for (const expectedStatus of [401, 403, 502]) {
          vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValueOnce(
              new Response(
                JSON.stringify({
                  success: false,
                  data: null,
                  error: { code: `HTTP_${expectedStatus}`, message: `Status ${expectedStatus}` },
                }),
                {
                  status: expectedStatus,
                  headers: { "content-type": "application/json" },
                }
              )
            )
          );

          const req = new NextRequest("http://localhost:3100/api/bff/proxy/order");
          const res = await proxyGet(req, { params: Promise.resolve({ path: ["order"] }) });
          expect(res.status).toBe(expectedStatus);
        }
      } finally {
        sessionStore.delete(sid);
      }
    });
  });

  describe("tokenRefresh & MockRestAdapter regressions", () => {
    it("does not poison refreshPromiseMap if performRefresh throws synchronously", async () => {
      const { sid } = createSessionRecord(
        {
          accessToken: `mock.2.${Date.now() - 60_000}`,
          refreshToken: "ref-sync-throw",
        },
        makeShipperProfile()
      );

      try {
        const throwingRefresh = () => {
          throw new Error("sync boom");
        };

        await expect(refreshSessionTokensSingleFlight(sid, throwingRefresh)).rejects.toThrow(
          "sync boom"
        );
        expect(getInFlightRefreshCount()).toBe(0);

        const nextTokens: SessionTokens = {
          accessToken: `mock.2.${Date.now() + 3_600_000}`,
          refreshToken: "ref-recovered",
        };
        const recovered = await refreshSessionTokensSingleFlight(sid, async () => nextTokens);
        expect(recovered).toEqual(nextTokens);
        expect(sessionStore.get(sid)?.tokens).toEqual(nextTokens);
        expect(getInFlightRefreshCount()).toBe(0);
      } finally {
        sessionStore.delete(sid);
      }
    });

    it("preserves Shipper identity on auth/refresh without escalating to Platform Admin", async () => {
      const adapter = new MockRestAdapter();
      const adapterRefreshed = await adapter.request<undefined, SessionTokens>(
        "GET",
        "auth/refresh",
        { ctx: { accessToken: `mock.2.${Date.now() - 10_000}` } }
      );
      expect(adapterRefreshed.success).toBe(true);
      expect(adapterRefreshed.data?.accessToken).toMatch(/^mock\.2\./);

      // Also verify /api/bff/auth/refresh preserves Shipper session identity end-to-end
      const { sid, cookieValue } = createSessionRecord(
        {
          accessToken: `mock.2.${Date.now() - 10_000}`,
          refreshToken: "mock_refresh.2.future",
        },
        makeShipperProfile(2)
      );
      mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);

      try {
        const res = await refreshPost();
        expect(res.status).toBe(200);
        const updatedSession = sessionStore.get(sid);
        expect(updatedSession?.userId).toBe(2);
        expect(updatedSession?.roleCode).toBe("SHIPPER");
        expect(updatedSession?.tokens.accessToken).toMatch(/^mock\.2\./);
      } finally {
        sessionStore.delete(sid);
      }
    });

    it("MockRestAdapter handles non-numeric ?page=abc gracefully and persists POST trip/vehicle-change-request", async () => {
      const adapter = new MockRestAdapter();

      const pagedOrders = await adapter.request<undefined, unknown[]>("GET", "order", {
        query: { page: "abc", limit: "xyz" },
      });
      expect(pagedOrders.success).toBe(true);
      expect(pagedOrders.meta?.page).toBe(1);
      expect(pagedOrders.meta?.limit).toBe(10);
      expect(Array.isArray(pagedOrders.data)).toBe(true);

      const uniqueReason = `Gate2 test shift ${Date.now()}`;
      const created = await adapter.request<
        { tripId: number; requestedVehicleNumber: string; reason: string },
        { shiftRequestId: number; reason: string }
      >("POST", "trip/vehicle-change-request", {
        body: {
          tripId: 701,
          requestedVehicleNumber: "Ba Pra-01-004-Kha-9104",
          reason: uniqueReason,
        },
      });
      expect(created.success).toBe(true);
      expect(created.data?.reason).toBe(uniqueReason);

      const listRes = await adapter.request<
        undefined,
        Array<{ shiftRequestId: number; reason: string }>
      >("GET", "trip/vehicle-change-request", {
        query: { page: 1, limit: 20 },
      });
      expect(listRes.success).toBe(true);
      expect(listRes.data?.some((r) => r.reason === uniqueReason)).toBe(true);
    });
  });

  describe("RustRestAdapter & LegacyRestAdapter edge-case HTTP responses", () => {
    it("handles 204 empty body, non-JSON HTML 502, application/problem+json, and JSON null", async () => {
      process.env.LEGACY_API_BASE_URL = "https://legacy.lodbod.test";
      process.env.RUST_API_BASE_URL = "http://rust.lodbod.test:8080/api/v1";

      const legacy = new LegacyRestAdapter();
      const rust = new RustRestAdapter();

      for (const adapter of [legacy, rust]) {
        // 1. 204 No Content
        vi.stubGlobal(
          "fetch",
          vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }))
        );
        const res204 = await adapter.request("DELETE", "order/1");
        expect(res204.success).toBe(true);
        expect(res204.data).toBeNull();

        // 2. Non-JSON HTML 502 (must return HTTP_502, NOT UPSTREAM_UNREACHABLE)
        vi.stubGlobal(
          "fetch",
          vi.fn().mockResolvedValueOnce(
            new Response("<html><body>502 Bad Gateway</body></html>", {
              status: 502,
              statusText: "Bad Gateway",
              headers: { "content-type": "text/html" },
            })
          )
        );
        const resHtml502 = await adapter.request("GET", "order");
        expect(resHtml502.success).toBe(false);
        expect(resHtml502.error?.code).toBe("HTTP_502");
        expect(resHtml502.error?.code).not.toBe("UPSTREAM_UNREACHABLE");

        // 3. application/problem+json (RFC 7807)
        vi.stubGlobal(
          "fetch",
          vi.fn().mockResolvedValueOnce(
            new Response(
              JSON.stringify({
                title: "Forbidden",
                detail: "Insufficient scope for shipment dispatch",
              }),
              {
                status: 403,
                statusText: "Forbidden",
                headers: { "content-type": "application/problem+json" },
              }
            )
          )
        );
        const resProblem = await adapter.request("GET", "order");
        expect(resProblem.success).toBe(false);
        expect(resProblem.error?.code).toBe("HTTP_403");
        expect(resProblem.error?.message).toContain("Insufficient scope for shipment dispatch");

        // 4. JSON `null` with 200 OK
        vi.stubGlobal(
          "fetch",
          vi.fn().mockResolvedValueOnce(
            new Response("null", {
              status: 200,
              headers: { "content-type": "application/json" },
            })
          )
        );
        const resNull = await adapter.request("GET", "order/1");
        expect(resNull.success).toBe(true);
        expect(resNull.data).toBeNull();
      }

      // 5. RustRestAdapter error envelope missing `error.code` does not throw TypeError
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              success: false,
              data: null,
              error: { message: "Validation failed without code" },
            }),
            { status: 422, headers: { "content-type": "application/json" } }
          )
        )
      );
      const resMissingCode422 = await rust.request("POST", "order", { body: {} });
      expect(resMissingCode422.success).toBe(false);
      expect(resMissingCode422.error?.code).toBe("HTTP_422");

      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              success: false,
              data: null,
              error: { message: "Soft error without code" },
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        )
      );
      const resMissingCode200 = await rust.request("POST", "order", { body: {} });
      expect(resMissingCode200.success).toBe(false);
      expect(resMissingCode200.error?.code).toBe("RUST_ERROR");
    });
  });

  describe("BFF proxy RBAC for roles and users/new-user", () => {
    it("returns 403 FORBIDDEN when Shipper without role/user permissions accesses roles or users/new-user", async () => {
      const { sid, cookieValue } = createSessionRecord(
        {
          accessToken: `mock.2.${Date.now() + 300_000}`,
          refreshToken: "ref-2",
        },
        makeShipperProfile(2)
      );
      mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);

      try {
        const rolesReq = new NextRequest("http://localhost:3100/api/bff/proxy/roles");
        const rolesRes = await proxyGet(rolesReq, {
          params: Promise.resolve({ path: ["roles"] }),
        });
        expect(rolesRes.status).toBe(403);
        expect((await rolesRes.json()).error?.code).toBe("FORBIDDEN");

        const newUserReq = new NextRequest("http://localhost:3100/api/bff/proxy/users/new-user", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: "x@lodbod.test" }),
        });
        const newUserRes = await proxyPost(newUserReq, {
          params: Promise.resolve({ path: ["users", "new-user"] }),
        });
        expect(newUserRes.status).toBe(403);
        expect((await newUserRes.json()).error?.code).toBe("FORBIDDEN");
      } finally {
        sessionStore.delete(sid);
      }
    });
  });

  describe("UnifiedRealtimeClient acquire/release ref-counting & subscribeStatus", () => {
    it("keeps connection open while refCount > 0, closes on final release, and emits status transitions", () => {
      const instances: Array<{
        onopen: (() => void) | null;
        onclose: (() => void) | null;
        onerror: (() => void) | null;
        onmessage: ((e: { data: string }) => void) | null;
        close: ReturnType<typeof vi.fn>;
      }> = [];

      class MockWebSocket {
        onopen: (() => void) | null = null;
        onclose: (() => void) | null = null;
        onerror: (() => void) | null = null;
        onmessage: ((e: { data: string }) => void) | null = null;
        close = vi.fn(() => {
          this.onclose?.();
        });
        constructor() {
          instances.push(this);
        }
      }
      vi.stubGlobal("WebSocket", MockWebSocket);

      const client = new UnifiedRealtimeClient("rust");
      const statuses: RealtimeConnectionStatus[] = [];
      const unsubStatus = client.subscribeStatus((s) => statuses.push(s));

      expect(client.getStatus()).toBe("idle");

      const release1 = client.acquire("ws://localhost:8080/ws", "t1");
      expect(instances).toHaveLength(1);
      expect(client.getStatus()).toBe("connecting");

      instances[0].onopen?.();
      expect(client.getStatus()).toBe("connected");

      // Second consumer acquires without opening a duplicate socket
      const release2 = client.acquire("ws://localhost:8080/ws", "t1");
      expect(instances).toHaveLength(1);

      // Releasing first consumer keeps connection open
      release1();
      expect(instances[0].close).not.toHaveBeenCalled();
      expect(client.getStatus()).toBe("connected");

      // Idempotent duplicate release1() must not under-count refCount
      release1();
      expect(instances[0].close).not.toHaveBeenCalled();

      // Final consumer release closes transport and updates status
      release2();
      expect(instances[0].close).toHaveBeenCalledTimes(1);
      expect(client.getStatus()).toBe("disconnected");
      expect(statuses).toEqual(["connecting", "connected", "disconnected"]);

      unsubStatus();
    });
  });

  describe("loadDashboardData unassigned role guard", () => {
    it("returns roleCode 'UNASSIGNED' (never PLATFORM_ADMIN) when profile roles array is empty", async () => {
      const { sid, cookieValue } = createSessionRecord(
        {
          accessToken: `mock.999.${Date.now() + 300_000}`,
          refreshToken: "ref-999",
        },
        makeUnassignedProfile(999)
      );
      mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);

      try {
        const summary = await loadDashboardData();
        expect(summary).not.toBeNull();
        expect(summary?.roleCode).toBe("UNASSIGNED");
        expect(summary?.kpis).toEqual([]);
      } finally {
        sessionStore.delete(sid);
      }
    });
  });
});
