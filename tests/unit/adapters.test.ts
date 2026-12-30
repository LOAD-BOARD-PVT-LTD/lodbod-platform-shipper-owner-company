import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LegacyRestAdapter } from "@/core/adapters/legacy/legacyRestAdapter";
import { MockRestAdapter } from "@/core/adapters/mock/mockRestAdapter";
import { UnifiedRealtimeClient } from "@/core/adapters/realtime/realtimeClient";
import { RustRestAdapter } from "@/core/adapters/rust/rustRestAdapter";
import {
  createSessionRecord,
  sessionStore,
  verifySignedSidCookie,
} from "@/core/auth/session";
import type { AuthSessionPayload, UserProfile } from "@/core/contracts/auth";

function makeProfile(userId = 1): UserProfile {
  return {
    user: {
      userId,
      firstName: "Test",
      lastName: "User",
      email: `user${userId}@lodbod.test`,
      contactNumber: "9801000001",
      isApproved: true,
      roles: [{ roleId: 1, roleName: "Shipper", roleCode: "SHIPPER", systemDefault: 1 }],
      permissions: ["order:list"],
    },
  };
}

describe("Backend adapters, realtime client & compact session store", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe("MockRestAdapter", () => {
    it("authenticates known mock users and rejects invalid credentials", async () => {
      const adapter = new MockRestAdapter();

      const fedOk = await adapter.request("POST", "auth/federate", {
        body: { username: "shipper@lodbod.test" },
      });
      expect(fedOk.success).toBe(true);

      const fedMissing = await adapter.request("POST", "auth/federate", {
        body: { username: "nobody@lodbod.test" },
      });
      expect(fedMissing.success).toBe(false);
      expect(fedMissing.error?.code).toBe("USER_NOT_FOUND");

      const loginOk = await adapter.request<unknown, AuthSessionPayload>("POST", "auth/login", {
        body: { username: "shipper@lodbod.test", password: "Password123!" },
      });
      expect(loginOk.success).toBe(true);
      expect(loginOk.data?.tokens.accessToken).toMatch(/^mock\.2\./);
      expect(loginOk.data?.profile.user.roles[0]?.roleCode).toBe("SHIPPER");

      const loginBad = await adapter.request("POST", "auth/login", {
        body: { username: "shipper@lodbod.test", password: "wrong" },
      });
      expect(loginBad.success).toBe(false);
      expect(loginBad.error?.code).toBe("INVALID_CREDENTIALS");
    });

    it("returns paginated orders and role-scoped dashboard", async () => {
      const adapter = new MockRestAdapter();
      const dash = await adapter.request<{ roleCode: string }>("GET", "dashboard/shipper", {
        ctx: { accessToken: `mock.2.${Date.now() + 60_000}` },
      });
      expect(dash.success).toBe(true);
      expect((dash.data as { roleCode: string })?.roleCode).toBe("SHIPPER");

      const orders = await adapter.request<undefined, unknown[]>("GET", "order", {
        query: { page: 1, limit: 5 },
      });
      expect(orders.success).toBe(true);
      expect(Array.isArray(orders.data)).toBe(true);
      expect(orders.meta?.limit).toBe(5);
    });
  });

  describe("LegacyRestAdapter", () => {
    it("translates legacy JSON success responses and forwards query/headers/body", async () => {
      process.env.LEGACY_API_BASE_URL = "https://legacy.lodbod.test";
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: true,
            data: [{ id: 10 }],
            meta: { page: 1, total: 1 },
          }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          }
        )
      );
      vi.stubGlobal("fetch", fetchMock);

      const adapter = new LegacyRestAdapter();
      const res = await adapter.request("POST", "/order/create", {
        query: { page: 1, empty: undefined },
        body: { weight: 18 },
        ctx: { accessToken: "jwt-abc", requestId: "req-123" },
      });

      expect(res.success).toBe(true);
      expect(res.data).toEqual([{ id: 10 }]);
      expect(res.meta).toEqual({ page: 1, total: 1 });

      const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(calledUrl).toBe("https://legacy.lodbod.test/order/create?page=1");
      expect(calledInit.method).toBe("POST");
      expect((calledInit.headers as Record<string, string>).Authorization).toBe("Bearer jwt-abc");
      expect((calledInit.headers as Record<string, string>)["X-Request-Id"]).toBe("req-123");
      expect(calledInit.body).toBe(JSON.stringify({ weight: 18 }));
    });

    it("translates legacy validation/field errors and upstream failures into errEnvelope", async () => {
      process.env.LEGACY_API_BASE_URL = "https://legacy.lodbod.test";
      const fetchMock = vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: { email: "Already taken" },
          }),
          {
            status: 422,
            statusText: "Unprocessable Entity",
            headers: { "content-type": "application/json" },
          }
        )
      );
      vi.stubGlobal("fetch", fetchMock);

      const adapter = new LegacyRestAdapter();
      const res = await adapter.request("POST", "users", { body: {} });
      expect(res.success).toBe(false);
      expect(res.error?.code).toBe("HTTP_422");
      expect(res.error?.fieldErrors).toEqual({ email: "Already taken" });

      fetchMock.mockRejectedValueOnce(new Error("ECONNREFUSED"));
      const networkErr = await adapter.request("GET", "order");
      expect(networkErr.success).toBe(false);
      expect(networkErr.error?.code).toBe("UPSTREAM_UNREACHABLE");
      expect(networkErr.error?.message).toContain("ECONNREFUSED");
    });
  });

  describe("RustRestAdapter", () => {
    it("passes through ApiEnvelope from Rust API and handles network/HTTP errors", async () => {
      process.env.RUST_API_BASE_URL = "http://rust.lodbod.test:8080/api/v1";
      const fetchMock = vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: { orderId: 99 },
            error: null,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );
      vi.stubGlobal("fetch", fetchMock);

      const adapter = new RustRestAdapter();
      const ok = await adapter.request("GET", "order/99", {
        ctx: { accessToken: "rust-jwt" },
      });
      expect(ok.success).toBe(true);
      expect(ok.data).toEqual({ orderId: 99 });
      expect((fetchMock.mock.calls[0] as [string])[0]).toBe(
        "http://rust.lodbod.test:8080/api/v1/order/99"
      );

      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ unexpected: true }), {
          status: 503,
          statusText: "Service Unavailable",
          headers: { "content-type": "application/json" },
        })
      );
      const httpErr = await adapter.request("GET", "order/99");
      expect(httpErr.success).toBe(false);
      expect(httpErr.error?.code).toBe("HTTP_503");

      fetchMock.mockRejectedValueOnce(new Error("timeout"));
      const netErr = await adapter.request("GET", "order/99");
      expect(netErr.success).toBe(false);
      expect(netErr.error?.code).toBe("UPSTREAM_UNREACHABLE");
    });

    it("normalizes live Rust error envelopes with error:null and NestJS field-error maps", async () => {
      process.env.RUST_API_BASE_URL = "https://lodbodtestapi.dipinmainali.com.np";
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              success: false,
              message: "Account not found",
              error: null,
              data: null,
            }),
            { status: 404, statusText: "Not Found", headers: { "content-type": "application/json" } }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              success: false,
              message: "Invalid credentials",
              error: null,
              data: null,
            }),
            { status: 401, statusText: "Unauthorized", headers: { "content-type": "application/json" } }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              success: false,
              error: { username: "Already exists" },
              data: null,
            }),
            { status: 422, statusText: "Unprocessable Entity", headers: { "content-type": "application/json" } }
          )
        );
      vi.stubGlobal("fetch", fetchMock);

      const adapter = new RustRestAdapter();

      const notFound = await adapter.request("POST", "auth/federate", {
        body: { username: "9800000000", is_web: true },
      });
      expect(notFound.success).toBe(false);
      expect(notFound.error?.code).toBe("HTTP_404");
      expect(notFound.error?.message).toBe("Account not found");

      const badCreds = await adapter.request("POST", "auth/login", {
        body: { username: "9800000000", password: "wrong" },
      });
      expect(badCreds.success).toBe(false);
      expect(badCreds.error?.code).toBe("HTTP_401");
      expect(badCreds.error?.message).toBe("Invalid credentials");

      const fieldErr = await adapter.request("POST", "auth/shipper-signup", {
        body: { firstName: "A" },
      });
      expect(fieldErr.success).toBe(false);
      expect(fieldErr.error?.code).toBe("HTTP_422");
      expect(fieldErr.error?.message).toBe("Already exists");
      expect(fieldErr.error?.fieldErrors).toEqual({ username: "Already exists" });

      // Plain-text 422 (Axum/Serde deserialization error) is preserved; HTML 502 stays generic
      fetchMock
        .mockResolvedValueOnce(
          new Response("Failed to deserialize the JSON body into the target type: startDate: invalid format", {
            status: 422,
            statusText: "Unprocessable Entity",
            headers: { "content-type": "text/plain; charset=utf-8" },
          })
        )
        .mockResolvedValueOnce(
          new Response("<html><body>502 Bad Gateway</body></html>", {
            status: 502,
            statusText: "Bad Gateway",
            headers: { "content-type": "text/html" },
          })
        );
      const plain422 = await adapter.request("POST", "promotion/promo-code", { body: {} });
      expect(plain422.success).toBe(false);
      expect(plain422.error?.code).toBe("HTTP_422");
      expect(plain422.error?.message).toContain("startDate: invalid format");

      const html502 = await adapter.request("GET", "order");
      expect(html502.success).toBe(false);
      expect(html502.error?.code).toBe("HTTP_502");
      expect(html502.error?.message).toContain("Rust API error (502)");
    });
  });

  describe("UnifiedRealtimeClient", () => {
    it("keeps mock driver disconnected without emitting fake GPS events and isolates subscribers on rust WebSocket", () => {
      vi.useFakeTimers();
      const mockClient = new UnifiedRealtimeClient("mock");
      const mockReceived: number[] = [];
      mockClient.subscribe("device.location", (loc) => {
        mockReceived.push(loc.vehicleId);
      });
      mockClient.connect("", "");
      expect(mockClient.getStatus()).toBe("disconnected");
      vi.advanceTimersByTime(7000);
      expect(mockReceived).toHaveLength(0);
      mockClient.disconnect();

      const sockets: Array<{
        onopen: (() => void) | null;
        onmessage: ((e: { data: string }) => void) | null;
        onclose: (() => void) | null;
        close: ReturnType<typeof vi.fn>;
      }> = [];
      class FakeWs {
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
      vi.stubGlobal("WebSocket", FakeWs);

      const client = new UnifiedRealtimeClient("rust");
      const received: number[] = [];

      const unsubGood = client.subscribe("device.location", (loc) => {
        received.push(loc.vehicleId);
      });
      client.subscribe("device.location", () => {
        throw new Error("subscriber failure");
      });

      client.connect("ws://localhost:8080/ws", "tok");
      sockets[0].onopen?.();
      sockets[0].onmessage?.({
        data: JSON.stringify({ event: "device.location", payload: { vehicleId: 77 } }),
      });
      expect(received).toEqual([77]);

      unsubGood();
      sockets[0].onmessage?.({
        data: JSON.stringify({ event: "device.location", payload: { vehicleId: 88 } }),
      });
      expect(received).toEqual([77]);

      client.disconnect();
    });

    it("connects via native WebSocket in rust mode and disconnects cleanly", () => {
      const instances: Array<{
        url: string;
        onmessage: ((e: { data: string }) => void) | null;
        onclose: (() => void) | null;
        close: ReturnType<typeof vi.fn>;
      }> = [];

      class MockWebSocket {
        url: string;
        onmessage: ((e: { data: string }) => void) | null = null;
        onclose: (() => void) | null = null;
        close = vi.fn(() => {
          this.onclose?.();
        });
        constructor(url: string) {
          this.url = url;
          instances.push(this);
        }
      }
      vi.stubGlobal("WebSocket", MockWebSocket);

      const client = new UnifiedRealtimeClient("rust");
      const events: string[] = [];
      client.subscribe("payment.status", (p) => events.push(`${p.validationTraceId}:${p.status}`));

      client.connect("ws://localhost:8080/ws", "ticket-123");
      expect(instances).toHaveLength(1);
      expect(instances[0].url).toBe("ws://localhost:8080/ws?ticket=ticket-123");

      instances[0].onmessage?.({
        data: JSON.stringify({
          event: "payment.status",
          payload: { validationTraceId: "tr-1", status: "COMPLETED" },
        }),
      });
      instances[0].onmessage?.({ data: "{bad-json" });

      expect(events).toEqual(["tr-1:COMPLETED"]);

      client.disconnect();
      expect(instances[0].close).toHaveBeenCalledTimes(1);
    });
  });

  describe("Compact sid cookie & BoundedSessionStore", () => {
    it("issues a signed sid cookie strictly < 200 bytes and rejects tampering", () => {
      const { sid, cookieValue } = createSessionRecord(
        {
          accessToken: "a".repeat(1200),
          refreshToken: "r".repeat(1200),
          idToken: "i".repeat(1200),
        },
        makeProfile(42)
      );

      expect(Buffer.byteLength(cookieValue, "utf8")).toBeLessThan(200);
      expect(verifySignedSidCookie(cookieValue)).toBe(sid);
      expect(verifySignedSidCookie(`${cookieValue}tamper`)).toBeNull();
      expect(verifySignedSidCookie(`tampered.${cookieValue.split(".")[1]}`)).toBeNull();
      expect(verifySignedSidCookie("no-dot-cookie")).toBeNull();

      sessionStore.delete(sid);
    });

    it("bounds SessionStore at 10,000 entries and evicts oldest LRU entry", () => {
      const sids: string[] = [];
      const first = createSessionRecord(
        { accessToken: "t0", refreshToken: "r0" },
        makeProfile(1)
      );
      const hot = createSessionRecord(
        { accessToken: "t1", refreshToken: "r1" },
        makeProfile(2)
      );
      sids.push(first.sid, hot.sid);

      // Touch `hot` so `first` remains the oldest LRU
      expect(sessionStore.get(hot.sid)?.userId).toBe(2);

      for (let i = 0; i < 10_002; i++) {
        const created = createSessionRecord(
          { accessToken: `t-${i}`, refreshToken: `r-${i}` },
          makeProfile(100 + i)
        );
        sids.push(created.sid);
      }

      expect(sessionStore.size()).toBe(10_000);
      expect(sessionStore.get(first.sid)).toBeNull();

      for (const id of sids) {
        sessionStore.delete(id);
      }
    });
  });
});
