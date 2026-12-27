import { beforeEach, describe, expect, it, vi } from "vitest";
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

import { proxy } from "@/proxy";
import { GET as proxyGet, POST as proxyPost } from "@/app/api/bff/proxy/[...path]/route";
import {
  createSessionRecord,
  SESSION_COOKIE_NAME,
  sessionStore,
} from "@/core/auth/session";
import type { UserProfile } from "@/core/contracts/auth";

function makeRequest(path: string, cookieVal?: string): NextRequest {
  const headers = new Headers();
  if (cookieVal) {
    headers.set("cookie", `${SESSION_COOKIE_NAME}=${cookieVal}`);
  }
  return new NextRequest(`http://localhost:3100${path}`, { headers });
}

function makeProfile(): UserProfile {
  return {
    user: {
      userId: 77,
      firstName: "Proxy",
      lastName: "Tester",
      email: "proxy@lodbod.test",
      contactNumber: "9801000077",
      isApproved: true,
      roles: [{ roleId: 2, roleName: "Shipper", roleCode: "SHIPPER", systemDefault: 1 }],
      permissions: ["order:list"],
    },
  };
}

describe("src/proxy.ts routing & /api/bff/proxy/[...path] SSRF allowlist", () => {
  beforeEach(() => {
    mockCookieMap.clear();
    process.env.BACKEND_DRIVER = "mock";
  });

  describe("proxy routing rules", () => {
    const validFormatCookie = "abcdefghijk123456.signature1234567890";

    it("rewrites unauthenticated '/' to '/login' while keeping URL '/'", () => {
      const res = proxy(makeRequest("/"));
      expect(res.headers.get("x-middleware-rewrite")).toBe("http://localhost:3100/login");
      expect(res.headers.get("location")).toBeNull();
    });

    it("allows authenticated '/' through without rewrite or redirect", () => {
      const res = proxy(makeRequest("/", validFormatCookie));
      expect(res.headers.get("x-middleware-rewrite")).toBeNull();
      expect(res.headers.get("location")).toBeNull();
      expect(res.headers.get("x-middleware-next")).toBe("1");
    });

    it("passes '/login' and '/register' through proxy even with a cookie so verified Server Components handle redirects without a forged-cookie 307 loop", () => {
      const loginRes = proxy(makeRequest("/login", validFormatCookie));
      expect(loginRes.status).toBe(200);
      expect(loginRes.headers.get("location")).toBeNull();
      expect(loginRes.headers.get("x-middleware-next")).toBe("1");

      const regRes = proxy(makeRequest("/register?userType=shipper", validFormatCookie));
      expect(regRes.status).toBe(200);
      expect(regRes.headers.get("location")).toBeNull();
      expect(regRes.headers.get("x-middleware-next")).toBe("1");
    });

    it("allows unauthenticated public pages (/login, /register, /verifyEmail, /privacy-policy)", () => {
      for (const pubPath of ["/login", "/register", "/verifyEmail", "/privacy-policy"]) {
        const res = proxy(makeRequest(pubPath));
        expect(res.headers.get("location")).toBeNull();
        expect(res.headers.get("x-middleware-next")).toBe("1");
      }
    });

    it("redirects unauthenticated (portal) routes to /login?next=...", () => {
      const res = proxy(makeRequest("/orders?status=NEW"));
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe(
        "http://localhost:3100/login?next=%2Forders%3Fstatus%3DNEW"
      );

      const mixedCaseRes = proxy(makeRequest("/GPS-report"));
      expect(mixedCaseRes.status).toBe(307);
      expect(mixedCaseRes.headers.get("location")).toBe(
        "http://localhost:3100/login?next=%2FGPS-report"
      );
    });

    it("allows /api/, /_next/, /images/, and static asset extensions unauthenticated", () => {
      for (const path of ["/api/health", "/images/logo.png", "/Order_Template.csv"]) {
        const res = proxy(makeRequest(path));
        expect(res.headers.get("x-middleware-next")).toBe("1");
      }
    });
  });

  describe("/api/bff/proxy/[...path] SSRF allowlist & auth protection", () => {
    it("blocks traversal, protocol injection, empty paths, and non-allowlisted prefixes with 403", async () => {
      const maliciousPaths = [
        [],
        ["order", "..", "secrets"],
        ["https://169.254.169.254", "latest", "meta-data"],
        ["http://evil.com", "exfil"],
        ["internal", "env"],
        ["admin", "debug"],
      ];

      for (const segments of maliciousPaths) {
        const req = new NextRequest(
          `http://localhost:3100/api/bff/proxy/${segments.join("/")}`
        );
        const res = await proxyGet(req, { params: Promise.resolve({ path: segments }) });
        expect(res.status).toBe(403);
        const json = await res.json();
        expect(json.success).toBe(false);
        expect(json.error?.code).toBe("FORBIDDEN_PATH");
      }
    });

    it("requires authentication (401) for private allowlisted paths", async () => {
      const req = new NextRequest("http://localhost:3100/api/bff/proxy/order");
      const res = await proxyGet(req, { params: Promise.resolve({ path: ["order"] }) });
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error?.code).toBe("UNAUTHORIZED");
    });

    it("allows public allowlist paths without session cookie", async () => {
      const req = new NextRequest(
        "http://localhost:3100/api/bff/proxy/public/administrative-divisions"
      );
      const res = await proxyGet(req, {
        params: Promise.resolve({ path: ["public", "administrative-divisions"] }),
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
    });

    it("forwards authenticated allowlisted requests to the active adapter", async () => {
      const { sid, cookieValue } = createSessionRecord(
        {
          accessToken: `mock.77.${Date.now() + 300_000}`,
          refreshToken: "ref-77",
        },
        makeProfile()
      );
      mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);

      try {
        const getReq = new NextRequest("http://localhost:3100/api/bff/proxy/order?page=1&limit=5");
        const getRes = await proxyGet(getReq, { params: Promise.resolve({ path: ["order"] }) });
        expect(getRes.status).toBe(200);
        const getJson = await getRes.json();
        expect(getJson.success).toBe(true);
        expect(Array.isArray(getJson.data)).toBe(true);

        const postReq = new NextRequest("http://localhost:3100/api/bff/proxy/auth/send-code", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: "shipper@lodbod.test" }),
        });
        const postRes = await proxyPost(postReq, {
          params: Promise.resolve({ path: ["auth", "send-code"] }),
        });
        expect(postRes.status).toBe(200);
      } finally {
        sessionStore.delete(sid);
      }
    });
  });
});
