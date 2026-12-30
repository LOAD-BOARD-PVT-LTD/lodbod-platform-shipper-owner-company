import fs from "node:fs";
import path from "node:path";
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

import {
  DELETE as proxyDelete,
  GET as proxyGet,
  PATCH as proxyPatch,
  POST as proxyPost,
  PUT as proxyPut,
} from "@/app/api/bff/proxy/[...path]/route";
import { GET as healthGet } from "@/app/api/health/route";
import { getActiveBackendDriver, getRestAdapter } from "@/core/adapters/factory";
import { LegacyRestAdapter } from "@/core/adapters/legacy/legacyRestAdapter";
import { MockRestAdapter } from "@/core/adapters/mock/mockRestAdapter";
import { RustRestAdapter } from "@/core/adapters/rust/rustRestAdapter";
import {
  createSessionRecord,
  SESSION_COOKIE_NAME,
  sessionStore,
} from "@/core/auth/session";
import type { RoleCode, UserProfile } from "@/core/contracts/auth";
import {
  isAllowedPostmanEndpoint,
  isPublicPostmanEndpoint,
  POSTMAN_BASE_URL,
  POSTMAN_ENDPOINTS,
  POSTMAN_TOP_LEVEL_SEGMENTS,
} from "@/core/contracts/postmanRegistry";
import {
  ALL_POSTMAN_ROUTES,
  buildPostmanPath,
  invokePostmanRoute,
  WEBHOOK_ROUTES,
} from "@/core/contracts/postmanRoutes";
import {
  bffFetch,
  bffProxy,
  registerUnauthorizedHandler,
} from "@/features/shared/utils/bffClient";

function makeProfile(
  permissions: string[],
  roleCode: RoleCode = "SHIPPER",
  userId = 77
): UserProfile {
  return {
    user: {
      userId,
      firstName: "Proxy",
      lastName: "Tester",
      email: "proxy@lodbod.test",
      contactNumber: "9801000077",
      isApproved: true,
      roles: [{ roleId: 2, roleName: roleCode, roleCode, systemDefault: 1 }],
      permissions,
    },
  };
}

interface PostmanItem {
  name?: string;
  item?: PostmanItem[];
  request?: {
    method?: string;
    auth?: { type?: string };
    url?: { path?: string[] };
  };
}

function collectPostmanCollectionRoutes(): Set<string> {
  const raw = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "Lodbod_Rust_API.postman_collection.json"), "utf8")
  ) as { item?: PostmanItem[] };

  const routes = new Set<string>();
  const walk = (items: PostmanItem[] = []) => {
    for (const item of items) {
      if (Array.isArray(item.item)) {
        walk(item.item);
        continue;
      }
      if (!item.request) continue;
      const method = String(item.request.method || "GET").toUpperCase();
      const rawPath = item.request.url?.path ?? [];
      const segs: string[] = [];
      for (const rawSeg of rawPath) {
        const s = String(rawSeg);
        if (s.includes("{*") || s === "*") {
          segs.push("*");
          break;
        }
        if ((s.startsWith("{{") && s.endsWith("}}")) || s.startsWith(":")) {
          segs.push(":param");
        } else {
          segs.push(s);
        }
      }
      const patternRaw = segs.join("/");
      const pattern = patternRaw === "media/files/:param" ? "media/files/*" : patternRaw;
      routes.add(`${method} ${pattern}`);
    }
  };
  walk(raw.item);
  return routes;
}

const ENV_SNAPSHOT = { ...process.env };
const createdSids: string[] = [];

function authCookie(permissions: string[], roleCode: RoleCode = "SHIPPER", userId = 77) {
  const { sid, cookieValue } = createSessionRecord(
    {
      accessToken: `mock.${userId}.${Date.now() + 300_000}`,
      refreshToken: `mock_refresh.${userId}.${Date.now() + 600_000}`,
    },
    makeProfile(permissions, roleCode, userId)
  );
  createdSids.push(sid);
  mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);
  return sid;
}

describe("Domain 2 — BFF Proxy, Postman Registry (472 Routes), Security & Adapters", () => {
  let mockStateSnapshot: unknown;

  beforeEach(() => {
    mockCookieMap.clear();
    createdSids.length = 0;
    const g = globalThis as Record<string, unknown>;
    mockStateSnapshot = g.__lodbodMockState
      ? structuredClone(g.__lodbodMockState)
      : undefined;
    process.env = { ...ENV_SNAPSHOT };
    process.env.SESSION_COOKIE_SECRET = "test-only-synthetic-session-secret-32chars";
    process.env.BACKEND_DRIVER = "mock";
    registerUnauthorizedHandler(null);
  });

  afterEach(() => {
    for (const sid of createdSids) {
      sessionStore.delete(sid);
    }
    createdSids.length = 0;
    const g = globalThis as Record<string, unknown>;
    if (mockStateSnapshot === undefined) {
      delete g.__lodbodMockState;
    } else {
      g.__lodbodMockState = mockStateSnapshot;
    }
    registerUnauthorizedHandler(null);
    process.env = { ...ENV_SNAPSHOT };
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("Postman route registry & route invocation contract (472 routes)", () => {
    it("matches Lodbod_Rust_API.postman_collection.json 1:1 (431 non-webhook + 41 webhook = 472) with POSTMAN_BASE_URL", () => {
      expect(POSTMAN_BASE_URL).toBe("http://127.0.0.1:3100");
      const collectionKeys = collectPostmanCollectionRoutes();
      expect(collectionKeys.size).toBe(472);
      expect(POSTMAN_ENDPOINTS).toHaveLength(472);
      expect(ALL_POSTMAN_ROUTES).toHaveLength(472);

      const nonWebhooks = POSTMAN_ENDPOINTS.filter((e) => !e.isWebhook);
      const webhooks = POSTMAN_ENDPOINTS.filter((e) => e.isWebhook);
      expect(nonWebhooks).toHaveLength(431);
      expect(webhooks).toHaveLength(41);
      expect(WEBHOOK_ROUTES).toHaveLength(41);

      const registryKeys = new Set(POSTMAN_ENDPOINTS.map((e) => `${e.method} ${e.pattern}`));
      const routeCatalogKeys = new Set(ALL_POSTMAN_ROUTES.map((e) => `${e.method} ${e.pattern}`));
      expect(registryKeys).toEqual(collectionKeys);
      expect(routeCatalogKeys).toEqual(collectionKeys);

      const expectedTopLevel = [
        ...new Set(nonWebhooks.map((e) => e.pattern.split("/")[0]).filter(Boolean)),
      ].sort();
      expect([...POSTMAN_TOP_LEVEL_SEGMENTS]).toEqual(expectedTopLevel);
    });

    it("validates every route via isAllowedPostmanEndpoint & isPublicPostmanEndpoint and blocks webhooks by default", () => {
      for (const entry of POSTMAN_ENDPOINTS) {
        const concrete = buildPostmanPath(
          entry.pattern,
          entry.pattern.includes("*") ? { path: "folder/file.png" } : ["11", "22", "33"]
        );

        if (entry.isWebhook) {
          expect(isAllowedPostmanEndpoint(entry.method, concrete)).toBe(false);
          expect(
            isAllowedPostmanEndpoint(entry.method, concrete, { allowWebhooks: true })
          ).toBe(true);
          expect(isPublicPostmanEndpoint(entry.method, concrete)).toBe(false);
        } else {
          expect(isAllowedPostmanEndpoint(entry.method, `/${concrete}?foo=bar`)).toBe(true);
          expect(isPublicPostmanEndpoint(entry.method, concrete)).toBe(entry.auth === "noauth");
        }
      }

      expect(isAllowedPostmanEndpoint("GET", "")).toBe(false);
      expect(isAllowedPostmanEndpoint("GET", "/")).toBe(false);
      expect(isAllowedPostmanEndpoint("GET", "media/files")).toBe(true); // wildcard prefix
      expect(isPublicPostmanEndpoint("GET", "")).toBe(false);
    });

    it("buildPostmanPath resolves positional, named, and wildcard params and throws on missing required params", () => {
      expect(buildPostmanPath("order/:param/specification", [42])).toBe("order/42/specification");
      expect(buildPostmanPath("order/:param", ["a/b c"])).toBe("order/a%2Fb%20c");
      expect(buildPostmanPath("order/:param", { orderId: 99 })).toBe("order/99");
      expect(buildPostmanPath("media/files/*", ["docs", "img.png"])).toBe("media/files/docs/img.png");
      expect(buildPostmanPath("media/files/*", { path: "/nested/doc.pdf/" })).toBe(
        "media/files/nested/doc.pdf"
      );
      expect(buildPostmanPath("media/files/*")).toBe("media/files");

      expect(() => buildPostmanPath("order/:param", [])).toThrow(/Missing positional/);
      expect(() => buildPostmanPath("order/:param", {})).toThrow(/Missing named/);
      expect(() => buildPostmanPath("order/:param")).toThrow(/Missing path params/);
    });

    it("invokePostmanRoute rejects webhooks and delegates regular routes through bffProxy", async () => {
      expect(() => invokePostmanRoute(WEBHOOK_ROUTES[0])).toThrow(/cannot be invoked/i);

      const fetchMock = vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { id: 55 }, error: null }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );
      vi.stubGlobal("fetch", fetchMock);

      const res = await invokePostmanRoute<{ id: number }>(
        { method: "GET", pattern: "order/:param", isWebhook: false },
        { params: [55], query: { expand: true } }
      );
      expect(res.success).toBe(true);
      expect(res.data).toEqual({ id: 55 });
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/bff/proxy/order/55?expand=true",
        expect.objectContaining({ method: "GET" })
      );
    });
  });

  describe("/api/bff/proxy/[...path] — SSRF, traversal, auth, RBAC, 5 MB limit & passthrough", () => {
    it("blocks multi-round URL-encoded traversal, slashes, control chars, colons, ?, #, and :// with 403 FORBIDDEN_PATH", async () => {
      const maliciousSegments: string[][] = [
        [],
        ["."],
        ["order", ".."],
        ["order", "%2e%2e", "users"],
        ["order", "%252e%252e", "users"],
        ["order", "%25252e%25252e", "users"], // 3+ rounds
        ["order", "a%2fb"],
        ["order", "a%252fb"],
        ["order", "a%5cb"],
        ["order%3fadmin=1"],
        ["order%23hash"],
        ["order%3a8080"],
        ["order", "bad%00byte"],
        ["order", "bad%0aline"],
        ["order", "bad%1fctrl"],
        ["order", "bad%7fdel"],
        ["order", "%E0%A4%A"], // invalid percent encoding
        ["http://169.254.169.254", "latest"],
        ["not-allowlisted", "path"],
      ];

      for (const segs of maliciousSegments) {
        const req = new NextRequest("http://localhost:3100/api/bff/proxy/test");
        const res = await proxyGet(req, { params: Promise.resolve({ path: segs }) });
        expect(res.status, `Expected 403 for ${JSON.stringify(segs)}`).toBe(403);
        const json = await res.json();
        expect(json.error?.code).toBe("FORBIDDEN_PATH");
      }
    });

    it("enforces TRANSITIONAL_PUBLIC_PATHS vs 401 auth on bearer-protected routes", async () => {
      // Transitional paths bypass BFF 401 so transitional token flows reach upstream
      for (const tPath of [
        ["auth", "agree-terms"],
        ["auth", "user-tc-agree"],
      ]) {
        const req = new NextRequest(`http://localhost:3100/api/bff/proxy/${tPath.join("/")}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ agreed: true }),
        });
        const res = await proxyPost(req, { params: Promise.resolve({ path: tPath }) });
        expect(res.status).not.toBe(401);
        expect(res.status).not.toBe(403);
      }

      // Bearer-protected route returns 401 when unauthenticated
      const privReq = new NextRequest("http://localhost:3100/api/bff/proxy/users/profile");
      const privRes = await proxyGet(privReq, {
        params: Promise.resolve({ path: ["users", "profile"] }),
      });
      expect(privRes.status).toBe(401);
      expect((await privRes.json()).error?.code).toBe("UNAUTHORIZED");
    });

    it("enforces method-aware RBAC 403 on roles*, users/new-user*, users/platform-admin*, and audit/report*", async () => {
      // Shipper with only order:list should get 403 FORBIDDEN on every sensitive endpoint & method
      authCookie(["order:list"], "SHIPPER", 2);

      const deniedChecks: Array<{
        handler: typeof proxyGet;
        method: string;
        segs: string[];
      }> = [
        { handler: proxyGet, method: "GET", segs: ["roles"] },
        { handler: proxyPost, method: "POST", segs: ["roles"] },
        { handler: proxyPut, method: "PUT", segs: ["roles", "5"] },
        { handler: proxyDelete, method: "DELETE", segs: ["roles", "5"] },
        { handler: proxyGet, method: "GET", segs: ["users", "new-user"] },
        { handler: proxyPost, method: "POST", segs: ["users", "new-user"] },
        { handler: proxyPut, method: "PUT", segs: ["users", "new-user", "5"] },
        { handler: proxyDelete, method: "DELETE", segs: ["users", "new-user", "5"] },
        { handler: proxyGet, method: "GET", segs: ["users", "platform-admins"] },
        { handler: proxyPost, method: "POST", segs: ["users", "platform-admin"] },
        { handler: proxyGet, method: "GET", segs: ["users", "platform-admin", "5"] },
        { handler: proxyPut, method: "PUT", segs: ["users", "platform-admin", "5"] },
        { handler: proxyDelete, method: "DELETE", segs: ["users", "platform-admin", "5"] },
        { handler: proxyGet, method: "GET", segs: ["audit", "report"] },
        { handler: proxyGet, method: "GET", segs: ["audit", "report", "12"] },
      ];

      for (const check of deniedChecks) {
        const req = new NextRequest(
          `http://localhost:3100/api/bff/proxy/${check.segs.join("/")}`,
          {
            method: check.method,
            headers: { "content-type": "application/json" },
            body: check.method === "GET" ? undefined : JSON.stringify({}),
          }
        );
        const res = await check.handler(req, {
          params: Promise.resolve({ path: check.segs }),
        });
        expect(res.status, `Expected 403 for ${check.method} /${check.segs.join("/")}`).toBe(403);
        expect((await res.json()).error?.code).toBe("FORBIDDEN");
      }

      // Now authenticate with explicit Rust + legacy permissions and verify non-403 pass-through
      mockCookieMap.clear();
      authCookie(
        [
          "role:list",
          "role:create",
          "role:update",
          "role:delete",
          "user:list_all",
          "user:create",
          "user:update",
          "user:delete",
          "audit_report:list_all",
          "audit_report:detail",
        ],
        "PLATFORM_ADMIN",
        1
      );

      const allowedRoles = await proxyGet(
        new NextRequest("http://localhost:3100/api/bff/proxy/roles"),
        { params: Promise.resolve({ path: ["roles"] }) }
      );
      expect(allowedRoles.status).toBe(200);

      const allowedAudit = await proxyGet(
        new NextRequest("http://localhost:3100/api/bff/proxy/audit/report"),
        { params: Promise.resolve({ path: ["audit", "report"] }) }
      );
      expect(allowedAudit.status).toBe(200);
    });

    it("enforces 5 MB multipart upload cap (header & streamed) and parses multipart metadata in mock mode", async () => {
      authCookie(["order:create", "order:list"], "SHIPPER", 2);

      // Over 5MB via content-length
      const overHeader = new NextRequest("http://localhost:3100/api/bff/proxy/media/upload", {
        method: "POST",
        headers: {
          "content-type": "multipart/form-data; boundary=----b",
          "content-length": String(5 * 1024 * 1024 + 1),
        },
        body: "tiny",
      });
      expect(
        (await proxyPost(overHeader, { params: Promise.resolve({ path: ["media", "upload"] }) })).status
      ).toBe(413);

      // Over 5MB via streamed body without content-length
      const overStream = new NextRequest("http://localhost:3100/api/bff/proxy/media/upload", {
        method: "POST",
        headers: { "content-type": "multipart/form-data; boundary=----b" },
        body: new Uint8Array(5 * 1024 * 1024 + 10),
      });
      expect(
        (await proxyPost(overStream, { params: Promise.resolve({ path: ["media", "upload"] }) })).status
      ).toBe(413);

      // Valid small multipart upload in mock mode
      const form = new FormData();
      form.append("file", new Blob(["hello"], { type: "text/plain" }), "note.txt");
      const validReq = new NextRequest("http://localhost:3100/api/bff/proxy/media/upload", {
        method: "POST",
        body: form,
      });
      const validRes = await proxyPost(validReq, {
        params: Promise.resolve({ path: ["media", "upload"] }),
      });
      expect(validRes.status).toBe(200);
      expect((await validRes.json()).success).toBe(true);
    });

    it("streams binary & multipart responses directly in rust mode and preserves upstream headers/statuses", async () => {
      process.env.BACKEND_DRIVER = "rust";
      process.env.RUST_API_BASE_URL = "http://127.0.0.1:3100";
      authCookie(["payment_commission:detail", "order:list"], "SHIPPER", 2);

      const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(pngBytes, {
            status: 200,
            headers: {
              "content-type": "image/png",
              "content-disposition": 'inline; filename="truck.png"',
            },
          })
        )
        .mockResolvedValueOnce(
          new Response("%PDF-1.4", {
            status: 200,
            headers: {
              "content-type": "application/pdf",
              "content-disposition": 'attachment; filename="invoice-9.pdf"',
            },
          })
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ success: true, data: { uploaded: true } }), {
            status: 201,
            headers: { "content-type": "application/json" },
          })
        )
        .mockRejectedValueOnce(new Error("stream reset"));

      vi.stubGlobal("fetch", fetchMock);

      // 1. media/images/:param binary passthrough
      const imgRes = await proxyGet(
        new NextRequest("http://localhost:3100/api/bff/proxy/media/images/truck.png?w=200"),
        { params: Promise.resolve({ path: ["media", "images", "truck.png"] }) }
      );
      expect(imgRes.status).toBe(200);
      expect(imgRes.headers.get("content-type")).toBe("image/png");
      expect(imgRes.headers.get("content-disposition")).toBe('inline; filename="truck.png"');
      expect(new Uint8Array(await imgRes.arrayBuffer())).toEqual(pngBytes);

      // 2. proforma-invoice binary passthrough with Authorization header
      const pdfRes = await proxyGet(
        new NextRequest("http://localhost:3100/api/bff/proxy/payment/proforma-invoice/9"),
        { params: Promise.resolve({ path: ["payment", "proforma-invoice", "9"] }) }
      );
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers.get("content-type")).toBe("application/pdf");
      const [, pdfInit] = fetchMock.mock.calls[1] as [string, RequestInit];
      expect((pdfInit.headers as Headers).get("Authorization")).toMatch(/^Bearer mock\.2\./);

      // 3. Multipart upload passthrough in rust mode
      const form = new FormData();
      form.append("file", new Blob(["abc"], { type: "text/plain" }), "doc.txt");
      const upRes = await proxyPost(
        new NextRequest("http://localhost:3100/api/bff/proxy/media/upload", {
          method: "POST",
          body: form,
        }),
        { params: Promise.resolve({ path: ["media", "upload"] }) }
      );
      expect(upRes.status).toBe(201);

      // 4. Stream network failure returns 502 UPSTREAM_UNREACHABLE
      const errRes = await proxyGet(
        new NextRequest("http://localhost:3100/api/bff/proxy/media/images/broken.png"),
        { params: Promise.resolve({ path: ["media", "images", "broken.png"] }) }
      );
      expect(errRes.status).toBe(502);
      expect((await errRes.json()).error?.code).toBe("UPSTREAM_UNREACHABLE");
    });

    it("preserves upstream HTTP status codes 401, 403, 404, 413, 422, 429, 502", async () => {
      process.env.BACKEND_DRIVER = "rust";
      process.env.RUST_API_BASE_URL = "http://127.0.0.1:3100";
      authCookie(["order:list"], "SHIPPER", 2);

      for (const status of [401, 403, 404, 413, 422, 429, 502]) {
        vi.stubGlobal(
          "fetch",
          vi.fn().mockResolvedValueOnce(
            new Response(
              JSON.stringify({
                success: false,
                data: null,
                error: { message: `Upstream ${status}` },
              }),
              { status, headers: { "content-type": "application/json" } }
            )
          )
        );
        const res = await proxyGet(
          new NextRequest("http://localhost:3100/api/bff/proxy/order"),
          { params: Promise.resolve({ path: ["order"] }) }
        );
        expect(res.status).toBe(status);
      }

      // PATCH is not defined in Postman registry and must fail closed with 403 CONTRACT_VIOLATION
      const patchRes = await proxyPatch(
        new NextRequest("http://localhost:3100/api/bff/proxy/order/1", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ status: "CANCELLED" }),
        }),
        { params: Promise.resolve({ path: ["order", "1"] }) }
      );
      expect(patchRes.status).toBe(403);
      expect((await patchRes.json()).error?.code).toBe("CONTRACT_VIOLATION");
    });
  });

  describe("Factory, RustRestAdapter, LegacyRestAdapter, MockRestAdapter, Health & bffClient", () => {
    it("getActiveBackendDriver & getRestAdapter default to rust and block mock in production", () => {
      delete process.env.BACKEND_DRIVER;
      expect(getActiveBackendDriver()).toBe("rust");
      expect(getRestAdapter().driver).toBe("rust");

      process.env.BACKEND_DRIVER = "  RUST ";
      expect(getActiveBackendDriver()).toBe("rust");
      expect(getRestAdapter().driver).toBe("rust");

      process.env.BACKEND_DRIVER = "legacy";
      expect(getActiveBackendDriver()).toBe("legacy");
      expect(getRestAdapter().driver).toBe("legacy");

      process.env.BACKEND_DRIVER = "unknown-driver";
      expect(getActiveBackendDriver()).toBe("rust");
      expect(getRestAdapter("rust").driver).toBe("rust");

      process.env.BACKEND_DRIVER = "mock";
      expect(getActiveBackendDriver()).toBe("mock");
      expect(getRestAdapter("mock").driver).toBe("mock");

      vi.stubEnv("NODE_ENV", "production");
      expect(getActiveBackendDriver()).toBe("rust");
      expect(() => getRestAdapter("mock")).toThrow(/disabled in production/i);
      vi.unstubAllEnvs();
    });

    it("RustRestAdapter enforces Postman allowlist, normalizes all error shapes, and unwraps statusCode envelopes", async () => {
      process.env.RUST_API_BASE_URL = "http://127.0.0.1:3100";
      const adapter = new RustRestAdapter();
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);

      // Non-Postman route blocked without fetch
      const violation = await adapter.request("GET", "not/in/postman");
      expect(violation.success).toBe(false);
      expect(violation.error?.code).toBe("CONTRACT_VIOLATION");
      expect(fetchMock).not.toHaveBeenCalled();

      // Explicit lowercase authorization header preserved on auth/refresh
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ statusCode: 200, data: { accessToken: "new-t" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );
      const unwrapped = await adapter.request("GET", "auth/refresh", {
        headers: { authorization: "Bearer explicit-ref" },
        ctx: { accessToken: "expired-acc", requestId: "req-9" },
      });
      expect(unwrapped.success).toBe(true);
      expect(unwrapped.data).toEqual({ accessToken: "new-t" });
      const [, reqInit] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect((reqInit.headers as Record<string, string>).authorization).toBe("Bearer explicit-ref");
      expect((reqInit.headers as Record<string, string>).Authorization).toBeUndefined();
      expect((reqInit.headers as Record<string, string>)["X-Request-Id"]).toBe("req-9");

      // String error, array error, retryAfterSeconds, fieldErrors, RFC7807, plain-text 422, HTML 502
      fetchMock
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ success: false, data: null, error: "String failure" }), {
            status: 400,
            headers: { "content-type": "application/json" },
          })
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ success: false, data: null, error: ["err1", "err2"] }),
            { status: 422, headers: { "content-type": "application/json" } }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              success: false,
              data: null,
              error: {
                code: "RATE_LIMIT",
                message: "Slow down",
                retryAfterSeconds: 45,
                fieldErrors: { otp: 6 },
              },
            }),
            { status: 429, headers: { "content-type": "application/json" } }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              success: false,
              data: null,
              error: { password: "Too weak" },
            }),
            { status: 422, headers: { "content-type": "application/json" } }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ title: "Conflict", detail: "Duplicate record" }),
            { status: 409, headers: { "content-type": "application/problem+json" } }
          )
        )
        .mockResolvedValueOnce(
          new Response("Invalid JSON payload near line 1", {
            status: 422,
            headers: { "content-type": "text/plain" },
          })
        )
        .mockResolvedValueOnce(
          new Response("<html><body>502 Bad Gateway</body></html>", {
            status: 502,
            statusText: "Bad Gateway",
            headers: { "content-type": "text/html" },
          })
        );

      const eStr = await adapter.request("GET", "order");
      expect(eStr.error?.message).toBe("String failure");

      const eArr = await adapter.request("GET", "order");
      expect(eArr.error?.message).toBe("err1, err2");

      const eRetry = await adapter.request("GET", "order");
      expect(eRetry.error?.code).toBe("HTTP_429");
      expect(eRetry.error?.retryAfterSeconds).toBe(45);
      expect(eRetry.error?.fieldErrors).toEqual({ otp: "6" });

      const eNest = await adapter.request("POST", "auth/login", { body: {} });
      expect(eNest.error?.message).toBe("Too weak");
      expect(eNest.error?.fieldErrors).toEqual({ password: "Too weak" });

      const eRfc = await adapter.request("POST", "order", { body: {} });
      expect(eRfc.error?.code).toBe("HTTP_409");
      expect(eRfc.error?.message).toBe("Duplicate record");

      const ePlain = await adapter.request("POST", "order", { body: {} });
      expect(ePlain.error?.code).toBe("HTTP_422");
      expect(ePlain.error?.message).toContain("Invalid JSON payload");

      const eHtml = await adapter.request("GET", "order");
      expect(eHtml.error?.code).toBe("HTTP_502");
      expect(eHtml.error?.message).toContain("Rust API error (502)");
    });

    it("LegacyRestAdapter handles unsafe paths, malformed JSON, and plain responses", async () => {
      process.env.LEGACY_API_BASE_URL = "https://legacy.lodbod.test";
      const adapter = new LegacyRestAdapter();
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);

      const badPath = await adapter.request("GET", "order/..%2fsecret");
      expect(badPath.success).toBe(false);
      expect(badPath.error?.code).toBe("VALIDATION_ERROR");
      expect(fetchMock).not.toHaveBeenCalled();

      fetchMock
        .mockResolvedValueOnce(
          new Response("{broken-json", {
            status: 500,
            headers: { "content-type": "application/json" },
          })
        )
        .mockResolvedValueOnce(
          new Response("plain text ok", {
            status: 200,
            headers: { "content-type": "text/plain" },
          })
        );

      const badJsonErr = await adapter.request("GET", "order");
      expect(badJsonErr.success).toBe(false);
      expect(badJsonErr.error?.code).toBe("HTTP_500");

      const plainOk = await adapter.request("GET", "healthz");
      expect(plainOk.success).toBe(true);
      expect(plainOk.data).toBe("plain text ok");
    });

    it("MockRestAdapter enforces pagination cap (limit <= 100) and isolated mock state", async () => {
      const adapter = new MockRestAdapter();
      const res = await adapter.request<undefined, unknown[]>("GET", "order", {
        query: { page: -5, limit: 5000 },
      });
      expect(res.success).toBe(true);
      expect(res.meta?.page).toBe(1);
      expect(res.meta?.limit).toBe(100);
    });

    it("/api/health reports active backend driver and ISO timestamp", async () => {
      process.env.BACKEND_DRIVER = "rust";
      const res = await healthGet();
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.status).toBe("ok");
      expect(json.service).toBe("lodbod-web-nextjs");
      expect(json.backendDriver).toBe("rust");
      expect(Number.isNaN(Date.parse(json.timestamp))).toBe(false);
    });

    it("bffClient handles query serialization, JSON vs FormData content-type, and registerUnauthorizedHandler 401 callback", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ success: true, data: { ok: 1 }, error: null }), {
            status: 200,
            headers: { "content-type": "application/json" },
          })
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ success: true, data: { uploaded: true }, error: null }), {
            status: 200,
            headers: { "content-type": "application/json" },
          })
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ success: false, data: null, error: { code: "UNAUTHORIZED", message: "No" } }), {
            status: 401,
            headers: { "content-type": "application/json" },
          })
        )
        .mockResolvedValueOnce(
          new Response("", {
            status: 401,
            statusText: "Unauthorized",
          })
        );
      vi.stubGlobal("fetch", fetchMock);

      // 1. Query omits undefined/null/"" and serializes JSON body
      const jsonRes = await bffProxy("order/create", {
        method: "POST",
        query: { a: "1", b: undefined, c: "", d: 2 },
        body: { title: "Load" },
      });
      expect(jsonRes.success).toBe(true);
      const [url1, init1] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url1).toBe("/api/bff/proxy/order/create?a=1&d=2");
      expect((init1.headers as Record<string, string>)["Content-Type"]).toBe("application/json");

      // 2. FormData omits Content-Type header so boundary is auto-generated
      const fd = new FormData();
      fd.append("file", new Blob(["x"]), "x.txt");
      await bffFetch("/api/bff/proxy/media/upload", { method: "POST", body: fd });
      const [, init2] = fetchMock.mock.calls[1] as [string, RequestInit];
      expect((init2.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
      expect(init2.body).toBe(fd);

      // 3. 401 triggers unauthorizedHandler when window.location.pathname !== "/login"
      const onUnauth = vi.fn();
      registerUnauthorizedHandler(onUnauth);
      vi.stubGlobal("window", {
        location: { origin: "http://localhost:3100", pathname: "/orders" },
      });
      await bffProxy("order");
      expect(onUnauth).toHaveBeenCalledTimes(1);
      expect(onUnauth).toHaveBeenCalledWith("/orders");

      // 4. 401 does NOT trigger unauthorizedHandler on /login
      vi.stubGlobal("window", {
        location: { origin: "http://localhost:3100", pathname: "/login" },
      });
      const empty401 = await bffProxy("order");
      expect(onUnauth).toHaveBeenCalledTimes(1);
      expect(empty401.success).toBe(false);
      expect(empty401.error?.code).toBe("HTTP_401");
    });
  });
});
