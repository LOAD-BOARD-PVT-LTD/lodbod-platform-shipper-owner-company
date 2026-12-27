import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RustRestAdapter } from "@/core/adapters/rust/rustRestAdapter";
import {
  isAllowedPostmanEndpoint,
  isPublicPostmanEndpoint,
  POSTMAN_BASE_URL,
  POSTMAN_ENDPOINTS,
} from "@/core/contracts/postmanRegistry";
import {
  ALL_POSTMAN_ROUTES,
  buildPostmanPath,
  WEBHOOK_ROUTES,
} from "@/core/contracts/postmanRoutes";
import {
  DELETE as proxyDelete,
  GET as proxyGet,
  PATCH as proxyPatch,
  POST as proxyPost,
  PUT as proxyPut,
} from "@/app/api/bff/proxy/[...path]/route";

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: async () => undefined,
  };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: () => undefined,
    delete: () => undefined,
  }),
}));

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe("Lodbod_Rust_API.postman_collection.json strict contract", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads all 472 Postman routes with baseUrl http://127.0.0.1:3100", () => {
    expect(POSTMAN_BASE_URL).toBe("http://127.0.0.1:3100");
    expect(POSTMAN_ENDPOINTS.length).toBe(472);
    expect(isAllowedPostmanEndpoint("POST", "auth/login")).toBe(true);
    expect(isAllowedPostmanEndpoint("GET", "vehicle/get-vehicle/42")).toBe(true);
    expect(isAllowedPostmanEndpoint("GET", "media/files/folder/file.png")).toBe(true);
    expect(isAllowedPostmanEndpoint("GET", "refund/requests")).toBe(false);
    expect(isAllowedPostmanEndpoint("GET", "rule/all")).toBe(false);
    expect(isAllowedPostmanEndpoint("GET", "subscription/plans")).toBe(false);
    expect(isAllowedPostmanEndpoint("GET", "_webhooks/order/open")).toBe(false);
  });

  it("rejects non-Postman endpoints inside RustRestAdapter without issuing fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new RustRestAdapter();
    const res = await adapter.request("GET", "rule/all");
    expect(res.success).toBe(false);
    expect(res.error?.code).toBe("CONTRACT_VIOLATION");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("preserves explicit Authorization refresh header in RustRestAdapter", async () => {
    process.env.RUST_API_BASE_URL = POSTMAN_BASE_URL;
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ accessToken: "new-acc", refreshToken: "new-ref" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new RustRestAdapter();
    const res = await adapter.request("GET", "auth/refresh", {
      headers: { Authorization: "Bearer refresh-token-xyz" },
      ctx: { accessToken: "expired-access-token" },
    });

    expect(res.success).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:3100/auth/refresh");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer refresh-token-xyz"
    );
  });

  it("blocks non-Postman endpoints inside /api/bff/proxy/[...path] with 403 CONTRACT_VIOLATION", async () => {
    const req = new NextRequest("http://localhost:3105/api/bff/proxy/rule/all");
    const res = await proxyGet(req, { params: Promise.resolve({ path: ["rule", "all"] }) });
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error?.code).toBe("CONTRACT_VIOLATION");
  });

  it("exposes all 472 Postman routes in ALL_POSTMAN_ROUTES and allows every non-webhook route through BFF proxy validation", async () => {
    expect(ALL_POSTMAN_ROUTES.length).toBe(472);
    expect(WEBHOOK_ROUTES.length).toBe(41);
    expect(isPublicPostmanEndpoint("POST", "auth/login")).toBe(true);
    expect(isPublicPostmanEndpoint("POST", "auth/federate")).toBe(true);
    expect(isPublicPostmanEndpoint("GET", "healthz")).toBe(true);
    expect(isPublicPostmanEndpoint("GET", "public/administrative-divisions")).toBe(true);
    expect(isPublicPostmanEndpoint("GET", "auth/profile")).toBe(false);
    expect(isPublicPostmanEndpoint("GET", "order")).toBe(false);

    const prevDriver = process.env.BACKEND_DRIVER;
    process.env.BACKEND_DRIVER = "rust";
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ success: true, data: {}, error: null }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const handlers = {
      GET: proxyGet,
      POST: proxyPost,
      PUT: proxyPut,
      PATCH: proxyPatch,
      DELETE: proxyDelete,
    };

    try {
      const nonWebhook = POSTMAN_ENDPOINTS.filter((e) => !e.isWebhook);
      expect(nonWebhook.length).toBe(431);

      for (const entry of nonWebhook) {
        const concrete = buildPostmanPath(
          entry.pattern,
          entry.pattern.includes("*") ? { path: "sample.png" } : ["123", "456", "789"]
        );
        const segs = concrete.split("/").filter(Boolean);
        const req = new NextRequest(`http://localhost:3105/api/bff/proxy/${concrete}`, {
          method: entry.method,
        });
        const res = await handlers[entry.method](req, {
          params: Promise.resolve({ path: segs }),
        });

        // Must never be rejected by FORBIDDEN_PATH or CONTRACT_VIOLATION
        if (res.status === 403) {
          const body = await res.json();
          expect(
            body.error?.code,
            `Unexpected 403 for ${entry.method} /${entry.pattern}`
          ).not.toBe("FORBIDDEN_PATH");
          expect(
            body.error?.code,
            `Unexpected CONTRACT_VIOLATION for ${entry.method} /${entry.pattern}`
          ).not.toBe("CONTRACT_VIOLATION");
        }
        // Unauthenticated bearer endpoints return 401; noauth endpoints return 200
        if (entry.auth === "noauth") {
          expect(
            res.status,
            `Expected public noauth route ${entry.method} /${entry.pattern} to pass auth`
          ).not.toBe(401);
        }
      }

      // Webhooks must stay blocked from browser proxy
      const whReq = new NextRequest("http://localhost:3105/api/bff/proxy/_webhooks/order/open", {
        method: "GET",
      });
      const whRes = await proxyGet(whReq, {
        params: Promise.resolve({ path: ["_webhooks", "order", "open"] }),
      });
      expect(whRes.status).toBe(403);
    } finally {
      if (prevDriver === undefined) delete process.env.BACKEND_DRIVER;
      else process.env.BACKEND_DRIVER = prevDriver;
    }
  });

  it("confirms zero bffProxy/adapter.request/RuleFormTab calls in src/ deviate from Postman", () => {
    const srcRoot = path.join(process.cwd(), "src");
    const mismatches: string[] = [];

    for (const file of walkFiles(srcRoot)) {
      const rel = path.relative(srcRoot, file).replace(/\\/g, "/");
      if (rel.includes("adapters/mock") || rel.includes("postmanRegistry")) continue;
      const txt = fs.readFileSync(file, "utf8");

      const bffRe =
        /bffProxy(?:<[\s\S]*?>)?\(\s*(`[^`]+`|"[^"]+"|'[^']+')\s*(?:,\s*\{([\s\S]{0,400}?)\})?/g;
      let m: RegExpExecArray | null;
      while ((m = bffRe.exec(txt)) !== null) {
        if (rel === "features/shared/utils/bffClient.ts") continue;
        const opts = m[2] ?? "";
        const mm = opts.match(/\bmethod:\s*["'](GET|POST|PUT|PATCH|DELETE)["']/);
        const method = mm ? mm[1] : "GET";
        const normPath = m[1].slice(1, -1).replace(/\$\{[^}]+\}/g, "1");
        if (!isAllowedPostmanEndpoint(method, normPath)) {
          const line = txt.slice(0, m.index).split(/\r?\n/).length;
          mismatches.push(`[bffProxy] ${method} ${normPath} @ ${rel}:${line}`);
        }
      }

      const adRe =
        /adapter\.request(?:<[\s\S]*?>)?\(\s*["'](GET|POST|PUT|PATCH|DELETE)["']\s*,\s*(`[^`]+`|"[^"]+"|'[^']+')/g;
      while ((m = adRe.exec(txt)) !== null) {
        const method = m[1];
        const normPath = m[2].slice(1, -1).replace(/\$\{[^}]+\}/g, "1");
        if (!isAllowedPostmanEndpoint(method, normPath)) {
          const line = txt.slice(0, m.index).split(/\r?\n/).length;
          mismatches.push(`[adapter] ${method} ${normPath} @ ${rel}:${line}`);
        }
      }

      const rfRe =
        /<RuleFormTab[\s\S]*?endpoint="([^"]+)"(?:\s+method="([^"]+)")?/g;
      while ((m = rfRe.exec(txt)) !== null) {
        const method = (m[2] || "PUT").toUpperCase();
        if (!isAllowedPostmanEndpoint(method, m[1])) {
          const line = txt.slice(0, m.index).split(/\r?\n/).length;
          mismatches.push(`[RuleFormTab] ${method} ${m[1]} @ ${rel}:${line}`);
        }
      }
    }

    expect(mismatches).toEqual([]);
  });
});
