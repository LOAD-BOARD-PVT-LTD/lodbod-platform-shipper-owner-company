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

import { POST as federatePost } from "@/app/api/bff/auth/federate/route";
import { POST as loginPost } from "@/app/api/bff/auth/login/route";
import { POST as logoutPost } from "@/app/api/bff/auth/logout/route";
import { POST as refreshPost } from "@/app/api/bff/auth/refresh/route";
import { GET as sessionGet } from "@/app/api/bff/auth/session/route";
import { POST as verifyOtpPost } from "@/app/api/bff/auth/verify-otp/route";
import { loadBootstrapData } from "@/core/auth/loadBootstrap";
import { loadDashboardData } from "@/core/auth/loadDashboard";
import { SESSION_COOKIE_NAME, sessionStore, verifySignedSidCookie } from "@/core/auth/session";

function makeFakeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode(payload)}.signature`;
}

describe("Live Rust API BFF auth flow", () => {
  const origDriver = process.env.BACKEND_DRIVER;
  const origBase = process.env.RUST_API_BASE_URL;

  beforeEach(() => {
    mockCookieMap.clear();
    process.env.BACKEND_DRIVER = "rust";
    process.env.RUST_API_BASE_URL = "https://lodbodtestapi.dipinmainali.com.np";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (origDriver === undefined) delete process.env.BACKEND_DRIVER;
    else process.env.BACKEND_DRIVER = origDriver;
    if (origBase === undefined) delete process.env.RUST_API_BASE_URL;
    else process.env.RUST_API_BASE_URL = origBase;
  });

  it("normalizes federate responses that return contactNumber without username", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          message: "ok",
          error: null,
          data: {
            contactNumber: "9801000001",
            loginMethod: "PASSWORD",
            emailVerified: true,
            isVerified: true,
            cancelledOrders: 0,
            blockedUntil: null,
          },
        }),
        { status: 201, headers: { "content-type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost:3100/api/bff/auth/federate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "9801000001" }),
    });
    const res = await federatePost(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.username).toBe("9801000001");
    expect(json.data.contactNumber).toBe("9801000001");
    expect(json.data.loginMethod).toBe("PASSWORD");
  });

  it("returns 404 with upstream message when federate reports Account not found", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: false,
          message: "Account not found",
          error: null,
          data: null,
        }),
        { status: 404, headers: { "content-type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost:3100/api/bff/auth/federate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "9800000000" }),
    });
    const res = await federatePost(req);
    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.error?.message).toBe("Account not found");
  });

  it("logs in against Rust API, strips rememberMe, normalizes flat profile, sets cookie, hydrates session/bootstrap/dashboard, refreshes, and logs out", async () => {
    const accessToken = makeFakeJwt({
      sub: "42",
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    const refreshToken = makeFakeJwt({
      sub: "42",
      exp: Math.floor(Date.now() / 1000) + 86400,
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/auth/login")) {
        const sentBody = JSON.parse(String(init?.body ?? "{}"));
        expect(sentBody).toEqual({ username: "9801000001", password: "Password123!" });
        expect("rememberMe" in sentBody).toBe(false);
        return new Response(
          JSON.stringify({
            success: true,
            message: "Login successful",
            error: null,
            data: {
              accessToken,
              refreshToken,
              expiresInSeconds: 3600,
            },
          }),
          { status: 201, headers: { "content-type": "application/json" } }
        );
      }
      if (url.endsWith("/auth/profile")) {
        // Flat user object with role-level permissions
        return new Response(
          JSON.stringify({
            success: true,
            error: null,
            data: {
              userId: 42,
              firstName: "Aarav",
              lastName: "Shrestha",
              email: "aarav@lodbod.test",
              contactNumber: "9801000001",
              accountStatus: "APPROVED",
              roles: [
                {
                  roleId: 1,
                  roleName: "Platform Admin",
                  roleCode: "PLATFORM_ADMIN",
                  permissions: ["order:list_all", "profile:detail"],
                },
              ],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("/notification/v2")) {
        return new Response(
          JSON.stringify({ success: true, error: null, data: { items: [], unreadCount: 2 } }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("/vehicle?")) {
        return new Response(
          JSON.stringify({ success: true, error: null, data: [] }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.endsWith("/dashboard/platform-admin")) {
        // Partial Rust dashboard payload without ongoingTrips or chartSeries
        return new Response(
          JSON.stringify({
            success: true,
            error: null,
            data: { kpis: [{ key: "orders", label: "Orders", value: 5 }] },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.endsWith("/auth/refresh")) {
        const refreshed = makeFakeJwt({
          sub: "42",
          exp: Math.floor(Date.now() / 1000) + 7200,
        });
        return new Response(
          JSON.stringify({
            success: true,
            error: null,
            data: { accessToken: refreshed, refreshToken },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.endsWith("/auth/logout")) {
        return new Response(
          JSON.stringify({ success: true, error: null, data: { loggedOut: true } }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ success: false, error: null, data: null }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const loginRes = await loginPost(
      new NextRequest("http://localhost:3100/api/bff/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: "9801000001",
          password: "Password123!",
          rememberMe: false,
        }),
      })
    );
    expect(loginRes.status).toBe(200);
    const loginJson = await loginRes.json();
    expect(loginJson.data.profile.user.userId).toBe(42);
    expect(loginJson.data.profile.user.roles[0].roleCode).toBe("PLATFORM_ADMIN");
    expect(loginJson.data.profile.user.permissions).toContain("order:list_all");

    const cookieVal = mockCookieMap.get(SESSION_COOKIE_NAME);
    expect(cookieVal).toBeTruthy();

    const sessionRes = await sessionGet();
    expect(sessionRes.status).toBe(200);
    const sessionJson = await sessionRes.json();
    expect(sessionJson.data.authenticated).toBe(true);

    const bootstrap = await loadBootstrapData();
    expect(bootstrap).not.toBeNull();
    expect(bootstrap?.userProfile.user.userId).toBe(42);
    expect(bootstrap?.unreadNotifications).toBe(2);

    const dashboard = await loadDashboardData();
    expect(dashboard).not.toBeNull();
    expect(dashboard?.ongoingTrips).toEqual([]);
    expect(dashboard?.chartSeries.labels).toEqual([]);
    expect(dashboard?.kpis).toHaveLength(1);

    // Expire token to verify single-flight refresh works on /refresh
    const sid = verifySignedSidCookie(cookieVal);
    expect(sid).toBeTruthy();
    if (sid) {
      sessionStore.updateTokens(sid, {
        accessToken: makeFakeJwt({ sub: "42", exp: Math.floor(Date.now() / 1000) - 60 }),
      });
    }
    const refreshRes = await refreshPost();
    expect(refreshRes.status).toBe(200);

    const logoutRes = await logoutPost();
    expect(logoutRes.status).toBe(200);
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith("/auth/logout"))).toBe(true);
    expect(mockCookieMap.get(SESSION_COOKIE_NAME)).toBeUndefined();
  });

  it("sends Postman-exact payloads for verify-otp LOGIN and FORGOT_PASSWORD", async () => {
    const accessToken = makeFakeJwt({
      sub: "7",
      roles: [{ roleId: 2, roleName: "Shipper", roleCode: "SHIPPER" }],
      permissions: ["order:list"],
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const sentBody = JSON.parse(String(init?.body ?? "{}"));
      if (url.endsWith("/auth/verify-code")) {
        expect(sentBody).toEqual({
          contactNumber: "9801000007",
          verificationCode: "123456",
        });
        return new Response(
          JSON.stringify({ success: true, error: null, data: { accessToken, refreshToken: "r" } }),
          { status: 201, headers: { "content-type": "application/json" } }
        );
      }
      if (url.endsWith("/auth/verify-reset-password")) {
        expect(sentBody).toEqual({
          username: "9801000007",
          verificationCode: "654321",
        });
        return new Response(
          JSON.stringify({ success: true, error: null, data: { accessToken: "reset-tok" } }),
          { status: 201, headers: { "content-type": "application/json" } }
        );
      }
      if (url.endsWith("/auth/profile")) {
        return new Response(
          JSON.stringify({ success: false, message: "Forbidden", error: null, data: null }),
          { status: 403, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ success: false, error: null, data: null }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    // LOGIN OTP falls back to JWT claims when /auth/profile returns 403
    const loginOtpRes = await verifyOtpPost(
      new NextRequest("http://localhost:3100/api/bff/auth/verify-otp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "9801000007", otp: "123456", purpose: "LOGIN" }),
      })
    );
    expect(loginOtpRes.status).toBe(200);
    const loginOtpJson = await loginOtpRes.json();
    expect(loginOtpJson.data.profile.user.userId).toBe(7);
    expect(loginOtpJson.data.profile.user.roles[0].roleCode).toBe("SHIPPER");

    // FORGOT_PASSWORD preserves resetToken even when profile cannot be fetched
    const forgotRes = await verifyOtpPost(
      new NextRequest("http://localhost:3100/api/bff/auth/verify-otp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: "9801000007",
          otp: "654321",
          purpose: "FORGOT_PASSWORD",
        }),
      })
    );
    expect(forgotRes.status).toBe(200);
    const forgotJson = await forgotRes.json();
    expect(forgotJson.data.verified).toBe(true);
    expect(forgotJson.data.resetToken).toBe("reset-tok");
  });
});
