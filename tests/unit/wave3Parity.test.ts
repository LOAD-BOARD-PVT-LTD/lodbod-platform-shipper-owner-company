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
} from "@/app/api/bff/proxy/[...path]/route";
import { MockRestAdapter } from "@/core/adapters/mock/mockRestAdapter";
import { convertAdToBs, convertBsToAd } from "@/features/shared/components/NepaliDateInput";
import { loadDashboardData } from "@/core/auth/loadDashboard";
import { hasPermission } from "@/core/auth/rbac";
import {
  createSessionRecord,
  SESSION_COOKIE_NAME,
  sessionStore,
} from "@/core/auth/session";
import {
  getCachedReferenceData,
  isAuthRequiredReferenceKind,
  REFERENCE_KINDS,
  referenceTagFor,
} from "@/core/cache/referenceCache";
import type { RoleCode, UserProfile } from "@/core/contracts/auth";
import { normalizePaymentPartner, normalizeSubscriptionPlan } from "@/features/billing-refunds/billingNormalizers";
import {
  normalizeCheckpoint,
  normalizeShiftRequest,
  normalizeTqmsUserRow,
  normalizeTrip,
  normalizeVehicle,
  normalizeVehicleType,
} from "@/features/fleet/api/fleetNormalizers";
import {
  extractListTotal,
  normalizeRequestOrderList,
} from "@/features/orders/orderUtils";
import {
  normalizeDriver,
  normalizePlatformUser,
  normalizeShipper,
  normalizeVehicleOwner,
} from "@/features/users-roles/normalizers";

function makeProfile(
  permissions: unknown,
  roleCode: RoleCode = "SHIPPER",
  systemDefault = 1
): UserProfile {
  return {
    user: {
      userId: 55,
      firstName: "Wave",
      lastName: "Tester",
      email: "wave3@lodbod.test",
      contactNumber: "9801000055",
      isApproved: true,
      roles: [{ roleId: 5, roleName: roleCode, roleCode, systemDefault }],
      permissions: permissions as string[],
    },
  };
}

describe("Wave 3 RBAC, Dashboard, Reference Cache & M4-M7 Normalizers", () => {
  const originalDriver = process.env.BACKEND_DRIVER;

  beforeEach(() => {
    mockCookieMap.clear();
    mockAuthCtx = null;
    process.env.BACKEND_DRIVER = "mock";
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env.BACKEND_DRIVER = originalDriver;
    vi.unstubAllGlobals();
  });

  describe("hasPermission fail-closed & audit/report BFF RBAC", () => {
    it.each([
      ["empty permissions on SHIPPER", makeProfile([], "SHIPPER", 1)],
      ["empty permissions on SUPER_ADMIN", makeProfile([], "SUPER_ADMIN", 1)],
      ["empty permissions on custom role", makeProfile([], "PLATFORM_ADMIN_CUSTOM", 0)],
      ["undefined permissions", makeProfile(undefined, "PLATFORM_ADMIN", 0)],
      ["null permissions", makeProfile(null, "PLATFORM_ADMIN", 0)],
      ["missing user", {} as UserProfile],
    ])("fails closed for %s", (_label, profile) => {
      expect(hasPermission(profile, "audit_report:list_all")).toBe(false);
      expect(hasPermission(profile, "order:list")).toBe(false);
      expect(hasPermission(profile, "*")).toBe(false);
    });

    it("enforces audit/report RBAC on /api/bff/proxy/audit/report and audit/report/:id", async () => {
      // 1. Unauthenticated -> 401
      const unauthReq = new NextRequest("http://localhost:3100/api/bff/proxy/audit/report");
      const unauthRes = await proxyGet(unauthReq, {
        params: Promise.resolve({ path: ["audit", "report"] }),
      });
      expect(unauthRes.status).toBe(401);

      // 2. Shipper without audit/report permissions -> 403 FORBIDDEN
      const shipper = createSessionRecord(
        { accessToken: `mock.55.${Date.now() + 300_000}`, refreshToken: "ref" },
        makeProfile(["order:list"], "SHIPPER")
      );
      mockCookieMap.set(SESSION_COOKIE_NAME, shipper.cookieValue);
      try {
        const forbiddenList = await proxyGet(
          new NextRequest("http://localhost:3100/api/bff/proxy/audit/report"),
          { params: Promise.resolve({ path: ["audit", "report"] }) }
        );
        expect(forbiddenList.status).toBe(403);
        expect((await forbiddenList.json()).error?.code).toBe("FORBIDDEN");

        const forbiddenDetail = await proxyGet(
          new NextRequest("http://localhost:3100/api/bff/proxy/audit/report/12"),
          { params: Promise.resolve({ path: ["audit", "report", "12"] }) }
        );
        expect(forbiddenDetail.status).toBe(403);
        expect((await forbiddenDetail.json()).error?.code).toBe("FORBIDDEN");
      } finally {
        sessionStore.delete(shipper.sid);
      }

      // 3. Admin with audit_report:list_all -> 200 OK
      const auditor = createSessionRecord(
        { accessToken: `mock.1.${Date.now() + 300_000}`, refreshToken: "ref" },
        makeProfile(["audit_report:list_all", "audit_report:detail"], "PLATFORM_ADMIN", 0)
      );
      mockCookieMap.set(SESSION_COOKIE_NAME, auditor.cookieValue);
      try {
        const allowedList = await proxyGet(
          new NextRequest("http://localhost:3100/api/bff/proxy/audit/report"),
          { params: Promise.resolve({ path: ["audit", "report"] }) }
        );
        expect(allowedList.status).toBe(200);
        const listJson = await allowedList.json();
        expect(listJson.success).toBe(true);
      } finally {
        sessionStore.delete(auditor.sid);
      }
    });
  });

  describe("DashboardSummaryDto 4 live summary table normalizers", () => {
    it("populates vehicleOwnerSummary, tripSummary, shipperSummary, and driverSummary in loadDashboardData", async () => {
      mockAuthCtx = {
        accessToken: `mock.1.${Date.now() + 300_000}`,
        session: {
          sid: "dash-sid-1",
          profile: makeProfile(["*"], "PLATFORM_ADMIN", 0),
        },
      };

      const summary = await loadDashboardData();
      expect(summary).not.toBeNull();
      expect(Array.isArray(summary?.vehicleOwnerSummary)).toBe(true);
      expect(summary!.vehicleOwnerSummary!.length).toBeGreaterThan(0);
      expect(summary!.vehicleOwnerSummary![0]).toMatchObject({
        id: expect.any(Number),
        name: expect.any(String),
        contactNumber: expect.any(String),
        ownerType: expect.any(String),
        status: expect.any(String),
      });

      expect(Array.isArray(summary?.tripSummary)).toBe(true);
      expect(summary!.tripSummary!.length).toBeGreaterThan(0);
      expect(summary!.tripSummary![0]).toMatchObject({
        id: expect.any(Number),
        tripNumber: expect.any(String),
        vehicleNumber: expect.any(String),
        from: expect.any(String),
        to: expect.any(String),
        tripStatus: expect.any(String),
      });

      expect(Array.isArray(summary?.shipperSummary)).toBe(true);
      expect(summary!.shipperSummary!.length).toBeGreaterThan(0);
      expect(summary!.shipperSummary![0]).toMatchObject({
        id: expect.any(Number),
        name: expect.any(String),
        contactNumber: expect.any(String),
        status: expect.any(String),
      });

      expect(Array.isArray(summary?.driverSummary)).toBe(true);
      expect(summary!.driverSummary!.length).toBeGreaterThan(0);
      expect(summary!.driverSummary![0]).toMatchObject({
        id: expect.any(Number),
        name: expect.any(String),
        contactNumber: expect.any(String),
        assignedVehicle: expect.any(String),
        vehicleOwner: expect.any(String),
        status: expect.any(String),
      });
    });
  });

  describe("REFERENCE_KINDS & getCachedReferenceData", () => {
    it("exposes all Wave 1 reference kinds and marks shippers as auth-required", () => {
      for (const expected of [
        "administrative-divisions",
        "divisions",
        "vehicle-categories",
        "vehicle-types",
        "units",
        "plate-colors",
        "insurance-companies",
        "policy-types",
        "sthaniya",
        "shippers",
      ] as const) {
        expect(REFERENCE_KINDS).toContain(expected);
        expect(referenceTagFor(expected)).toBe(`ref:${expected}`);
      }
      expect(isAuthRequiredReferenceKind("shippers")).toBe(true);
      expect(isAuthRequiredReferenceKind("plate-colors")).toBe(false);
    });

    it.each([
      ["plate-colors"],
      ["insurance-companies"],
      ["policy-types"],
      ["sthaniya"],
      ["shippers"],
    ] as const)("loads and caches %s in mock mode", async (kind) => {
      const data = await getCachedReferenceData(kind, `mock.1.${Date.now() + 60_000}`);
      expect(Array.isArray(data)).toBe(true);
      expect((data as unknown[]).length).toBeGreaterThan(0);
    });

    it("fails closed to [] in rust mode when no accessToken is present for non-division kinds", async () => {
      process.env.BACKEND_DRIVER = "rust";
      const data = await getCachedReferenceData("shippers");
      expect(data).toEqual([]);
    });
  });

  describe("M4-M7 normalizers", () => {
    it("normalizes nested order request rows and list totals (M4)", () => {
      const payload = {
        total: 42,
        items: [
          {
            orderId: 301,
            needNumber: "NEED-301",
            requestNumber: "REQ-801",
            orderType: "fixed_vehicle",
            createdRole: "Shipper",
            createdUser: "Himal Steel",
            weight: 22,
            unit: "Ton",
            vehicleType: { typeName: "12-Wheeler" },
            bestBidPrice: 68000,
            vehicleSpecification: [
              {
                vehicleSpecificationId: 801,
                requestNumber: "REQ-801",
                locationSpecification: [
                  {
                    pickupLocation: [
                      {
                        streetAddress: "Dry Port",
                        administrativeDivision: {
                          municipality: "Birgunj",
                          district: "Parsa",
                          state: "Madhesh",
                        },
                        date: "2026-12-30",
                      },
                    ],
                    deliveryLocation: [
                      {
                        locationName: "Kalanki, Kathmandu",
                        date: "2026-12-31",
                      },
                    ],
                  },
                ],
              },
            ],
            noOfBids: 3,
            status: "bidding_in_progress",
            shipmentMaterials: ["Steel", "Rods"],
          },
        ],
      };

      expect(extractListTotal(payload, 0)).toBe(42);
      const rows = normalizeRequestOrderList(payload);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        orderId: 301,
        vehicleSpecificationId: 801,
        needNumber: "NEED-301",
        requestNumber: "REQ-801",
        vehicleTypeName: "12-Wheeler",
        pickup: "Dry Port, Birgunj, Parsa, Madhesh",
        drop: "Kalanki, Kathmandu",
        createdBy: "Shipper (Himal Steel)",
        weightLabel: "22 Ton",
        bestBidPrice: 68000,
        orderType: "Fixed Vehicle",
        noOfBids: 3,
        status: "bidding_in_progress",
        shipmentMaterials: ["Steel", "Rods"],
      });
    });

    it("normalizes fleet M5 payloads (vehicle owners array, dual-unit vehicleType, JSON trip locations, TQMS row)", () => {
      const veh = normalizeVehicle({
        vehicleId: 88,
        vehicleNumber: "Ba 2 Kha 4455",
        plateType: "ZONAL",
        plateColor: { plateColorId: 2, colorName: "Black" },
        sthaniya: [{ sthaniyaSanghId: 3, sthaniyaSanghName: "Lalitpur" }],
        vehicleOwner: [
          {
            vehicleOwnerId: 12,
            ownerName: "Sagarmatha Transport",
            isMainPaperOwner: true,
            isDriver: true,
            vehicleApproval: "edit_requested",
          },
        ],
        documents: {
          blueBookDocument: { expiryDate: "2028-01-01" },
          insuranceDocument: { expiryDate: "2027-06-01" },
        },
      });
      expect(veh.approvalStatus).toBe("EDIT_REQUESTED");
      expect(veh.driverName).toBe("Self Driver");
      expect(veh.plateColor).toBe("Black");
      expect(veh.sthaniyaName).toBe("Lalitpur");
      expect(veh.blueBookExpiry).toBe("2028-01-01");

      const vt = normalizeVehicleType({
        vehicleTypeId: 7,
        typeName: "Tipper",
        vehicleCategoryId: 2,
        tiresNumber: 10,
        vehicleCapacityValue: 16,
        vehicleCapacityUnit: { unitId: 1, unitName: "Ton" },
        dimensionUnit: { unitId: 4, unitName: "ft" },
        length: 20,
        breadth: 8,
        height: 6,
      });
      expect(vt.tireCount).toBe(10);
      expect(vt.dimensionUnitId).toBe(4);
      expect(vt.dimensionUnitName).toBe("ft");
      expect(vt.widthFt).toBe(8);

      const trip = normalizeTrip({
        trip: {
          tripId: 91,
          tripNumber: "TRP-91",
          locationFrom: JSON.stringify({ location: "Hetauda", lat: 27.42, lng: 85.03 }),
          locationTo: JSON.stringify({ location: "Kathmandu", lat: 27.71, lng: 85.32 }),
          tripStatus: "journey_started",
        },
        vehicleNumber: "Na 5 Kha 1001",
      });
      expect(trip.tripId).toBe(91);
      expect(trip.vehicleNumber).toBe("Na 5 Kha 1001");
      expect(trip.pickupLocation).toBe("Hetauda");
      expect(trip.deliveryLocation).toBe("Kathmandu");

      const shift = normalizeShiftRequest({
        vehicleChangeRequestId: 19,
        tripId: 91,
        previousVehicle: {
          vehicleNumber: "Na 5 Kha 1001",
          vehicleOwner: [{ ownerType: "BENEFICIARY", ownerName: "Narayani Fleet" }],
        },
        requestedVehicleNumber: "Na 6 Kha 2002",
        status: "accepted",
      });
      expect(shift.shiftRequestId).toBe(19);
      expect(shift.vehicleOwnerName).toBe("Narayani Fleet");
      expect(shift.status).toBe("APPROVED");

      const cp = normalizeCheckpoint({
        virtualCheckpointId: 5,
        checkPointName: "Mugling",
        streetAddress: "Mugling Bazaar",
        address: { municipality: "Ichchhakamana", district: "Chitwan", state: "Bagmati" },
        location: { coordinates: [27.85, 84.56] },
        radius: 450,
      });
      expect(cp.checkpointId).toBe(5);
      expect(cp.address).toContain("Mugling Bazaar");
      expect(cp.latitude).toBe(27.85);

      const tqms = normalizeTqmsUserRow({
        userId: 77,
        tqmsId: "TQ-77",
        firstName: "Hari",
        lastName: "Basnet",
        contactNumber: "9841000077",
        vehicleNumber: "Ba 1 Kha 7777",
        tqmsVerified: true,
      });
      expect(tqms.name).toBe("Hari Basnet");
      expect(tqms.status).toBe("APPROVED");
    });

    it("normalizes M6 users-roles & M7 billing edge payloads", () => {
      const shipper = normalizeShipper({
        shipperId: 14,
        userId: {
          userId: 40,
          firstName: "Anita",
          lastName: "Karki",
          email: "anita@cargo.test",
          contactNumber: "9802000014",
          isApproved: true,
          company: { companyName: "Everest Cement", companyContactNumber: "015500112" },
        },
        tripAccess: true,
        normalBid: false,
        platformDepth: true,
        contractShipper: true,
      });
      expect(shipper.userId).toBe(40);
      expect(shipper.companyName).toBe("Everest Cement");
      expect(shipper.normalBid).toBe(false);
      expect(shipper.platformDepth).toBe(true);
      expect(shipper.contractShipper).toBe(true);

      const owner = normalizeVehicleOwner({
        vehicleOwnerId: 21,
        userId: {
          userId: 41,
          firstName: "Bikash",
          lastName: "Tamang",
          contactNumber: "9803000021",
          point: 520,
          isApproved: true,
        },
        contractOwner: true,
        totalBids: 19,
      });
      expect(owner.contractOwner).toBe(true);
      expect(owner.completedBids).toBe(19);
      expect(owner.pointsBalance).toBe(520);

      const driver = normalizeDriver({
        driverId: 33,
        firstName: "Kiran",
        lastName: "Magar",
        contactNumber: "9804000033",
        assignedVehicle: { vehicleNumber: "Ba 3 Kha 8899" },
        bidAuthority: true,
      });
      expect(driver.assignedVehicleNumber).toBe("Ba 3 Kha 8899");
      expect(driver.bidAuthority).toBe(true);

      const staffUser = normalizePlatformUser({
        userId: 50,
        firstName: "Staff",
        lastName: "One",
        email: "staff1@cargo.test",
        contactNumber: "9805000050",
        staff: {
          shipperUser: {
            company: { companyName: "Everest Cement" },
          },
        },
        roles: ["STAFF_DISPATCH"],
      });
      expect(staffUser.shipperName).toBe("Everest Cement");
      expect(staffUser.roles[0].roleCode).toBe("STAFF_DISPATCH");

      const plan = normalizeSubscriptionPlan({
        plan_id: 1,
        plan_code: "silver",
        display_name: "Silver",
        taxable: false,
        prices: [{ plan_price_id: 10, duration: "six_months", price: "6000" }],
      });
      expect(plan.tier).toBe("silver");
      expect(plan.prices[0].VATRate).toBe(0);
      expect(plan.prices[0].duration).toBe("Six months");

      const partner = normalizePaymentPartner({
        payment_partner_id: 2,
        name: "Nepal Pay",
        commission_type: "flat",
        commission_rules: [{ commission_value: 25 }],
        status: "ACTIVE",
      });
      expect(partner.commissionType).toBe("FLAT");
      expect(partner.commissionValue).toBe(25);
      expect(partner.status).toBe(true);

      const adapter = new MockRestAdapter();
      expect(adapter.driver).toBe("mock");
    });
  });

  describe("Gate 2 permanent regression guards", () => {
    it("enforces method-aware BFF proxy RBAC (read-only list permissions allow GET 200 but block POST/DELETE with 403)", async () => {
      const readOnly = createSessionRecord(
        { accessToken: `mock.1.${Date.now() + 300_000}`, refreshToken: "ref" },
        makeProfile(
          ["user:list_all", "role:list_all", "audit_report:list_all"],
          "PLATFORM_ADMIN",
          0
        )
      );
      mockCookieMap.set(SESSION_COOKIE_NAME, readOnly.cookieValue);

      try {
        // Allowed GETs
        const getUsers = await proxyGet(
          new NextRequest("http://localhost:3100/api/bff/proxy/users/new-user"),
          { params: Promise.resolve({ path: ["users", "new-user"] }) }
        );
        expect(getUsers.status).toBe(200);

        const getRoles = await proxyGet(
          new NextRequest("http://localhost:3100/api/bff/proxy/roles"),
          { params: Promise.resolve({ path: ["roles"] }) }
        );
        expect(getRoles.status).toBe(200);

        const getAudit = await proxyGet(
          new NextRequest("http://localhost:3100/api/bff/proxy/audit/report"),
          { params: Promise.resolve({ path: ["audit", "report"] }) }
        );
        expect(getAudit.status).toBe(200);

        // Forbidden mutations
        const postUser = await proxyPost(
          new NextRequest("http://localhost:3100/api/bff/proxy/users/new-user", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ firstName: "X", lastName: "Y", email: "x@y.test" }),
          }),
          { params: Promise.resolve({ path: ["users", "new-user"] }) }
        );
        expect(postUser.status).toBe(403);
        expect((await postUser.json()).error?.code).toBe("FORBIDDEN");

        const deleteRole = await proxyDelete(
          new NextRequest("http://localhost:3100/api/bff/proxy/roles/1", {
            method: "DELETE",
          }),
          { params: Promise.resolve({ path: ["roles", "1"] }) }
        );
        expect(deleteRole.status).toBe(403);
        expect((await deleteRole.json()).error?.code).toBe("FORBIDDEN");

        const postRole = await proxyPost(
          new NextRequest("http://localhost:3100/api/bff/proxy/roles", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ roleName: "Rogue", permissions: ["*"] }),
          }),
          { params: Promise.resolve({ path: ["roles"] }) }
        );
        expect(postRole.status).toBe(403);
        expect((await postRole.json()).error?.code).toBe("FORBIDDEN");

        const postAudit = await proxyPost(
          new NextRequest("http://localhost:3100/api/bff/proxy/audit/report", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          }),
          { params: Promise.resolve({ path: ["audit", "report"] }) }
        );
        expect(postAudit.status).toBe(403);
        expect(["FORBIDDEN", "CONTRACT_VIOLATION"]).toContain(
          (await postAudit.json()).error?.code
        );
      } finally {
        sessionStore.delete(readOnly.sid);
      }
    });

    it("rejects invalid BS and AD calendar rollovers in NepaliDateInput helpers", () => {
      expect(convertBsToAd("2083-13-01")).toBeNull();
      expect(convertBsToAd("2083-02-33")).toBeNull();
      expect(convertAdToBs("2026-02-30")).toBe("");
    });

    it("persists PUT/DELETE content/:id, returns array for rule/status, filters PP payment logs, supports multi-role users/new-user, and falls back username on vehicle-owner-signup", async () => {
      const adapter = new MockRestAdapter();

      // 1. PUT & DELETE content/:id persistence
      const created = await adapter.request<
        { title: string; description: string; contentType: string },
        { contentId: number; title: string }
      >("POST", "content", {
        body: { title: "Gate2 Tutorial", description: "Initial", contentType: "TUTORIAL" },
      });
      expect(created.success).toBe(true);
      const cid = created.data!.contentId;

      const updated = await adapter.request<{ title: string }, { updated: boolean }>(
        "PUT",
        `content/${cid}`,
        { body: { title: "Gate2 Tutorial Updated" } }
      );
      expect(updated.success).toBe(true);

      const fetched = await adapter.request<undefined, { title: string }>(
        "GET",
        `content/${cid}`
      );
      expect(fetched.success).toBe(true);
      expect(fetched.data?.title).toBe("Gate2 Tutorial Updated");

      const deleted = await adapter.request<undefined, { deleted: boolean }>(
        "DELETE",
        `content/${cid}`
      );
      expect(deleted.success).toBe(true);

      const afterDelete = await adapter.request("GET", `content/${cid}`);
      expect(afterDelete.success).toBe(false);
      expect(afterDelete.error?.code).toBe("NOT_FOUND");

      // 2. GET/POST rule/status array shape
      const getStatuses = await adapter.request<undefined, Array<{ title: string; isActive: boolean }>>(
        "GET",
        "rule/status"
      );
      expect(getStatuses.success).toBe(true);
      expect(Array.isArray(getStatuses.data)).toBe(true);
      expect(getStatuses.data!.length).toBeGreaterThan(0);

      const postStatuses = await adapter.request<
        { title: string; isActive: boolean },
        Array<{ title: string; isActive: boolean }>
      >("POST", "rule/status", {
        body: { title: "distance_based_rule", isActive: false },
      });
      expect(postStatuses.success).toBe(true);
      expect(Array.isArray(postStatuses.data)).toBe(true);
      expect(
        postStatuses.data!.find((r) => r.title === "distance_based_rule")?.isActive
      ).toBe(false);

      // 3. GET payment/payment-log?table=PP returns only POINT_PURCHASE rows
      const ppLogs = await adapter.request<undefined, Array<{ paymentType: string }>>(
        "GET",
        "payment/payment-log",
        { query: { table: "PP" } }
      );
      expect(ppLogs.success).toBe(true);
      expect(Array.isArray(ppLogs.data)).toBe(true);
      expect(ppLogs.data!.length).toBeGreaterThan(0);
      expect(ppLogs.data!.every((p) => p.paymentType === "POINT_PURCHASE")).toBe(true);

      // 4. POST users/new-user with roles: [2, 3]
      const multiRoleUser = await adapter.request<
        { firstName: string; lastName: string; email: string; contactNumber: string; roles: number[] },
        { roles: Array<{ roleId: number }> }
      >("POST", "users/new-user", {
        body: {
          firstName: "Multi",
          lastName: "Role",
          email: "multirole@lodbod.test",
          contactNumber: "9801999888",
          roles: [2, 3],
        },
      });
      expect(multiRoleUser.success).toBe(true);
      expect(multiRoleUser.data?.roles.map((r) => r.roleId)).toEqual([2, 3]);

      // 5. POST auth/vehicle-owner-signup without email sets username to contactNumber
      const voSignup = await adapter.request<
        { firstName: string; lastName: string; contactNumber: string; vehicleOwnerCategory: string },
        { registered: boolean; username: string }
      >("POST", "auth/vehicle-owner-signup", {
        body: {
          firstName: "Owner",
          lastName: "NoEmail",
          contactNumber: "9801888777",
          vehicleOwnerCategory: "COMPANY",
        },
      });
      expect(voSignup.success).toBe(true);
      expect(voSignup.data?.username).toBe("9801888777");
    });

    it("unwraps nested o.user fields in normalizeTqmsUserRow and keeps PLATFORM_ADMIN empty permissions fail-closed", () => {
      const tqms = normalizeTqmsUserRow({
        tqmsUserId: 109,
        user: {
          userId: 501,
          firstName: "Niraj",
          lastName: "Adhikari",
          contactNumber: "9841555666",
          vehicleNumber: "Ba Pra-03-001-Kha-9988",
          vehicleOwnerType: "COMPANY",
        },
      });
      expect(tqms.id).toBe(109);
      expect(tqms.userId).toBe(501);
      expect(tqms.name).toBe("Niraj Adhikari");
      expect(tqms.contactNumber).toBe("9841555666");
      expect(tqms.vehicleNumber).toBe("Ba Pra-03-001-Kha-9988");
      expect(tqms.ownerType).toBe("COMPANY");

      const emptyPlatformAdmin = makeProfile([], "PLATFORM_ADMIN", 0);
      expect(hasPermission(emptyPlatformAdmin, "profile:update")).toBe(false);
      expect(hasPermission(emptyPlatformAdmin, "transaction_fee:access")).toBe(false);
      expect(hasPermission(emptyPlatformAdmin, "audit_report:list_all")).toBe(false);
      expect(hasPermission(emptyPlatformAdmin, "*")).toBe(false);
    });
  });
});
