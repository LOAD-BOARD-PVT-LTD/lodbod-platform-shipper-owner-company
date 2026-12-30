import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateRuntimeEnv } from "@/core/config/env";
import { formatNpr, formatNumber, formatPercentage } from "@/core/i18n/formatters";
import { translate } from "@/core/i18n/messages";
import {
  getSafeErrorMessage,
  installGlobalErrorListeners,
  registerErrorSink,
  reportClientError,
  type ErrorTelemetryPayload,
} from "@/core/observability/errorReporter";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import {
  cachedBffProxy,
  clearBffCache,
  getBffCacheSize,
  invalidateBffCache,
} from "@/features/shared/utils/bffQueryCache";
import { sanitizeHtml } from "@/features/shared/utils/sanitizeHtml";

describe("D12 — Security, Resilience, Query Cache, Observability, i18n & Architecture Guards", () => {
  beforeEach(() => {
    clearBffCache();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    registerErrorSink(null);
  });

  describe("1. sanitizeHtml XSS protection", () => {
    it("strips script, iframe, object, inline event handlers, style, and javascript: URIs while keeping safe contract markup", () => {
      const dirty =
        '<div onclick="alert(1)" style="color:red"><h3>Terms</h3><p>Pay <strong>NPR 10,000</strong>.</p><script>alert("xss")</script><iframe src="https://evil.test"></iframe><a href="javascript:alert(2)">Bad</a><img src="x" onerror="alert(3)"></div>';
      const clean = sanitizeHtml(dirty);
      expect(clean).toContain("<h3>Terms</h3>");
      expect(clean).toContain("<strong>NPR 10,000</strong>");
      expect(clean.toLowerCase()).not.toContain("<script");
      expect(clean.toLowerCase()).not.toContain("<iframe");
      expect(clean.toLowerCase()).not.toContain("onclick=");
      expect(clean.toLowerCase()).not.toContain("onerror=");
      expect(clean.toLowerCase()).not.toContain("javascript:");
      expect(clean.toLowerCase()).not.toContain("style=");
      expect(sanitizeHtml(null)).toBe("");
      expect(sanitizeHtml(undefined)).toBe("");
    });
  });

  describe("2. bffClient retry, timeout & AbortController handling", () => {
    it("retries GET once on HTTP 503 and succeeds", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response("busy", { status: 503 }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ success: true, data: { ok: true }, error: null }),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        );
      vi.stubGlobal("fetch", fetchMock);

      const res = await bffFetch<{ ok: boolean }>("health", { timeoutMs: 2000 });
      expect(res.success).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("does NOT retry non-GET mutations or 400 responses", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              success: false,
              data: null,
              error: { code: "HTTP_503", message: "Unavailable" },
            }),
            { status: 503, headers: { "content-type": "application/json" } }
          )
        );
      vi.stubGlobal("fetch", fetchMock);

      const res = await bffFetch("auth/login", { method: "POST", body: { a: 1 } });
      expect(res.success).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            data: null,
            error: { code: "BAD_REQUEST", message: "Bad" },
          }),
          { status: 400, headers: { "content-type": "application/json" } }
        )
      );
      const getBad = await bffFetch("bootstrap");
      expect(getBad.success).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("returns structured ABORTED envelope on caller AbortController cancel", async () => {
      const controller = new AbortController();
      const fetchMock = vi.fn().mockImplementation((_url, init: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      });
      vi.stubGlobal("fetch", fetchMock);

      const promise = bffFetch("bootstrap", { signal: controller.signal, retries: 1 });
      controller.abort();
      const res = await promise;
      expect(res.success).toBe(false);
      expect(res.error?.code).toBe("ABORTED");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("returns structured TIMEOUT envelope when request exceeds timeoutMs", async () => {
      const fetchMock = vi.fn().mockImplementation((_url, init: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            reject(new DOMException("Timeout", "AbortError"));
          });
        });
      });
      vi.stubGlobal("fetch", fetchMock);

      const res = await bffFetch("bootstrap", { timeoutMs: 25, retries: 0 });
      expect(res.success).toBe(false);
      expect(res.error?.code).toBe("TIMEOUT");
    });
  });

  describe("3. bffQueryCache TTL, dedup, invalidation & LRU bound", () => {
    it("deduplicates concurrent requests, serves TTL hits, and invalidates prefix after mutation", async () => {
      const fetchMock = vi.fn().mockImplementation(async () =>
        new Response(
          JSON.stringify({ success: true, data: { v: fetchMock.mock.calls.length }, error: null }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );
      vi.stubGlobal("fetch", fetchMock);

      const [r1, r2] = await Promise.all([
        cachedBffProxy<{ v: number }>("vehicle", { query: { page: 1, limit: 10 } }),
        cachedBffProxy<{ v: number }>("vehicle", { query: { limit: 10, page: 1 } }),
      ]);
      expect(r1.success && r2.success).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const r3 = await cachedBffProxy<{ v: number }>("vehicle", { query: { page: 1, limit: 10 } });
      expect(r3.data?.v).toBe(1);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Mutation through bffProxy auto-invalidates "vehicle" prefix
      await bffProxy("vehicle", { method: "POST", body: { vehicleNumber: "Ba 1 Kha 1234" } });
      expect(getBffCacheSize()).toBe(0);

      // Explicit prefix invalidation leaves unrelated cache keys intact
      await cachedBffProxy("order", { query: { page: 1 } });
      await cachedBffProxy("trip", { query: { page: 1 } });
      invalidateBffCache("order");
      expect(getBffCacheSize()).toBe(1);
    });
  });

  describe("4. Runtime env validation & error observability", () => {
    it("validates driver, URLs, and production secret length without leaking secret values", () => {
      const secretVal = "super-secret-value-not-to-leak-123456";
      const okProd = validateRuntimeEnv({
        NODE_ENV: "production",
        BACKEND_DRIVER: "rust",
        RUST_API_BASE_URL: "https://api.example.com",
        SESSION_COOKIE_SECRET: secretVal,
        MAX_UPLOAD_FILES: "10",
      });
      expect(okProd.valid).toBe(true);
      expect(okProd.driver).toBe("rust");
      expect(JSON.stringify(okProd)).not.toContain(secretVal);

      const badProd = validateRuntimeEnv({
        NODE_ENV: "production",
        BACKEND_DRIVER: "rust",
        RUST_API_BASE_URL: "not-a-url",
        SESSION_COOKIE_SECRET: "short",
        MAX_UPLOAD_FILES: "-2",
      });
      expect(badProd.valid).toBe(false);
      expect(badProd.warnings.length).toBeGreaterThanOrEqual(3);

      const mockProd = validateRuntimeEnv({
        NODE_ENV: "production",
        BACKEND_DRIVER: "mock",
        SESSION_COOKIE_SECRET: secretVal,
      });
      expect(mockProd.valid).toBe(false);
      expect(mockProd.warnings.some((w) => w.includes("not allowed in production"))).toBe(true);

      const unsetDriver = validateRuntimeEnv({
        NODE_ENV: "test",
      });
      expect(unsetDriver.driver).toBe("rust");
    });

    it("sanitizes error messages in production, redacts tokens, and cleans up global listeners", () => {
      vi.stubEnv("NODE_ENV", "production");
      expect(getSafeErrorMessage(new Error("SQL leak"), "Safe fallback")).toBe("Safe fallback");

      vi.stubEnv("NODE_ENV", "test");
      expect(getSafeErrorMessage(new Error("Dev detail"), "Safe fallback")).toBe("Dev detail");

      const captured: ErrorTelemetryPayload[] = [];
      registerErrorSink((p) => captured.push(p));
      reportClientError(
        new Error("Auth failed with Bearer abc.def.ghi and lodbod_session=xyz123"),
        { boundary: "unit" }
      );
      expect(captured).toHaveLength(1);
      expect(captured[0].message).not.toContain("abc.def.ghi");
      expect(captured[0].message).not.toContain("xyz123");
      expect(captured[0].message).toContain("[REDACTED]");

      // Server-side installGlobalErrorListeners returns safe no-op unsubscribe
      const unsub = installGlobalErrorListeners();
      expect(typeof unsub).toBe("function");
      unsub();
    });
  });

  describe("5. i18n EN/NE translations & NPR formatting", () => {
    it("formats NPR currency, numbers, percentages, and translates EN/NE strings", () => {
      expect(formatNpr(12500)).toMatch(/^NPR\s+12,500$/);
      expect(formatNpr("invalid")).toBe("NPR 0");
      expect(formatNumber(1500)).toBe("1,500");
      expect(formatPercentage(92.45, 1)).toBe("92.5%");
      expect(translate("nav.dashboards", "en")).toBe("Dashboards");
      expect(translate("nav.dashboards", "ne")).toBe("ड्यासबोर्ड");
    });
  });

  describe("6. Static architecture & security guards", () => {
    it("ensures unused @ant-design/nextjs-registry is removed and all dangerouslySetInnerHTML calls use sanitizeHtml", () => {
      const pkg = JSON.parse(
        fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")
      ) as { dependencies: Record<string, string> };
      expect(pkg.dependencies["@ant-design/nextjs-registry"]).toBeUndefined();
      expect(pkg.dependencies.dompurify).toBeDefined();

      const scanDir = (dir: string): string[] => {
        const out: string[] = [];
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const p = path.join(dir, e.name);
          if (e.isDirectory()) out.push(...scanDir(p));
          else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
        }
        return out;
      };

      const unsanitized: string[] = [];
      for (const file of scanDir(path.join(process.cwd(), "src"))) {
        const txt = fs.readFileSync(file, "utf8");
        const matches = txt.match(/dangerouslySetInnerHTML=\{\{\s*__html:\s*([^}]+)\}\}/g) ?? [];
        for (const m of matches) {
          if (!m.includes("sanitizeHtml(")) {
            unsanitized.push(`${path.relative(process.cwd(), file)}: ${m}`);
          }
        }
      }
      expect(unsanitized).toEqual([]);
    });

    it("keeps Chart.js dynamically lazy-loaded in DashboardAnalyticsCharts and VehicleOwnerDashboard", () => {
      const chartsWrapper = fs.readFileSync(
        path.join(process.cwd(), "src/features/dashboard/components/DashboardAnalyticsCharts.tsx"),
        "utf8"
      );
      expect(chartsWrapper).toContain('next/dynamic');
      expect(chartsWrapper).not.toContain("react-chartjs-2");

      const ownerDash = fs.readFileSync(
        path.join(process.cwd(), "src/features/dashboard/components/VehicleOwnerDashboard.tsx"),
        "utf8"
      );
      expect(ownerDash).toContain('next/dynamic');
      expect(ownerDash).not.toContain("react-chartjs-2");
    });
  });
});
