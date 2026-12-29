import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import * as RealXlsx from "xlsx";

const mockCookieMap = new Map<string, string>();
const revalidatedTags: Array<{ tag: string; profile?: unknown }> = [];
const mockWriteFile = vi.fn();
let mockAuthCtx: {
  accessToken: string;
  session: { sid: string; profile: UserProfile };
} | null = null;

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

vi.mock("next/cache", () => ({
  cacheLife: () => undefined,
  cacheTag: () => undefined,
  revalidateTag: (tag: string, profile?: unknown) => {
    revalidatedTags.push({ tag, profile });
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/core/auth/bffSessionHelper", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/core/auth/bffSessionHelper")>();
  return {
    ...actual,
    getAuthenticatedBffContext: async () => {
      if (mockAuthCtx) return mockAuthCtx;
      return actual.getAuthenticatedBffContext();
    },
  };
});

vi.mock("xlsx", async (importOriginal) => {
  const actual = await importOriginal<typeof import("xlsx")>();
  return {
    ...actual,
    writeFile: (...args: unknown[]) => mockWriteFile(...args),
    default: {
      ...actual,
      writeFile: (...args: unknown[]) => mockWriteFile(...args),
    },
  };
});

import { GET as getReferenceRoute } from "@/app/api/bff/reference/[kind]/route";
import { POST as postRevalidateRoute } from "@/app/api/bff/revalidate/route";
import PortalError from "@/app/(portal)/error";
import PortalLoading from "@/app/(portal)/loading";
import GlobalError from "@/app/error";
import GlobalNotFound from "@/app/not-found";
import { createInitialMockState } from "@/core/adapters/mock/mockDataset";
import {
  getCachedReferenceData,
  isAuthRequiredReferenceKind,
  REFERENCE_KINDS,
  referenceTagFor,
} from "@/core/cache/referenceCache";
import type { UserProfile } from "@/core/contracts/auth";
import { POSTMAN_BASE_URL } from "@/core/contracts/postmanRegistry";
import { t } from "@/core/i18n/t";
import { useAppStore } from "@/core/store/useAppStore";
import { EmptyState } from "@/features/shared/components/EmptyState";
import {
  convertAdToBs,
  convertBsToAd,
} from "@/features/shared/components/NepaliDateInput";
import { PageHeader } from "@/features/shared/components/PageHeader";
import { PrivacyPolicyView } from "@/features/shared/components/PrivacyPolicyView";
import { StatusTag } from "@/features/shared/components/StatusTag";
import { exportRowsToExcel } from "@/features/shared/utils/exportExcel";
import { AccessRestrictedCard } from "@/features/users-roles/AccessRestrictedCard";
import { normalizeShipper } from "@/features/users-roles/normalizers";

const globalForMock = globalThis as Record<string, unknown>;

function stripJsoncComments(raw: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < raw.length && raw[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < raw.length && !(raw[i] === "*" && raw[i + 1] === "/")) i++;
      i++;
      continue;
    }
    out += ch;
  }
  return out;
}

describe("Domain 10: Shared Components, Dates, Excel, ReferenceCache, Store, SSR & Cloudflare Gate", () => {
  let savedMockState: unknown;
  let savedRefCache: unknown;
  let savedEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    savedMockState = globalForMock.__lodbodMockState;
    savedRefCache = globalForMock.__lodbodRefCache;
    savedEnv = { ...process.env };
    globalForMock.__lodbodMockState = createInitialMockState();
    delete globalForMock.__lodbodRefCache;
    process.env.BACKEND_DRIVER = "mock";
    mockCookieMap.clear();
    revalidatedTags.length = 0;
    mockAuthCtx = null;
    mockWriteFile.mockReset();
    useAppStore.getState().resetSessionState();
    useAppStore.getState().setSidebarCollapsed(false);
    useAppStore.getState().setNotificationsOpen(false);
  });

  afterEach(() => {
    if (savedMockState === undefined) delete globalForMock.__lodbodMockState;
    else globalForMock.__lodbodMockState = savedMockState;

    if (savedRefCache === undefined) delete globalForMock.__lodbodRefCache;
    else globalForMock.__lodbodRefCache = savedRefCache;

    process.env = savedEnv;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("1. NepaliDateInput AD <-> BS Conversion & Boundary Guards", () => {
    it("converts valid AD/BS boundaries, leap years, and ISO timestamps accurately", () => {
      expect(convertAdToBs("2024-02-29")).toBe("2080-11-17");
      expect(convertBsToAd("2080-11-17")).toBe("2024-02-29");
      expect(convertAdToBs("2026-12-25T14:30:00Z")).toBe("2083-09-10");
      expect(convertAdToBs("2000-02-29")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it("rejects AD calendar rollovers and out-of-range months/days", () => {
      expect(convertAdToBs("2026-02-30")).toBe("");
      expect(convertAdToBs("2025-02-29")).toBe("");
      expect(convertAdToBs("2026-04-31")).toBe("");
      expect(convertAdToBs("2026-13-01")).toBe("");
      expect(convertAdToBs("2026-00-10")).toBe("");
      expect(convertAdToBs("2026-01-00")).toBe("");
    });

    it("rejects invalid BS dates, non-existent 32/33 day overflows, and malformed strings", () => {
      expect(convertBsToAd("2083-13-01")).toBeNull();
      expect(convertBsToAd("2083-00-01")).toBeNull();
      expect(convertBsToAd("2083-02-33")).toBeNull();
      expect(convertBsToAd("2083-02-00")).toBeNull();
      expect(convertBsToAd("2083-09-32")).toBeNull();
      expect(convertBsToAd("2083-9-1")).toBeNull();
      expect(convertBsToAd("2083/09/10")).toBeNull();
      expect(convertBsToAd("")).toBeNull();
      expect(convertBsToAd("not-a-bs-date")).toBeNull();
    });
  });

  describe("2. exportExcel.ts Guards & Workbook Output", () => {
    it("rejects empty arrays and non-array payloads", async () => {
      await expect(exportRowsToExcel([], "empty")).rejects.toThrow(
        "No data rows available to export."
      );
      await expect(
        exportRowsToExcel(null as unknown as Array<Record<string, unknown>>, "null")
      ).rejects.toThrow("No data rows available to export.");
      expect(mockWriteFile).not.toHaveBeenCalled();
    });

    it("rejects > 5,000 rows and > 5 MB JSON payloads", async () => {
      const tooMany = Array.from({ length: 5001 }, (_, i) => ({ id: i + 1 }));
      await expect(exportRowsToExcel(tooMany, "too_many")).rejects.toThrow(
        "Export exceeds maximum limit of 5000 rows."
      );

      const bigCell = "X".repeat(30_000);
      const tooHeavy = Array.from({ length: 200 }, (_, i) => ({
        id: i + 1,
        blob: bigCell,
      }));
      await expect(exportRowsToExcel(tooHeavy, "too_heavy")).rejects.toThrow(
        "Export payload exceeds the 5 MB safety limit."
      );
      expect(mockWriteFile).not.toHaveBeenCalled();
    });

    it("truncates sheet names to 31 chars, appends .xlsx, and builds valid round-trip workbooks", async () => {
      const longSheetName = "VeryLongSheetNameThatExceedsThirtyOneCharacters";
      const rows = [
        { OrderCode: "ORD-101", Weight: 18, City: "Kathmandu" },
        { OrderCode: "ORD-102", Weight: 25, City: "Birgunj" },
      ];

      await exportRowsToExcel(rows, "freight_export", longSheetName);

      expect(mockWriteFile).toHaveBeenCalledTimes(1);
      const [workbook, filename] = mockWriteFile.mock.calls[0] as [
        RealXlsx.WorkBook,
        string,
      ];
      expect(filename).toBe("freight_export.xlsx");
      expect(workbook.SheetNames[0]).toBe(longSheetName.slice(0, 31));
      expect(workbook.SheetNames[0].length).toBe(31);

      // Serialize to buffer and parse back with xlsx to guarantee structural validity
      const buffer = RealXlsx.write(workbook, { type: "buffer", bookType: "xlsx" });
      const parsed = RealXlsx.read(buffer, { type: "buffer" });
      expect(parsed.SheetNames).toEqual([longSheetName.slice(0, 31)]);
      const parsedRows = RealXlsx.utils.sheet_to_json(
        parsed.Sheets[parsed.SheetNames[0]]
      );
      expect(parsedRows).toEqual(rows);

      // Preserves explicit .xlsx suffix
      await exportRowsToExcel(rows, "already_has_ext.xlsx");
      expect(mockWriteFile.mock.calls[1][1]).toBe("already_has_ext.xlsx");
    });
  });

  describe("3. referenceCache.ts, /api/bff/reference/[kind] & /api/bff/revalidate", () => {
    it("covers all 10 REFERENCE_KINDS and serves them via /api/bff/reference/[kind]", async () => {
      expect(REFERENCE_KINDS).toHaveLength(10);
      expect(isAuthRequiredReferenceKind("shippers")).toBe(true);

      // Unauthenticated shippers -> 401
      const unauthShippers = await getReferenceRoute(
        new NextRequest("http://localhost:3100/api/bff/reference/shippers"),
        { params: Promise.resolve({ kind: "shippers" }) }
      );
      expect(unauthShippers.status).toBe(401);

      // Invalid kind -> 400
      const invalidKind = await getReferenceRoute(
        new NextRequest("http://localhost:3100/api/bff/reference/not-a-kind"),
        { params: Promise.resolve({ kind: "not-a-kind" }) }
      );
      expect(invalidKind.status).toBe(400);
      expect((await invalidKind.json()).error?.code).toBe("INVALID_REFERENCE_KIND");

      // Authenticated -> all 10 kinds succeed
      mockAuthCtx = {
        accessToken: `mock.1.${Date.now() + 60_000}`,
        session: {
          sid: "ref-sid",
          profile: {
            user: {
              userId: 1,
              firstName: "Admin",
              lastName: "Ref",
              email: "admin@lodbod.test",
              contactNumber: "9801000001",
              isApproved: true,
              roles: [{ roleId: 1, roleName: "Admin", roleCode: "PLATFORM_ADMIN", systemDefault: 0 }],
              permissions: ["*"],
            },
          },
        },
      };

      for (const kind of REFERENCE_KINDS) {
        expect(referenceTagFor(kind)).toBe(`ref:${kind}`);
        const res = await getReferenceRoute(
          new NextRequest(`http://localhost:3100/api/bff/reference/${kind}`),
          { params: Promise.resolve({ kind }) }
        );
        expect(res.status).toBe(200);
        const json = await res.json();
        expect(json.success).toBe(true);
        expect(Array.isArray(json.data)).toBe(true);
        expect(json.data.length).toBeGreaterThan(0);
      }
    });

    it("fails closed to [] in non-mock mode without token for non-division reference kinds", async () => {
      process.env.BACKEND_DRIVER = "rust";
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);

      for (const kind of REFERENCE_KINDS.filter(
        (k) => k !== "divisions" && k !== "administrative-divisions"
      )) {
        const res = await getCachedReferenceData(kind);
        expect(res).toEqual([]);
      }
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("loads shippers from users/shipper/list, unwraps nested Rust payload, and avoids caching empty failures", async () => {
      process.env.BACKEND_DRIVER = "rust";
      process.env.RUST_API_BASE_URL = "https://lodbodtestapi.dipinmainali.com.np";
      const liveShipper = {
        accountStatus: "CREATED",
        companyName: null,
        contactNumber: "9863454545",
        email: "xahilix877@konceptuel.com",
        firstName: "Test",
        isApproved: true,
        lastName: "test",
        shipperCategory: "INDIVIDUAL",
        shipperId: 3,
        userId: 10,
      };

      const fetchMock = vi
        .fn()
        // First attempt: both users/shipper/list and auth/shippers fail -> returns [] and must NOT cache
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ success: false, message: "Upstream busy" }), {
            status: 500,
            headers: { "content-type": "application/json" },
          })
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ success: false, message: "Not Found" }), {
            status: 404,
            headers: { "content-type": "application/json" },
          })
        )
        // Second attempt: users/shipper/list returns live nested Rust shape
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              success: true,
              message: "Shippers fetched",
              error: null,
              data: { data: [liveShipper] },
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        );
      vi.stubGlobal("fetch", fetchMock);

      const first = await getCachedReferenceData("shippers", "tok-shipper-live-1");
      expect(first).toEqual([]);

      const second = await getCachedReferenceData("shippers", "tok-shipper-live-1");
      expect(second).toEqual([liveShipper]);
      expect(fetchMock).toHaveBeenCalledTimes(3);
      const thirdCallUrl = String(fetchMock.mock.calls[2][0]);
      expect(thirdCallUrl).toContain("/users/shipper/list");
      expect(thirdCallUrl).toContain("page=1");
      expect(thirdCallUrl).toContain("limit=200");

      // Third call should hit warm cache
      const third = await getCachedReferenceData("shippers", "tok-shipper-live-1");
      expect(third).toEqual([liveShipper]);
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it("falls back to auth/shippers when users/shipper/list fails", async () => {
      process.env.BACKEND_DRIVER = "rust";
      process.env.RUST_API_BASE_URL = "https://lodbodtestapi.dipinmainali.com.np";
      const fallbackShipper = {
        shipperId: 2,
        userId: 9,
        firstName: "kumar",
        lastName: "bahadur",
        companyName: null,
        contactNumber: "9888888888",
        shipperCategory: "INDIVIDUAL",
      };

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ success: false, message: "Not Found" }), {
            status: 404,
            headers: { "content-type": "application/json" },
          })
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ success: true, data: [fallbackShipper] }),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        );
      vi.stubGlobal("fetch", fetchMock);

      const res = await getCachedReferenceData("shippers", "tok-shipper-fallback-2");
      expect(res).toEqual([fallbackShipper]);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(String(fetchMock.mock.calls[0][0])).toContain("/users/shipper/list");
      expect(String(fetchMock.mock.calls[1][0])).toContain("/auth/shippers");
    });

    it("normalizes live Rust individual shipper payload with null companyName cleanly", () => {
      const normalized = normalizeShipper({
        accountStatus: "CREATED",
        companyName: null,
        contactNumber: "9863454545",
        email: "xahilix877@konceptuel.com",
        firstName: "Test",
        isApproved: true,
        lastName: "test",
        shipperCategory: "INDIVIDUAL",
        shipperId: 3,
        userId: 10,
      });
      expect(normalized.shipperId).toBe(3);
      expect(normalized.userId).toBe(10);
      expect(normalized.contactPersonName).toBe("Test test");
      expect(normalized.companyName).toBe("Test test");
      expect(normalized.contactNumber).toBe("9863454545");
    });

    it("validates auth, schema, JSON body, and calls revalidateTag on /api/bff/revalidate", async () => {
      // Unauthenticated -> 401
      const unauth = await postRevalidateRoute(
        new NextRequest("http://localhost:3100/api/bff/revalidate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tag: "ref:units" }),
        })
      );
      expect(unauth.status).toBe(401);

      mockAuthCtx = {
        accessToken: `mock.1.${Date.now() + 60_000}`,
        session: {
          sid: "reval-sid",
          profile: {
            user: {
              userId: 1,
              firstName: "Admin",
              lastName: "Reval",
              email: "admin@lodbod.test",
              contactNumber: "9801000001",
              isApproved: true,
              roles: [{ roleId: 1, roleName: "Admin", roleCode: "PLATFORM_ADMIN", systemDefault: 0 }],
              permissions: ["*"],
            },
          },
        },
      };

      // Empty tag -> 400 VALIDATION_ERROR
      const emptyTag = await postRevalidateRoute(
        new NextRequest("http://localhost:3100/api/bff/revalidate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tag: "   " }),
        })
      );
      expect(emptyTag.status).toBe(400);
      expect((await emptyTag.json()).error?.code).toBe("VALIDATION_ERROR");

      // Malformed JSON -> 400 BAD_REQUEST
      const badJson = await postRevalidateRoute(
        new NextRequest("http://localhost:3100/api/bff/revalidate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{not-json",
        })
      );
      expect(badJson.status).toBe(400);
      expect((await badJson.json()).error?.code).toBe("BAD_REQUEST");

      // Valid tag -> 200 & invokes revalidateTag(tag, "max")
      const okRes = await postRevalidateRoute(
        new NextRequest("http://localhost:3100/api/bff/revalidate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tag: "ref:vehicle-types" }),
        })
      );
      expect(okRes.status).toBe(200);
      expect(await okRes.json()).toMatchObject({
        success: true,
        data: { revalidated: "ref:vehicle-types" },
      });
      expect(revalidatedTags).toEqual([{ tag: "ref:vehicle-types", profile: "max" }]);
    });
  });

  describe("4. useAppStore State Transitions & i18n Helpers", () => {
    it("manages bootstrap hydration, notifications, live vehicles, and resetSessionState cleanly", () => {
      const store = useAppStore.getState();
      expect(store.bootstrapped).toBe(false);
      expect(store.userProfile).toBeNull();
      expect(store.runtimeConfig.backendDriver).toBe("mock");

      store.hydrateBootstrap({
        userProfile: {
          user: {
            userId: 10,
            firstName: "Store",
            lastName: "Tester",
            email: "store@lodbod.test",
            contactNumber: "9801000010",
            isApproved: true,
            roles: [{ roleId: 2, roleName: "Shipper", roleCode: "SHIPPER", systemDefault: 1 }],
            permissions: ["order:list"],
          },
        },
        unreadNotifications: 2,
        pendingVehicleCount: 3,
        runtimeConfig: {
          backendDriver: "rust",
          wsUrl: "wss://example.test/ws",
          tileUrl: "https://tile.example/{z}/{x}/{y}.png",
          maxUploadFiles: 5,
        },
      });

      expect(useAppStore.getState().bootstrapped).toBe(true);
      expect(useAppStore.getState().pendingVehicleCount).toBe(3);
      expect(useAppStore.getState().runtimeConfig.backendDriver).toBe("rust");

      // Notifications lifecycle
      useAppStore.getState().setNotifications(
        [
          {
            notificationId: 1,
            title: "N1",
            body: "B1",
            type: "order",
            isRead: false,
            createdAt: "2026-12-28T00:00:00Z",
          },
          {
            notificationId: 2,
            title: "N2",
            body: "B2",
            type: "trip",
            isRead: true,
            createdAt: "2026-12-28T00:00:00Z",
          },
        ],
        1
      );
      useAppStore.getState().pushLiveNotification({
        notificationId: 3,
        title: "Live",
        body: "New alert",
        type: "vehicle",
        isRead: false,
        createdAt: "2026-12-29T00:00:00Z",
      });
      expect(useAppStore.getState().unreadNotifications).toBe(2);
      expect(useAppStore.getState().notifications[0].notificationId).toBe(3);

      // Marking already-read notification does not decrement
      useAppStore.getState().markNotificationRead(2);
      expect(useAppStore.getState().unreadNotifications).toBe(2);

      // Marking unread notification decrements by 1
      useAppStore.getState().markNotificationRead(3);
      expect(useAppStore.getState().unreadNotifications).toBe(1);

      useAppStore.getState().markAllNotificationsRead();
      expect(useAppStore.getState().unreadNotifications).toBe(0);
      expect(useAppStore.getState().notifications.every((n) => n.isRead)).toBe(true);

      // Live vehicles upsert & list
      useAppStore.getState().upsertLiveVehicle({
        vehicleId: 501,
        vehicleNumber: "Ba Pra-01-001-Kha-1234",
        latitude: 27.7,
        longitude: 85.3,
        speed: 45,
      });
      useAppStore.getState().upsertLiveVehicle({
        vehicleId: 501,
        speed: 62,
      });
      expect(useAppStore.getState().liveVehicles[501]).toMatchObject({
        vehicleNumber: "Ba Pra-01-001-Kha-1234",
        latitude: 27.7,
        speed: 62,
      });

      useAppStore.getState().setSelectedVehicleId(501);
      useAppStore.getState().setSidebarCollapsed(true);
      useAppStore.getState().setNotificationsOpen(true);

      // Reset session state clears user/notifications/vehicles/bootstrap
      useAppStore.getState().resetSessionState();
      const reset = useAppStore.getState();
      expect(reset.bootstrapped).toBe(false);
      expect(reset.userProfile).toBeNull();
      expect(reset.unreadNotifications).toBe(0);
      expect(reset.notifications).toEqual([]);
      expect(reset.liveVehicles).toEqual({});
      expect(reset.selectedVehicleId).toBeNull();
    });

    it("resolves nested i18n translation keys via t()", () => {
      expect(t("common.appName")).toBe("LODBOD");
      expect(t("auth.signIn")).toBe("Sign In");
      expect(t("nav.dashboard")).toBe("Dashboards");
      expect(t("unknown.missing" as never)).toBe("unknown.missing");
    });
  });

  describe("5. SSR / Hydration Safety Checks", () => {
    it("renders shared components cleanly in Node via react-dom/server renderToString without browser globals", () => {
      const statusHtml = renderToString(
        React.createElement(
          React.Fragment,
          null,
          React.createElement(StatusTag, { status: "APPROVED" }),
          React.createElement(StatusTag, { status: "CANCELLED" }),
          React.createElement(StatusTag, { status: "CUSTOM_UNKNOWN" }),
          React.createElement(StatusTag, { status: null })
        )
      );
      expect(statusHtml).toContain("Approved");
      expect(statusHtml).toContain("Cancelled");
      expect(statusHtml).toContain("CUSTOM UNKNOWN");

      const emptyHtml = renderToString(
        React.createElement(EmptyState, {
          title: "No Shipments",
          description: "Create your first order",
          actionLabel: "Create Order",
          onAction: () => undefined,
        })
      );
      expect(emptyHtml).toContain("No Shipments");
      expect(emptyHtml).toContain("Create Order");

      const headerHtml = renderToString(
        React.createElement(PageHeader, {
          title: "Settings Hub",
          subtitle: "Manage rules",
          breadcrumbs: [{ title: "Dashboard", href: "/" }, { title: "Settings" }],
          showBack: true,
        })
      );
      expect(headerHtml).toContain("Settings Hub");
      expect(headerHtml).toContain("Dashboard");

      const restrictedHtml = renderToString(
        React.createElement(AccessRestrictedCard, {
          subtitle: "Permission denied",
        })
      );
      expect(restrictedHtml).toContain("Access Restricted");
      expect(restrictedHtml).toContain("Back to Dashboard");

      const privacyHtml = renderToString(React.createElement(PrivacyPolicyView));
      expect(privacyHtml).toContain("PRIVACY POLICY");
      expect(privacyHtml).toContain("support@lodbod.com");

      const loadingHtml = renderToString(React.createElement(PortalLoading));
      expect(loadingHtml).toContain("ant-skeleton");

      const notFoundHtml = renderToString(React.createElement(GlobalNotFound));
      expect(notFoundHtml).toContain("404");

      const globalErrHtml = renderToString(
        React.createElement(GlobalError, {
          error: new Error("Boom"),
          reset: () => undefined,
        })
      );
      expect(globalErrHtml).toContain("Something went wrong");
      expect(globalErrHtml).toContain("Boom");

      const portalErrHtml = renderToString(
        React.createElement(PortalError, {
          error: new Error("Section failed"),
          reset: () => undefined,
        })
      );
      expect(portalErrHtml).toContain("Unable to load this section");
    });

    it("wraps MapCanvas (leaflet) and RichTextEditor (react-quill-new) in next/dynamic(..., { ssr: false })", () => {
      const mapCanvasSrc = fs.readFileSync(
        path.join(process.cwd(), "src", "features", "shared", "components", "MapCanvas.tsx"),
        "utf8"
      );
      expect(mapCanvasSrc).toMatch(/dynamic\(\s*\(\)\s*=>\s*import\(["']\.\/MapCanvasInner["']\)/);
      expect(mapCanvasSrc).toMatch(/ssr:\s*false/);
      expect(mapCanvasSrc).not.toMatch(/from\s+["'](leaflet|react-leaflet)["']/);

      const richTextSrc = fs.readFileSync(
        path.join(process.cwd(), "src", "features", "contracts", "RichTextEditor.tsx"),
        "utf8"
      );
      expect(richTextSrc).toMatch(/dynamic\(\s*\(\)\s*=>\s*import\(["']\.\/RichTextEditorInner["']\)/);
      expect(richTextSrc).toMatch(/ssr:\s*false/);
      // Only type-only import of react-quill-new is permitted in the SSR wrapper
      expect(richTextSrc).not.toMatch(/import\s+(?!type\b)[^\n]*from\s+["']react-quill-new["']/);
    });

    it("verifies root/portal layouts and error boundaries avoid unguarded client-only globals in render", () => {
      const layoutFiles = [
        "src/app/layout.tsx",
        "src/app/error.tsx",
        "src/app/not-found.tsx",
        "src/app/(portal)/layout.tsx",
        "src/app/(portal)/loading.tsx",
        "src/app/(portal)/error.tsx",
      ];
      for (const rel of layoutFiles) {
        const txt = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
        expect(txt, `${rel} must not use window/document/localStorage/Date.now`).not.toMatch(
          /\b(window|document|localStorage|sessionStorage|Date\.now|Math\.random)\b/
        );
      }
    });
  });

  describe("6. Cloudflare, Next.js, AGENTS.md, .gitignore & Postman Invariants", () => {
    it("validates wrangler.jsonc Cloudflare Workers deployment configuration", () => {
      const raw = fs.readFileSync(path.join(process.cwd(), "wrangler.jsonc"), "utf8");
      const parsed = JSON.parse(stripJsoncComments(raw)) as {
        name: string;
        main: string;
        compatibility_date: string;
        compatibility_flags: string[];
        workers_dev?: boolean;
        preview_urls?: boolean;
        keep_vars?: boolean;
        assets: { directory: string; binding: string };
        services: Array<{ binding: string; service: string }>;
        images: { binding: string };
        observability: { enabled: boolean; traces?: { enabled: boolean } };
      };

      expect(parsed.name).toBe("lodbod");
      expect(parsed.main).toBe(".open-next/worker.js");
      expect(parsed.compatibility_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(parsed.compatibility_flags).toEqual(
        expect.arrayContaining(["nodejs_compat", "global_fetch_strictly_public"])
      );
      expect(parsed.workers_dev).toBe(true);
      expect(parsed.preview_urls).toBe(true);
      expect(parsed.keep_vars).toBe(true);
      expect(parsed.assets).toEqual({
        directory: ".open-next/assets",
        binding: "ASSETS",
      });
      expect(parsed.services).toContainEqual({
        binding: "WORKER_SELF_REFERENCE",
        service: "lodbod",
      });
      expect(parsed.images).toEqual({ binding: "IMAGES" });
      expect(parsed.observability.enabled).toBe(true);
      expect(parsed.observability.traces?.enabled).toBe(true);
    });

    it("validates open-next.config.ts and next.config.ts deployment invariants", () => {
      const openNextSrc = fs.readFileSync(
        path.join(process.cwd(), "open-next.config.ts"),
        "utf8"
      );
      expect(openNextSrc).toContain("@opennextjs/cloudflare");
      expect(openNextSrc).toContain("defineCloudflareConfig");

      const nextCfgSrc = fs.readFileSync(
        path.join(process.cwd(), "next.config.ts"),
        "utf8"
      );
      expect(nextCfgSrc).toMatch(/output:\s*["']standalone["']/);
      expect(nextCfgSrc).toMatch(/unoptimized:\s*true/);
      expect(nextCfgSrc).toMatch(/poweredByHeader:\s*false/);
      expect(nextCfgSrc).not.toMatch(/^\s*cacheComponents:\s*true/m);
      expect(nextCfgSrc).not.toMatch(/^\s*partialPrefetching:\s*true/m);
    });

    it("preserves AGENTS.md Next.js markers, .gitignore exclusions, and POSTMAN_BASE_URL invariant", () => {
      const agents = fs.readFileSync(path.join(process.cwd(), "AGENTS.md"), "utf8");
      const beginRules = agents.indexOf("<!-- BEGIN:nextjs-agent-rules -->");
      const endRules = agents.indexOf("<!-- END:nextjs-agent-rules -->");
      const beginUpgrade = agents.indexOf("<!-- BEGIN:nextjs-agent-upgrade -->");
      const endUpgrade = agents.indexOf("<!-- END:nextjs-agent-upgrade -->");

      expect(beginRules).toBeGreaterThanOrEqual(0);
      expect(endRules).toBeGreaterThan(beginRules);
      expect(beginUpgrade).toBeGreaterThanOrEqual(0);
      expect(endUpgrade).toBeGreaterThan(beginUpgrade);

      const gitignore = fs.readFileSync(path.join(process.cwd(), ".gitignore"), "utf8");
      const lines = gitignore.split(/\r?\n/).map((l) => l.trim());
      expect(lines.some((l) => l === ".env*.local" || l === ".env.local")).toBe(true);
      expect(lines.some((l) => l === "/.open-next/" || l === ".open-next")).toBe(true);

      expect(POSTMAN_BASE_URL).toBe("http://127.0.0.1:3100");
    });
  });
});
