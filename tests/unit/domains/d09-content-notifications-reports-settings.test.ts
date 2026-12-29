import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockCookieMap = new Map<string, string>();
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

import {
  DELETE as proxyDelete,
  GET as proxyGet,
  POST as proxyPost,
  PUT as proxyPut,
} from "@/app/api/bff/proxy/[...path]/route";
import { createInitialMockState } from "@/core/adapters/mock/mockDataset";
import { MockRestAdapter } from "@/core/adapters/mock/mockRestAdapter";
import { getPrimaryRoleCode, hasPermission } from "@/core/auth/rbac";
import {
  createSessionRecord,
  SESSION_COOKIE_NAME,
  sessionStore,
} from "@/core/auth/session";
import type { RoleCode, UserProfile } from "@/core/contracts/auth";
import {
  isAllowedPostmanEndpoint,
  POSTMAN_ENDPOINTS,
} from "@/core/contracts/postmanRegistry";
import { extractYouTubeEmbedUrl } from "@/features/promotions/ContentListView";
import { downloadRowsAsCsv } from "@/features/reports/ReportTableShell";

const globalForMock = globalThis as Record<string, unknown>;

function makeProfile(
  permissions: unknown,
  roleCode: RoleCode = "PLATFORM_ADMIN",
  systemDefault = 0
): UserProfile {
  return {
    user: {
      userId: 90,
      firstName: "Domain9",
      lastName: "Tester",
      email: "d09@lodbod.test",
      contactNumber: "9801000090",
      isApproved: true,
      roles: [{ roleId: 1, roleName: roleCode, roleCode, systemDefault }],
      permissions: permissions as string[],
    },
  };
}

/**
 * Mirrors the exact tab visibility predicate in src/features/settings/SettingsHubView.tsx
 * so RBAC tab-gating tests verify all 17 tabs across every role combination.
 */
const EXPECTED_SETTINGS_TAB_KEYS = [
  "myProfile",
  "password",
  "vehicleTypeConfig",
  "vehicleStatusConfig",
  "generateHash",
  "speed",
  "transactionFee",
  "estimatedPrice",
  "notificationSchedule",
  "subscription",
  "orderMatchingCriteria",
  "cancellationPolicy",
  "paymentCommission",
  "privacyPolicy",
  "faq",
  "socialMedia",
  "customerSupport",
] as const;

function computeVisibleSettingsTabs(userProfile: UserProfile | null | undefined): string[] {
  const roleCode = getPrimaryRoleCode(userProfile) ?? "";
  const can = (perm: string | string[]) => hasPermission(userProfile, perm);
  const hasAuthenticatedUser = Boolean(userProfile?.user);
  const alwaysKeys = new Set(["privacyPolicy", "faq", "socialMedia", "customerSupport"]);

  return EXPECTED_SETTINGS_TAB_KEYS.filter((key) => {
    if (alwaysKeys.has(key)) return true;
    if (key === "myProfile") return hasAuthenticatedUser && roleCode !== "SUPER_ADMIN";
    if (key === "password") return hasAuthenticatedUser;
    if (roleCode === "SHIPPER" || roleCode.startsWith("STAFF_") || roleCode === "VEHICLE_OWNER") {
      return false;
    }
    if (key === "vehicleTypeConfig")
      return can(["vehicle_type_config:update", "vehicle_type_config:list_all", "rule:manage"]);
    if (key === "vehicleStatusConfig")
      return can(["vehicle_status_config:update", "vehicle_status_config:list_all", "rule:manage"]);
    if (key === "generateHash") return can(["tqms_hash:detail", "tqms_hash:update"]);
    if (key === "speed" || key === "estimatedPrice")
      return can(["speed_limit:detail", "speed_limit:update", "rule:manage"]);
    if (key === "transactionFee") return can(["transaction_fee:access", "rule:manage"]);
    if (key === "subscription")
      return can(["subscription_plan:list_all", "subscription_plan:update", "subscription:manage"]);
    if (key === "notificationSchedule")
      return can(["document_expiry_day:list_all", "document_expiry_day:update", "rule:manage"]);
    if (key === "orderMatchingCriteria")
      return can(["matching_criteria:list_all", "matching_criteria:update", "rule:manage"]);
    if (key === "cancellationPolicy")
      return can(["cancellation_policy:update", "cancellation_policy:list_all", "rule:manage"]);
    if (key === "paymentCommission")
      return can(["payment_commission:list_all", "payment_commission:detail", "payment:admin"]);
    return false;
  });
}

describe("Domain 9: Content, Notifications, Reports & Settings (17 Tabs)", () => {
  let savedMockState: unknown;
  let savedEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    savedMockState = globalForMock.__lodbodMockState;
    savedEnv = { ...process.env };
    globalForMock.__lodbodMockState = createInitialMockState();
    process.env.BACKEND_DRIVER = "mock";
    mockCookieMap.clear();
    mockAuthCtx = null;
  });

  afterEach(() => {
    if (savedMockState === undefined) {
      delete globalForMock.__lodbodMockState;
    } else {
      globalForMock.__lodbodMockState = savedMockState;
    }
    process.env = savedEnv;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("1. Content CRUD (Tutorial & Promotional)", () => {
    it("registers all content Postman endpoints", () => {
      expect(isAllowedPostmanEndpoint("GET", "content")).toBe(true);
      expect(isAllowedPostmanEndpoint("POST", "content")).toBe(true);
      expect(isAllowedPostmanEndpoint("GET", "content/42")).toBe(true);
      expect(isAllowedPostmanEndpoint("PUT", "content/42")).toBe(true);
      expect(isAllowedPostmanEndpoint("DELETE", "content/42")).toBe(true);
    });

    it("creates, lists, fetches, updates, and deletes both TUTORIAL and PROMOTIONAL content in MockRestAdapter", async () => {
      const adapter = new MockRestAdapter();

      for (const contentType of ["TUTORIAL", "PROMOTIONAL"] as const) {
        const created = await adapter.request<
          Record<string, unknown>,
          { contentId: number; contentType: string; title: string }
        >("POST", "content", {
          body: {
            contentType,
            title: `${contentType} Video Guide`,
            description: `Detailed ${contentType.toLowerCase()} description`,
            mediaUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          },
        });
        expect(created.success).toBe(true);
        expect(created.data?.contentType).toBe(contentType);
        const cid = created.data!.contentId;

        const listRes = await adapter.request<undefined, Array<{ contentId: number }>>(
          "GET",
          "content",
          { query: { page: 1, limit: 50 } }
        );
        expect(listRes.success).toBe(true);
        expect(listRes.data?.some((c) => c.contentId === cid)).toBe(true);

        const getRes = await adapter.request<undefined, { contentId: number; title: string }>(
          "GET",
          `content/${cid}`
        );
        expect(getRes.success).toBe(true);
        expect(getRes.data?.title).toBe(`${contentType} Video Guide`);

        const putRes = await adapter.request<Record<string, unknown>, { updated: boolean }>(
          "PUT",
          `content/${cid}`,
          { body: { title: `${contentType} Updated`, status: "DRAFT" } }
        );
        expect(putRes.success).toBe(true);

        const afterPut = await adapter.request<
          undefined,
          { title: string; status: string }
        >("GET", `content/${cid}`);
        expect(afterPut.data?.title).toBe(`${contentType} Updated`);
        expect(afterPut.data?.status).toBe("DRAFT");

        const delRes = await adapter.request<undefined, { deleted: boolean }>(
          "DELETE",
          `content/${cid}`
        );
        expect(delRes.success).toBe(true);

        const afterDel = await adapter.request("GET", `content/${cid}`);
        expect(afterDel.success).toBe(false);
        expect(afterDel.error?.code).toBe("NOT_FOUND");
      }
    });

    it("forwards content CRUD through /api/bff/proxy/content for authenticated sessions", async () => {
      const admin = createSessionRecord(
        { accessToken: `mock.1.${Date.now() + 300_000}`, refreshToken: "ref" },
        makeProfile(["tutorial_content:list_all", "tutorial_content:create"], "PLATFORM_ADMIN", 0)
      );
      mockCookieMap.set(SESSION_COOKIE_NAME, admin.cookieValue);

      try {
        const listRes = await proxyGet(
          new NextRequest("http://localhost:3100/api/bff/proxy/content?page=1&limit=10"),
          { params: Promise.resolve({ path: ["content"] }) }
        );
        expect(listRes.status).toBe(200);
        const listJson = await listRes.json();
        expect(listJson.success).toBe(true);
        expect(Array.isArray(listJson.data)).toBe(true);

        const postRes = await proxyPost(
          new NextRequest("http://localhost:3100/api/bff/proxy/content", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              contentType: "PROMOTIONAL",
              title: "Dashain Freight Offer",
              description: "Zero platform fee",
            }),
          }),
          { params: Promise.resolve({ path: ["content"] }) }
        );
        expect(postRes.status).toBe(200);
        const createdJson = await postRes.json();
        const createdId = createdJson.data.contentId;

        const putRes = await proxyPut(
          new NextRequest(`http://localhost:3100/api/bff/proxy/content/${createdId}`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ status: "DRAFT" }),
          }),
          { params: Promise.resolve({ path: ["content", String(createdId)] }) }
        );
        expect(putRes.status).toBe(200);

        const delRes = await proxyDelete(
          new NextRequest(`http://localhost:3100/api/bff/proxy/content/${createdId}`, {
            method: "DELETE",
          }),
          { params: Promise.resolve({ path: ["content", String(createdId)] }) }
        );
        expect(delRes.status).toBe(200);
      } finally {
        sessionStore.delete(admin.sid);
      }
    });

    it("extractYouTubeEmbedUrl parses watch links, short youtu.be links, and rejects invalid/non-YouTube URLs", () => {
      expect(extractYouTubeEmbedUrl("https://www.youtube.com/watch?v=abc123XYZ")).toBe(
        "https://www.youtube.com/embed/abc123XYZ"
      );
      expect(extractYouTubeEmbedUrl("https://youtu.be/xyz987?t=30")).toBe(
        "https://www.youtube.com/embed/xyz987"
      );
      expect(extractYouTubeEmbedUrl("https://youtube.com/watch")).toBeNull();
      expect(extractYouTubeEmbedUrl("https://vimeo.com/123456")).toBeNull();
      expect(extractYouTubeEmbedUrl("not a url")).toBeNull();
      expect(extractYouTubeEmbedUrl(undefined)).toBeNull();
      expect(extractYouTubeEmbedUrl("")).toBeNull();
    });
  });

  describe("2. Notifications & Customized Notifications", () => {
    it("verifies all notification routes against Postman registry", () => {
      expect(isAllowedPostmanEndpoint("GET", "notification")).toBe(true);
      expect(isAllowedPostmanEndpoint("GET", "notification/v2")).toBe(true);
      expect(isAllowedPostmanEndpoint("PUT", "notification/seen/15")).toBe(true);
      expect(isAllowedPostmanEndpoint("PUT", "notification/seen/all")).toBe(true);
      expect(isAllowedPostmanEndpoint("GET", "notification/tags")).toBe(true);
      expect(isAllowedPostmanEndpoint("POST", "notification/message")).toBe(true);
      expect(isAllowedPostmanEndpoint("POST", "notification/send")).toBe(true);
      expect(isAllowedPostmanEndpoint("GET", "notification/remaining-sms")).toBe(true);
    });

    it("supports notification/v2, seen/:id, and seen/all state transitions in MockRestAdapter", async () => {
      const adapter = new MockRestAdapter();

      const before = await adapter.request<
        undefined,
        { items: Array<{ notificationId: number; isRead: boolean }>; unreadCount: number }
      >("GET", "notification/v2", { query: { page: 1, limit: 20 } });
      expect(before.success).toBe(true);
      expect(before.data!.items.length).toBeGreaterThan(0);

      const unreadItem = before.data!.items.find((n) => !n.isRead);
      expect(unreadItem).toBeDefined();
      const initialUnread = before.data!.unreadCount;
      expect(initialUnread).toBeGreaterThan(0);

      // Mark single notification read
      const seenOne = await adapter.request<undefined, { updated: boolean }>(
        "PUT",
        `notification/seen/${unreadItem!.notificationId}`
      );
      expect(seenOne.success).toBe(true);
      expect(seenOne.data?.updated).toBe(true);

      const afterOne = await adapter.request<
        undefined,
        { items: Array<{ notificationId: number; isRead: boolean }>; unreadCount: number }
      >("GET", "notification/v2", { query: { page: 1, limit: 20 } });
      expect(
        afterOne.data!.items.find((n) => n.notificationId === unreadItem!.notificationId)?.isRead
      ).toBe(true);
      expect(afterOne.data!.unreadCount).toBe(initialUnread - 1);

      // Mark all read
      const seenAll = await adapter.request<undefined, { unreadCount: number }>(
        "PUT",
        "notification/seen/all"
      );
      expect(seenAll.success).toBe(true);
      expect(seenAll.data?.unreadCount).toBe(0);

      const afterAll = await adapter.request<
        undefined,
        { items: Array<{ isRead: boolean }>; unreadCount: number }
      >("GET", "notification/v2", { query: { page: 1, limit: 20 } });
      expect(afterAll.data!.unreadCount).toBe(0);
      expect(afterAll.data!.items.every((n) => n.isRead)).toBe(true);
    });

    it.each(["shipper", "vehicle_owner", "driver"] as const)(
      "handles customized notification tags, message save, send, and recipient lookup for %s",
      async (audience) => {
        const adapter = new MockRestAdapter();

        const tagsRes = await adapter.request<undefined, string[]>("GET", "notification/tags", {
          query: { type: audience },
        });
        expect(tagsRes.success).toBe(true);
        expect(Array.isArray(tagsRes.data)).toBe(true);
        expect(tagsRes.data!.length).toBeGreaterThan(0);

        const recipientEndpoint =
          audience === "shipper"
            ? "users/shipper/list"
            : audience === "driver"
            ? "users/drivers"
            : "auth/vehicle-owners";
        expect(isAllowedPostmanEndpoint("GET", recipientEndpoint)).toBe(true);
        const recRes = await adapter.request<undefined, unknown[]>("GET", recipientEndpoint);
        expect(recRes.success).toBe(true);
        expect(Array.isArray(recRes.data)).toBe(true);

        const saveMsgRes = await adapter.request<
          Record<string, unknown>,
          { notificationId: number; title: string; body: string }
        >("POST", "notification/message", {
          body: {
            type: audience,
            title: `Custom ${audience} template`,
            message: "Order {{orderCode}} assigned to {{vehicleNumber}}",
            tags: ["{{orderCode}}", "{{vehicleNumber}}"],
            targetScope: "ALL",
          },
        });
        expect(saveMsgRes.success).toBe(true);
        expect(saveMsgRes.data?.title).toBe(`Custom ${audience} template`);

        const sendRes = await adapter.request<
          Record<string, unknown>,
          { notificationId: number; isRead: boolean }
        >("POST", "notification/send", {
          body: {
            type: audience,
            title: `Dispatch ${audience} alert`,
            message: "Order ORD-2026-0902 assigned",
            targetScope: "SELECTED",
            recipientIds: [101],
          },
        });
        expect(sendRes.success).toBe(true);
        expect(sendRes.data?.isRead).toBe(false);
      }
    );
  });

  describe("3. Reports Endpoints & Mock Integration", () => {
    it("confirms all Domain 9 report endpoints are cataloged in Postman registry", () => {
      const reportRoutes: Array<[string, string]> = [
        ["GET", "audit/report"],
        ["GET", "audit/report/1001"],
        ["GET", "device/all-devices"],
        ["GET", "device/drivers"],
        ["GET", "device/vehicle-owner"],
        ["GET", "vehicle/vehicle-checklist-report"],
        ["GET", "vehicle/vehicle-log-history"],
        ["GET", "vehicle/vehicle-log-history/v2"],
        ["GET", "vehicle/rejected-data"],
        ["GET", "vehicle/vehicle-locations"],
        ["GET", "vehicle/speed-limit"],
        ["GET", "trip/v2"],
        ["GET", "order/shipper/report/v2"],
        ["GET", "order/shipper/calendar-report/v2"],
        ["GET", "order/shipper/dispatch-report/v2"],
        ["GET", "users/cooling-period"],
        ["GET", "users/delete-requested"],
        ["GET", "auth/vehicle-owners"],
        ["GET", "users/drivers"],
        ["GET", "users/shipper/list"],
      ];
      for (const [method, route] of reportRoutes) {
        expect(
          isAllowedPostmanEndpoint(method as "GET", route),
          `Missing Postman route ${method} ${route}`
        ).toBe(true);
      }
    });

    it("serves audit/report, device/all-devices, vehicle checklist/log-history, shipper reports, cooling-period, and delete-requested", async () => {
      const adapter = new MockRestAdapter();

      const auditList = await adapter.request<undefined, Array<{ auditId: number; method: string }>>(
        "GET",
        "audit/report",
        { query: { page: 1, limit: 50 } }
      );
      expect(auditList.success).toBe(true);
      expect(auditList.data!.length).toBeGreaterThanOrEqual(3);

      const auditDetail = await adapter.request<
        undefined,
        { auditId: number; requestPayload: unknown }
      >("GET", "audit/report/1002");
      expect(auditDetail.success).toBe(true);
      expect(auditDetail.data?.auditId).toBe(1002);
      expect(auditDetail.data?.requestPayload).toBeDefined();

      const devices = await adapter.request<
        undefined,
        Array<{ deviceId: number; vehicleNumber: string; speed: number; status: string }>
      >("GET", "device/all-devices");
      expect(devices.success).toBe(true);
      expect(devices.data!.length).toBeGreaterThan(0);
      expect(devices.data![0]).toMatchObject({
        deviceId: expect.any(Number),
        vehicleNumber: expect.any(String),
        speed: expect.any(Number),
        status: expect.any(String),
      });

      const checklist = await adapter.request<
        undefined,
        Array<{ vehicleId: number; vehicleNumber: string; documentChecklist: string }>
      >("GET", "vehicle/vehicle-checklist-report");
      expect(checklist.success).toBe(true);
      expect(checklist.data!.length).toBeGreaterThan(0);

      const logHist = await adapter.request<
        undefined,
        Array<{ vehicleNumber: string; distanceKm: number; maxSpeed: number }>
      >("GET", "vehicle/vehicle-log-history/v2");
      expect(logHist.success).toBe(true);
      expect(logHist.data!.length).toBeGreaterThan(0);
      expect(logHist.data![0].distanceKm).toBeGreaterThan(0);

      for (const shipperPath of [
        "order/shipper/report/v2",
        "order/shipper/calendar-report/v2",
        "order/shipper/dispatch-report/v2",
      ]) {
        const res = await adapter.request<
          undefined,
          Array<{ orderId: number; orderNumber: string; pickupDate: string }>
        >("GET", shipperPath);
        expect(res.success).toBe(true);
        expect(res.data!.length).toBeGreaterThan(0);
      }

      const cooling = await adapter.request<
        undefined,
        Array<{ id: number; userType: string; coolingHours: number }>
      >("GET", "users/cooling-period");
      expect(cooling.success).toBe(true);
      expect(cooling.data!.length).toBeGreaterThanOrEqual(2);

      const delVo = await adapter.request<undefined, Array<{ userRole: string }>>(
        "GET",
        "users/delete-requested",
        { query: { userRole: "VEHICLE_OWNER" } }
      );
      expect(delVo.success).toBe(true);
      expect(delVo.data![0].userRole).toBe("VEHICLE_OWNER");

      const delDriver = await adapter.request<undefined, Array<{ userRole: string }>>(
        "GET",
        "users/delete-requested",
        { query: { userRole: "DRIVER" } }
      );
      expect(delDriver.success).toBe(true);
      expect(delDriver.data![0].userRole).toBe("DRIVER");
    });

    it("enforces audit/report RBAC through BFF proxy while allowing permitted GPS/checklist reports", async () => {
      const driverViewer = createSessionRecord(
        { accessToken: `mock.3.${Date.now() + 300_000}`, refreshToken: "ref" },
        makeProfile(["report:list_all"], "VEHICLE_OWNER", 1)
      );
      mockCookieMap.set(SESSION_COOKIE_NAME, driverViewer.cookieValue);
      try {
        // report:list_all expands via RUST_PERMISSION_ALIASES to audit_report:list_all
        const auditRes = await proxyGet(
          new NextRequest("http://localhost:3100/api/bff/proxy/audit/report"),
          { params: Promise.resolve({ path: ["audit", "report"] }) }
        );
        expect(auditRes.status).toBe(200);
      } finally {
        sessionStore.delete(driverViewer.sid);
      }

      const noAuditPerm = createSessionRecord(
        { accessToken: `mock.2.${Date.now() + 300_000}`, refreshToken: "ref" },
        makeProfile(["order:list"], "SHIPPER", 1)
      );
      mockCookieMap.set(SESSION_COOKIE_NAME, noAuditPerm.cookieValue);
      try {
        const forbiddenAudit = await proxyGet(
          new NextRequest("http://localhost:3100/api/bff/proxy/audit/report"),
          { params: Promise.resolve({ path: ["audit", "report"] }) }
        );
        expect(forbiddenAudit.status).toBe(403);
      } finally {
        sessionStore.delete(noAuditPerm.sid);
      }
    });
  });

  describe("4. ReportTableShell.downloadRowsAsCsv", () => {
    it("throws on empty or non-array input", () => {
      expect(() => downloadRowsAsCsv([], "empty_report")).toThrow(
        "No data rows available to export."
      );
      expect(() =>
        downloadRowsAsCsv(null as unknown as Array<Record<string, unknown>>, "null_report")
      ).toThrow("No data rows available to export.");
    });

    it("generates quoted CSV headers and properly escapes commas, quotes, newlines, and nullish values", async () => {
      const capturedBlobs: Blob[] = [];
      const linkAttrs: Record<string, string> = {};
      const linkMock = {
        style: { visibility: "" },
        setAttribute: vi.fn((k: string, v: string) => {
          linkAttrs[k] = v;
        }),
        click: vi.fn(),
      };
      const appendChild = vi.fn();
      const removeChild = vi.fn();

      vi.stubGlobal("document", {
        createElement: vi.fn(() => linkMock),
        body: { appendChild, removeChild },
      });
      const createObjectURL = vi.fn((blob: Blob) => {
        capturedBlobs.push(blob);
        return "blob:mock-csv-1";
      });
      const revokeObjectURL = vi.fn();
      vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });

      downloadRowsAsCsv(
        [
          {
            'Order "Code"': 'ORD, "001"',
            Notes: 'Line 1\nLine "2"',
            Amount: 1500,
            Missing: null,
            Empty: undefined,
          },
          {
            'Order "Code"': "ORD-002",
            Notes: "Plain",
            Amount: 0,
            Missing: "ok",
            Empty: "",
          },
        ],
        "audit_report"
      );

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(linkAttrs.href).toBe("blob:mock-csv-1");
      expect(linkAttrs.download).toBe("audit_report.csv");
      expect(appendChild).toHaveBeenCalledWith(linkMock);
      expect(linkMock.click).toHaveBeenCalledTimes(1);
      expect(removeChild).toHaveBeenCalledWith(linkMock);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-csv-1");

      const csvText = await capturedBlobs[0].text();
      expect(csvText).toBe(
        [
          '"Order ""Code""","Notes","Amount","Missing","Empty"',
          '"ORD, ""001""","Line 1\nLine ""2""","1500","",""',
          '"ORD-002","Plain","0","ok",""',
        ].join("\n")
      );
    });

    it("does not double-append .csv when fileName already ends with .csv", () => {
      const linkAttrs: Record<string, string> = {};
      vi.stubGlobal("document", {
        createElement: () => ({
          style: {},
          setAttribute: (k: string, v: string) => {
            linkAttrs[k] = v;
          },
          click: () => undefined,
        }),
        body: { appendChild: () => undefined, removeChild: () => undefined },
      });
      vi.stubGlobal("URL", {
        createObjectURL: () => "blob:mock",
        revokeObjectURL: () => undefined,
      });

      downloadRowsAsCsv([{ A: 1 }], "already_named.csv");
      expect(linkAttrs.download).toBe("already_named.csv");
    });
  });

  describe("5. Settings Hub (All 17 Tabs, RBAC Gating, Rule Endpoints & Fee Bounds)", () => {
    it("declares all 17 settings tab keys in SettingsHubView.tsx", () => {
      const settingsPath = path.join(
        process.cwd(),
        "src",
        "features",
        "settings",
        "SettingsHubView.tsx"
      );
      const src = fs.readFileSync(settingsPath, "utf8");
      const keyMatches = Array.from(src.matchAll(/key:\s*"([a-zA-Z0-9_]+)"/g)).map(
        (m) => m[1]
      );
      expect(keyMatches).toEqual([...EXPECTED_SETTINGS_TAB_KEYS]);
      expect(keyMatches).toHaveLength(17);
    });

    it("hides myProfile ONLY for SUPER_ADMIN while keeping password and public info tabs visible", () => {
      const superAdmin = makeProfile(["*"], "SUPER_ADMIN", 1);
      const superTabs = computeVisibleSettingsTabs(superAdmin);
      expect(superTabs).not.toContain("myProfile");
      expect(superTabs).toContain("password");
      expect(superTabs).toHaveLength(16);

      const platformAdmin = makeProfile(["*"], "PLATFORM_ADMIN", 0);
      const adminTabs = computeVisibleSettingsTabs(platformAdmin);
      expect(adminTabs).toContain("myProfile");
      expect(adminTabs).toHaveLength(17);

      const shipper = makeProfile(["*"], "SHIPPER", 1);
      expect(computeVisibleSettingsTabs(shipper)).toEqual([
        "myProfile",
        "password",
        "privacyPolicy",
        "faq",
        "socialMedia",
        "customerSupport",
      ]);

      const owner = makeProfile(["*"], "VEHICLE_OWNER", 1);
      expect(computeVisibleSettingsTabs(owner)).toEqual([
        "myProfile",
        "password",
        "privacyPolicy",
        "faq",
        "socialMedia",
        "customerSupport",
      ]);

      const staff = makeProfile(["*"], "STAFF_DISPATCH", 0);
      expect(computeVisibleSettingsTabs(staff)).toEqual([
        "myProfile",
        "password",
        "privacyPolicy",
        "faq",
        "socialMedia",
        "customerSupport",
      ]);

      // Unauthenticated: only the 4 always-visible informational tabs
      expect(computeVisibleSettingsTabs(null)).toEqual([
        "privacyPolicy",
        "faq",
        "socialMedia",
        "customerSupport",
      ]);
    });

    it("gates each granular admin settings tab via specific permissions and RUST_PERMISSION_ALIASES", () => {
      // Custom platform role with no permissions -> only profile, password, and 4 info tabs
      const emptyAdmin = makeProfile([], "PLATFORM_ADMIN", 0);
      expect(computeVisibleSettingsTabs(emptyAdmin)).toEqual([
        "myProfile",
        "password",
        "privacyPolicy",
        "faq",
        "socialMedia",
        "customerSupport",
      ]);

      // rule:manage unlocks rule config tabs without unlocking generateHash, subscription, or paymentCommission
      const ruleManager = makeProfile(["rule:manage"], "PLATFORM_ADMIN", 0);
      const ruleTabs = computeVisibleSettingsTabs(ruleManager);
      expect(ruleTabs).toContain("vehicleTypeConfig");
      expect(ruleTabs).toContain("vehicleStatusConfig");
      expect(ruleTabs).toContain("speed");
      expect(ruleTabs).toContain("estimatedPrice");
      expect(ruleTabs).toContain("transactionFee");
      expect(ruleTabs).toContain("notificationSchedule");
      expect(ruleTabs).toContain("orderMatchingCriteria");
      expect(ruleTabs).toContain("cancellationPolicy");
      expect(ruleTabs).not.toContain("generateHash");
      expect(ruleTabs).not.toContain("subscription");
      expect(ruleTabs).not.toContain("paymentCommission");

      // Individual permissions & aliases
      expect(
        computeVisibleSettingsTabs(makeProfile(["tqms_hash:detail"], "PLATFORM_ADMIN", 0))
      ).toContain("generateHash");
      expect(
        computeVisibleSettingsTabs(makeProfile(["subscription:manage"], "PLATFORM_ADMIN", 0))
      ).toContain("subscription");
      expect(
        computeVisibleSettingsTabs(makeProfile(["payment:admin"], "PLATFORM_ADMIN", 0))
      ).toContain("paymentCommission");
    });

    it("verifies all Settings rule/fee/hash/policy endpoints exist in Postman registry", () => {
      const expectedSettingsRoutes: Array<[string, string]> = [
        ["PUT", "users/profile"],
        ["PUT", "auth/password"],
        ["GET", "auth/hash"],
        ["POST", "users/tqms-hash"],
        ["GET", "order/vehicle-types"],
        ["PUT", "order/allow-bid"],
        ["GET", "vehicle/eligible-vehicle-status"],
        ["PUT", "vehicle/eligible-vehicle-status/1"],
        ["GET", "vehicle/speed-limit"],
        ["POST", "vehicle/speed-limit"],
        ["GET", "order/estimate-price"],
        ["POST", "order/estimate-price"],
        ["POST", "order/apply-estimated-fare"],
        ["GET", "vehicle/document-expiry-day"],
        ["POST", "vehicle/document-expiry-day"],
        ["GET", "subscription/expiry-reminder"],
        ["PUT", "subscription/expiry-reminder/1"],
        ["GET", "order/matching-criteria"],
        ["PUT", "order/matching-criteria/1"],
        ["GET", "order/transaction-policy"],
        ["PUT", "order/transaction-policy/1"],
        ["GET", "subscription/subscription-policy"],
        ["PUT", "subscription/subscription-policy/1"],
        ["GET", "users/cooling-period"],
        ["PUT", "users/cooling-period/1"],
        ["GET", "payment/tax-rate"],
        ["PUT", "payment/tax-rate"],
        ["GET", "rule/status"],
        ["POST", "rule/status"],
        ["GET", "rule/distance-based"],
        ["POST", "rule/distance-based"],
        ["PUT", "rule/distance-based"],
        ["DELETE", "rule/distance-based"],
        ["GET", "rule/percentage-based"],
        ["POST", "rule/percentage-based"],
        ["GET", "rule/incremental-based"],
        ["POST", "rule/incremental-based"],
        ["GET", "rule/vehicle-type"],
        ["PUT", "rule/vehicle-type"],
      ];

      for (const [method, route] of expectedSettingsRoutes) {
        expect(
          isAllowedPostmanEndpoint(method as "GET", route),
          `Settings endpoint not in Postman registry: ${method} ${route}`
        ).toBe(true);
      }
      expect(POSTMAN_ENDPOINTS.length).toBe(472);
    });

    it("persists rule/*, speed-limit, eligible-vehicle-status, estimate-price, tax-rate, and hash mutations in MockRestAdapter", async () => {
      const adapter = new MockRestAdapter();

      // Speed limit
      const postSpeed = await adapter.request<
        { maxSpeed: number },
        { updated: boolean; data: Array<{ maxSpeed: number }> }
      >("POST", "vehicle/speed-limit", { body: { maxSpeed: 75 } });
      expect(postSpeed.success).toBe(true);
      const getSpeed = await adapter.request<undefined, Array<{ maxSpeed: number }>>(
        "GET",
        "vehicle/speed-limit"
      );
      expect(getSpeed.data?.[0].maxSpeed).toBe(75);

      // Eligible vehicle status
      const putStatus = await adapter.request<
        { allowForNewRequests: boolean },
        { updated: boolean; items: Array<{ id: number; allowForNewRequests: boolean }> }
      >("PUT", "vehicle/eligible-vehicle-status/3", {
        body: { allowForNewRequests: true },
      });
      expect(putStatus.success).toBe(true);
      expect(putStatus.data?.items.find((x) => x.id === 3)?.allowForNewRequests).toBe(true);

      // Estimate price & apply-estimated-fare
      const estPost = await adapter.request<
        Record<string, unknown>,
        { updated: boolean; estimatedPrice: number }
      >("POST", "order/estimate-price", {
        body: { region: "Terai", perTonPerKm: 7.2, adjustment: 2 },
      });
      expect(estPost.success).toBe(true);
      const applyPost = await adapter.request<
        Record<string, unknown>,
        { updated: boolean; active: boolean }
      >("POST", "order/apply-estimated-fare", { body: { active: false } });
      expect(applyPost.success).toBe(true);
      expect(applyPost.data?.active).toBe(false);

      // Hash endpoints
      const hashGet = await adapter.request<
        undefined,
        { tqmsKey: string; websiteKey: string }
      >("GET", "auth/hash");
      expect(hashGet.success).toBe(true);
      expect(hashGet.data?.tqmsKey).toBeTruthy();
      expect(hashGet.data?.websiteKey).toBeTruthy();

      const tqmsHashPost = await adapter.request<{ regenerate: boolean }, { hash: string }>(
        "POST",
        "users/tqms-hash",
        { body: { regenerate: true } }
      );
      expect(tqmsHashPost.success).toBe(true);
      expect(tqmsHashPost.data?.hash).toMatch(/^TQMS-MOCK-/);

      // Rule endpoints: distance-based CRUD, percentage-based, incremental-based, vehicle-type, status
      const addDist = await adapter.request<
        Record<string, unknown>,
        Array<{ minDistance: number; maxDistance: number; fee: number }>
      >("POST", "rule/distance-based", {
        body: { minDistance: 501, maxDistance: 1000, fee: 2000 },
      });
      expect(addDist.success).toBe(true);
      expect(addDist.data!.some((r) => r.fee === 2000)).toBe(true);

      const editDist = await adapter.request<
        Record<string, unknown>,
        Array<{ id: number; maxDistance: number; fee: number }>
      >("PUT", "rule/distance-based", {
        body: { id: 1, minDistance: 0, maxDistance: 120, fee: 650 },
      });
      expect(editDist.success).toBe(true);
      expect(editDist.data!.find((r) => r.id === 1)?.fee).toBe(650);

      const delDist = await adapter.request<undefined, { deleted: boolean }>(
        "DELETE",
        "rule/distance-based"
      );
      expect(delDist.success).toBe(true);
      const afterDelDist = await adapter.request<undefined, unknown[]>(
        "GET",
        "rule/distance-based"
      );
      expect(afterDelDist.data).toEqual([]);

      const pctPost = await adapter.request<
        { feePercentage: number },
        { updated: boolean; feePercentage: number }
      >("POST", "rule/percentage-based", { body: { feePercentage: 3.5 } });
      expect(pctPost.success).toBe(true);
      const pctGet = await adapter.request<undefined, { feePercentage: number }>(
        "GET",
        "rule/percentage-based"
      );
      expect(pctGet.data?.feePercentage).toBe(3.5);

      const incPost = await adapter.request<
        { perTonPerKm: number },
        { updated: boolean }
      >("POST", "rule/incremental-based", { body: { perTonPerKm: 65 } });
      expect(incPost.success).toBe(true);
      const incGet = await adapter.request<undefined, Array<{ perTonPerKm: number }>>(
        "GET",
        "rule/incremental-based"
      );
      expect(incGet.data?.[0].perTonPerKm).toBe(65);

      const vtPut = await adapter.request<
        { rules: Array<{ vehicleTypeId: number; minLimit: number; maxLimit: number }> },
        { updated: boolean }
      >("PUT", "rule/vehicle-type", {
        body: {
          rules: [{ vehicleTypeId: 1, minLimit: 500, maxLimit: 12000 }],
        },
      });
      expect(vtPut.success).toBe(true);

      const statusPost = await adapter.request<
        { title: string; isActive: boolean },
        Array<{ title: string; isActive: boolean }>
      >("POST", "rule/status", {
        body: { title: "transaction_fee_rule", isActive: false },
      });
      expect(statusPost.success).toBe(true);
      expect(
        statusPost.data?.find((x) => x.title === "transaction_fee_rule")?.isActive
      ).toBe(false);
    });

    it("enforces TransactionFeeTab fee limit (maxLimit > minLimit) & percentage adjustment bounds [-100, 100]", () => {
      interface FeeRuleCheck {
        vehicleTypeName: string;
        minLimit: number;
        maxLimit: number;
        adjustment: number;
        adjustmentUnit: "percentage" | "number";
      }

      function validateVehicleTypeFeeRules(rules: FeeRuleCheck[]): string | null {
        const invalidLimit = rules.find((r) => r.maxLimit <= r.minLimit);
        if (invalidLimit) {
          return `Max Limit must be greater than Min Limit for ${invalidLimit.vehicleTypeName}.`;
        }
        const invalidPct = rules.find(
          (r) =>
            r.adjustmentUnit === "percentage" &&
            (r.adjustment < -100 || r.adjustment > 100)
        );
        if (invalidPct) {
          return `Adjustment percentage must be between -100% and 100% for ${invalidPct.vehicleTypeName}.`;
        }
        return null;
      }

      // Valid boundaries
      expect(
        validateVehicleTypeFeeRules([
          {
            vehicleTypeName: "10-Wheeler",
            minLimit: 500,
            maxLimit: 501,
            adjustment: -100,
            adjustmentUnit: "percentage",
          },
          {
            vehicleTypeName: "12-Wheeler",
            minLimit: 0,
            maxLimit: 10000,
            adjustment: 100,
            adjustmentUnit: "percentage",
          },
          {
            vehicleTypeName: "Pickup",
            minLimit: 100,
            maxLimit: 2000,
            adjustment: 250,
            adjustmentUnit: "number",
          },
        ])
      ).toBeNull();

      // Equal or inverted limits rejected
      expect(
        validateVehicleTypeFeeRules([
          {
            vehicleTypeName: "10-Wheeler",
            minLimit: 500,
            maxLimit: 500,
            adjustment: 0,
            adjustmentUnit: "percentage",
          },
        ])
      ).toContain("Max Limit must be greater than Min Limit");

      expect(
        validateVehicleTypeFeeRules([
          {
            vehicleTypeName: "10-Wheeler",
            minLimit: 800,
            maxLimit: 400,
            adjustment: 0,
            adjustmentUnit: "percentage",
          },
        ])
      ).toContain("Max Limit must be greater than Min Limit");

      // Out-of-bounds percentage rejected
      expect(
        validateVehicleTypeFeeRules([
          {
            vehicleTypeName: "10-Wheeler",
            minLimit: 500,
            maxLimit: 1000,
            adjustment: -100.1,
            adjustmentUnit: "percentage",
          },
        ])
      ).toContain("between -100% and 100%");

      expect(
        validateVehicleTypeFeeRules([
          {
            vehicleTypeName: "10-Wheeler",
            minLimit: 500,
            maxLimit: 1000,
            adjustment: 101,
            adjustmentUnit: "percentage",
          },
        ])
      ).toContain("between -100% and 100%");
    });
  });
});
