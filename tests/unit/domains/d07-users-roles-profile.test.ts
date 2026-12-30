import React from "react";
import { renderToString } from "react-dom/server";
import type { UploadFile } from "antd/es/upload/interface";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockRestAdapter } from "@/core/adapters/mock/mockRestAdapter";
import { RustRestAdapter } from "@/core/adapters/rust/rustRestAdapter";
import { isAllowedPostmanEndpoint, POSTMAN_ENDPOINTS } from "@/core/contracts/postmanRegistry";
import AccessRestrictedCard from "@/features/users-roles/AccessRestrictedCard";
import {
  normalizeDriver,
  normalizePlatformUser,
  normalizeShipper,
  normalizeVehicleOwner,
} from "@/features/users-roles/normalizers";
import {
  computeBlockStatus,
  downloadCsv,
  EXCLUDED_PERMISSION_RESOURCES,
  formatDateOnly,
  formatDateTime,
  groupPermissionsByResource,
  parsePermissionStrings,
  unwrapList,
} from "@/features/users-roles/utils";
import {
  formatUserSaveError,
  isUniqueCheckDuplicate,
} from "@/features/users-roles/userValidationHelpers";
import { serializeUploadFiles } from "@/features/profile/components/serializeUploadFiles";

const globalForMock = globalThis as Record<string, unknown>;

let savedMockState: unknown;
let hadMockState = false;
let savedEnv: NodeJS.ProcessEnv;

beforeEach(() => {
  hadMockState = "__lodbodMockState" in globalForMock;
  savedMockState = globalForMock.__lodbodMockState
    ? structuredClone(globalForMock.__lodbodMockState)
    : undefined;
  delete globalForMock.__lodbodMockState;
  savedEnv = { ...process.env };
});

afterEach(() => {
  if (hadMockState) {
    globalForMock.__lodbodMockState = savedMockState;
  } else {
    delete globalForMock.__lodbodMockState;
  }
  process.env = savedEnv;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Domain 7 — users-roles/normalizers.ts", () => {
  describe("normalizeDriver", () => {
    it("normalizes nested user, __userAuth__, owner company, address & object assignedVehicle", () => {
      const d = normalizeDriver({
        driver_id: 44,
        user: {
          userId: 404,
          first_name: "Kiran",
          middle_name: "Bahadur",
          last_name: "Magar",
          email: "kiran@lodbod.test",
          contact_number: "9841001122",
          citizenshipNumber: "11-02-75-0011",
          point: 320,
          account_status: "SUSPENDED",
          __userAuth__: {
            cancelledOrders: 4,
            totalCancelledOrders: 6,
            blockedUntil: "2027-01-15T10:00:00Z",
          },
          address: {
            streetAddress: "New Baneshwor",
            administrativeDivision: {
              state: "Bagmati",
              district: "Kathmandu",
              municipality: "Kathmandu Metropolitan",
            },
          },
        },
        vehicleOwner: {
          vehicleOwnerId: 205,
          userId: {
            firstName: "Hari",
            lastName: "Thapa",
            company: { companyName: "Everest Haulage" },
          },
        },
        assigned_vehicle_id: 505,
        assigned_vehicle: { vehicle_number: "Ba Pra-01-002-Kha-8899" },
        license_number: "03-01-112233",
        license_expiry_date: "2028-12-31",
        bid_authority: true,
        ongoingBids: 2,
        created_at: "2026-06-01T09:00:00Z",
      });

      expect(d.driverId).toBe(44);
      expect(d.userId).toBe(404);
      expect(d.firstName).toBe("Kiran");
      expect(d.middleName).toBe("Bahadur");
      expect(d.lastName).toBe("Magar");
      expect(d.fullName).toBe("Kiran Bahadur Magar");
      expect(d.email).toBe("kiran@lodbod.test");
      expect(d.contactNumber).toBe("9841001122");
      expect(d.citizenshipNumber).toBe("11-02-75-0011");
      expect(d.vehicleOwnerId).toBe(205);
      expect(d.vehicleOwnerName).toBe("Everest Haulage");
      expect(d.assignedVehicleId).toBe(505);
      expect(d.assignedVehicleNumber).toBe("Ba Pra-01-002-Kha-8899");
      expect(d.licenseNumber).toBe("03-01-112233");
      expect(d.licenseExpiry).toBe("2028-12-31");
      expect(d.bidAuthority).toBe(true);
      expect(d.pointsBalance).toBe(320);
      expect(d.cancelledOrders).toBe(4);
      expect(d.totalCancelledOrders).toBe(6);
      expect(d.blockedUntil).toBe("2027-01-15T10:00:00Z");
      expect(d.ongoingBids).toBe(2);
      expect(d.status).toBe("BLOCKED");
      expect(d.tqmsStatus).toBe("PENDING");
      expect(d.userAddress).toEqual({
        state: "Bagmati",
        district: "Kathmandu",
        localLevel: "Kathmandu Metropolitan",
        streetAddress: "New Baneshwor",
      });
    });

    it("handles status variations (DISABLED, SIGN_UP, isActive/isApproved booleans) and null/partial shapes", () => {
      expect(normalizeDriver(null)).toMatchObject({
        driverId: 0,
        fullName: "—",
        status: "ACTIVE",
        tqmsStatus: "PENDING",
        bidAuthority: false,
        pointsBalance: 0,
        cancelledOrders: 0,
        assignedVehicleNumber: null,
      });

      expect(normalizeDriver({ status: "DISABLED" }).status).toBe("INACTIVE");
      expect(normalizeDriver({ accountStatus: "CREATED" }).status).toBe("PENDING");
      expect(normalizeDriver({ isActive: false }).status).toBe("INACTIVE");
      expect(normalizeDriver({ isApproved: false }).status).toBe("PENDING");
      expect(normalizeDriver({ accountStatus: "APPROVED", tqms_id: "TQ-9" })).toMatchObject({
        status: "ACTIVE",
        tqmsStatus: "VERIFIED",
      });
      expect(
        normalizeDriver({ user: { userId: 405, citizenship_number: "27-01-78-00991" } })
          .citizenshipNumber
      ).toBe("27-01-78-00991");
    });
  });

  describe("normalizeShipper", () => {
    it("normalizes legacy nested userId user object, company, contacts, flags & address", () => {
      const s = normalizeShipper({
        shipper_id: 108,
        shipper_category: "COMPANY",
        userId: {
          userId: 88,
          first_name: "Gita",
          middle_name: "Kumari",
          last_name: "Poudel",
          email: "gita@steel.np",
          contact_number: "9801112233",
          isApproved: true,
          account_status: "APPROVED",
          company: {
            companyName: "Nepal Steel Works",
            companyContactNumber: "015551234",
            PANVATNumber: "609988776",
            registrationNumber: "REG-2080-12",
          },
          __userAuth__: {
            cancelledOrders: 2,
            totalCancelledOrders: 3,
            blockedUntil: "2026-12-30T00:00:00Z",
          },
          address: {
            streetAddress: "Ring Road",
            localLevel: "Lalitpur Metro",
            district: "Lalitpur",
            state: "Bagmati",
          },
        },
        trip_access: true,
        normal_bid: false,
        platform_depth: true,
        isContractShipper: true,
        onGoingTrips: 3,
        onGoingOrders: 2,
        staffCount: 4,
        total_orders: 45,
        contactPerson: [
          {
            contactPersonId: 11,
            name: "Bishnu Rai",
            contactNumber: "9841222333",
            designation: "Logistics Lead",
            email: "bishnu@steel.np",
          },
        ],
        alternativeContacts: ["9851000001", "", null],
      });

      expect(s.shipperId).toBe(108);
      expect(s.userId).toBe(88);
      expect(s.companyName).toBe("Nepal Steel Works");
      expect(s.contactPersonName).toBe("Gita Kumari Poudel");
      expect(s.companyContactNumber).toBe("015551234");
      expect(s.panNumber).toBe("609988776");
      expect(s.registrationNumber).toBe("REG-2080-12");
      expect(s.address).toBe("Ring Road, Lalitpur Metro, Lalitpur, Bagmati");
      expect(s.tripAccess).toBe(true);
      expect(s.normalBid).toBe(false);
      expect(s.platformDepth).toBe(true);
      expect(s.contractShipper).toBe(true);
      expect(s.onGoingTrips).toBe(3);
      expect(s.onGoingOrders).toBe(2);
      expect(s.staffCount).toBe(4);
      expect(s.totalOrders).toBe(45);
      expect(s.status).toBe("ACTIVE");
      expect(s.cancelledOrders).toBe(2);
      expect(s.totalCancelledOrders).toBe(3);
      expect(s.contactPerson).toHaveLength(1);
      expect(s.contactPerson?.[0]).toMatchObject({
        key: "11",
        contactPersonId: 11,
        name: "Bishnu Rai",
      });
      expect(s.alternativeContacts).toEqual(["9851000001"]);
    });

    it("handles INDIVIDUAL shipper fallback and null/empty payloads", () => {
      const ind = normalizeShipper({
        id: 55,
        shipperCategory: "INDIVIDUAL",
        firstName: "Raju",
        lastName: "KC",
        is_approved: false,
      });
      expect(ind.shipperId).toBe(55);
      expect(ind.companyName).toBe("Raju KC");
      expect(ind.status).toBe("PENDING");

      const empty = normalizeShipper(undefined);
      expect(empty).toMatchObject({
        shipperId: 0,
        companyName: "—",
        contactPersonName: "—",
        status: "PENDING",
        normalBid: true,
        alternativeContacts: [],
      });
    });
  });

  describe("normalizeVehicleOwner", () => {
    it("normalizes nested userId object, snake_case counts, points & contactPerson", () => {
      const vo = normalizeVehicleOwner({
        vehicle_owner_id: 210,
        vehicle_owner_category: "COMPANY",
        userId: {
          userId: 310,
          first_name: "Bimal",
          last_name: "Sherpa",
          email: "bimal@user.np",
          contact_number: "9801998877",
          is_approved: true,
          isActive: true,
          point: 950,
          company: {
            companyName: "Himal Freight",
            email: "dispatch@himalfreight.np",
            companyContactNumber: "014445566",
            PANVATNumber: "301122334",
          },
          __userAuth__: {
            cancelledOrders: 5,
            blockedUntil: "2027-02-01T00:00:00Z",
          },
        },
        total_vehicles: 12,
        completed_bids: 34,
        isContractOwner: true,
        pendingVehicles: 1,
        approvalPendingVehicles: 2,
        editRequestedVehicles: 1,
        driverCount: 8,
        ongoingBids: 3,
        tqms_verified: true,
        contactPerson: [
          { name: "Subash", contactNumber: "9841000011", designation: "Manager", email: "s@h.np" },
        ],
      });

      expect(vo.vehicleOwnerId).toBe(210);
      expect(vo.userId).toBe(310);
      expect(vo.companyName).toBe("Himal Freight");
      expect(vo.fullName).toBe("Bimal Sherpa");
      expect(vo.email).toBe("dispatch@himalfreight.np");
      expect(vo.companyContactNumber).toBe("014445566");
      expect(vo.panNumber).toBe("301122334");
      expect(vo.totalVehicles).toBe(12);
      expect(vo.completedBids).toBe(34);
      expect(vo.pointsBalance).toBe(950);
      expect(vo.contractOwner).toBe(true);
      expect(vo.tqmsVerified).toBe(true);
      expect(vo.cancelledOrders).toBe(5);
      expect(vo.totalCancelledOrders).toBe(5);
      expect(vo.pendingVehicles).toBe(1);
      expect(vo.approvalPendingVehicles).toBe(2);
      expect(vo.editRequestedVehicles).toBe(1);
      expect(vo.driverCount).toBe(8);
      expect(vo.ongoingBids).toBe(3);
      expect(vo.contactPerson?.[0]?.key).toBe("0");
    });

    it("handles null/partial shapes safely", () => {
      const empty = normalizeVehicleOwner(null);
      expect(empty).toMatchObject({
        vehicleOwnerId: 0,
        fullName: "—",
        totalVehicles: 0,
        completedBids: 0,
        pointsBalance: 0,
        status: "PENDING",
        tqmsVerified: false,
      });
    });
  });

  describe("normalizePlatformUser", () => {
    it("normalizes nested user, staff.shipperUser company, object/string roles & permissions", () => {
      const staffUser = normalizePlatformUser({
        user: {
          user_id: 90,
          first_name: "Prabin",
          middle_name: "Raj",
          last_name: "Joshi",
          email: "prabin@shipper.np",
          contact_number: "9812345678",
          isApproved: true,
          isVerified: true,
          emailVerified: true,
          points: 50,
          staff: {
            staffId: 12,
            shipperUser: {
              firstName: "Owner",
              lastName: "One",
              company: { companyName: "Alpine Logistics" },
            },
          },
          permissions: ["order:list_all", 123, null, "trip:list"],
        },
        roles: [
          { role_id: 4, role_code: "staff_dispatch", role_name: "Dispatch Staff", system_default: 0 },
        ],
      });

      expect(staffUser.userId).toBe(90);
      expect(staffUser.shipperName).toBe("Alpine Logistics");
      expect(staffUser.roles[0]).toEqual({
        roleId: 4,
        roleCode: "STAFF_DISPATCH",
        roleName: "Dispatch Staff",
        systemDefault: 0,
      });
      expect(staffUser.permissions).toEqual(["order:list_all", "trip:list"]);
      expect(staffUser.accountStatusRaw).toBe("ACTIVE");
    });

    it("falls back to SHIPPER role when roles empty and shipperId present, and handles empty input", () => {
      const shipperFallback = normalizePlatformUser({
        id: 14,
        shipperId: 101,
        firstName: "Maya",
        lastName: "Lama",
        companyName: "Maya Traders",
      });
      expect(shipperFallback.roles[0]?.roleCode).toBe("SHIPPER");
      expect(shipperFallback.company?.companyName).toBe("Maya Traders");
      expect(shipperFallback.accountStatusRaw).toBe("PENDING");

      const empty = normalizePlatformUser(undefined);
      expect(empty).toMatchObject({
        userId: 0,
        firstName: "",
        lastName: "",
        roles: [],
        permissions: [],
        accountStatusRaw: "PENDING",
      });

      const snakeApproved = normalizePlatformUser({
        user: {
          user_id: 95,
          first_name: "Anil",
          last_name: "Shahi",
          is_approved: true,
        },
      });
      expect(snakeApproved.isApproved).toBe(true);
      expect(snakeApproved.accountStatusRaw).toBe("ACTIVE");
    });
  });
});

describe("Domain 7 — users-roles/utils.ts", () => {
  describe("unwrapList", () => {
    it("unwraps arrays, custom keys, standard keys, nested data objects, and rejects invalid shapes", () => {
      expect(unwrapList([1, 2])).toEqual([1, 2]);
      expect(unwrapList({ shippers: [{ id: 1 }], data: [{ id: 2 }] }, ["shippers"])).toEqual([
        { id: 1 },
      ]);
      expect(unwrapList({ items: ["a"] })).toEqual(["a"]);
      expect(unwrapList({ rows: ["b"] })).toEqual(["b"]);
      expect(unwrapList({ results: ["c"] })).toEqual(["c"]);
      expect(unwrapList({ data: { list: ["d"] } })).toEqual(["d"]);
      expect(unwrapList({ data: { drivers: ["drv"] } }, ["drivers"])).toEqual(["drv"]);
      expect(unwrapList(null)).toEqual([]);
      expect(unwrapList("invalid")).toEqual([]);
      expect(unwrapList({})).toEqual([]);
    });
  });

  describe("computeBlockStatus boundaries", () => {
    it("evaluates exact cancellation count thresholds (0, 2, 3, 4, 5+) and blockedUntil timestamps", () => {
      vi.useFakeTimers();
      const now = new Date("2026-12-29T12:00:00.000Z");
      vi.setSystemTime(now);

      // < 3 cancellations -> always Active
      expect(computeBlockStatus(0, "2027-01-01T00:00:00.000Z")).toBe("Active");
      expect(computeBlockStatus(2, "2027-01-01T00:00:00.000Z")).toBe("Active");
      expect(computeBlockStatus(undefined, null)).toBe("Active");

      // 3 cancellations with future blockedUntil -> Temporary Block
      expect(computeBlockStatus(3, "2026-12-29T12:00:00.001Z")).toBe("Temporary Block");
      // 3 cancellations with exact now or past blockedUntil -> Unlocked
      expect(computeBlockStatus(3, "2026-12-29T12:00:00.000Z")).toBe("Unlocked");
      expect(computeBlockStatus(3, "2026-12-29T11:59:59.999Z")).toBe("Unlocked");
      // 3 cancellations with missing or invalid blockedUntil -> Unlocked
      expect(computeBlockStatus(3, null)).toBe("Unlocked");
      expect(computeBlockStatus(3, undefined)).toBe("Unlocked");
      expect(computeBlockStatus(3, "not-a-date")).toBe("Unlocked");

      // 4 cancellations -> Temporary Block if future, else Unlocked
      expect(computeBlockStatus(4, "2026-12-30T00:00:00.000Z")).toBe("Temporary Block");
      expect(computeBlockStatus(4, "2026-12-28T00:00:00.000Z")).toBe("Unlocked");

      // 5+ cancellations -> Permanent Block regardless of blockedUntil
      expect(computeBlockStatus(5, null)).toBe("Permanent Block");
      expect(computeBlockStatus(5, "2020-01-01T00:00:00.000Z")).toBe("Permanent Block");
      expect(computeBlockStatus(5, "2029-01-01T00:00:00.000Z")).toBe("Permanent Block");
      expect(computeBlockStatus(12, null)).toBe("Permanent Block");
    });
  });

  describe("parsePermissionStrings & groupPermissionsByResource", () => {
    it("filters EXCLUDED_PERMISSION_RESOURCES and action === 'list', and maps actionLabels accurately", () => {
      const excludedSamples = Array.from(EXCLUDED_PERMISSION_RESOURCES).map(
        (res) => `${res}:list_all`
      );
      const input = [
        ...excludedSamples,
        "driver:list",
        "vehicle:list",
        "order:list_all",
        "order:create",
        "user:list_all",
        "user:create",
        "badstring",
        ":create",
        "user:",
        { permissionId: 42, resource: "shipper", action: "list_all" },
        { id: 43, resource: "shipper", action: "list" }, // excluded action === "list"
        { id: 44, resource: "profile", action: "update" }, // excluded resource
        { id: 45, resource: "role", action: "assign_permission" },
      ];

      const parsed = parsePermissionStrings({ permissions: input });
      expect(parsed).toEqual([
        { key: "order:list_all", resource: "order", action: "list_all", actionLabel: "access" },
        { key: "order:create", resource: "order", action: "create", actionLabel: "create" },
        { key: "user:list_all", resource: "user", action: "list_all", actionLabel: "list" },
        { key: "user:create", resource: "user", action: "create", actionLabel: "create" },
        {
          key: "shipper:list_all",
          permissionId: 42,
          resource: "shipper",
          action: "list_all",
          actionLabel: "list",
        },
        {
          key: "role:assign_permission",
          permissionId: 45,
          resource: "role",
          action: "assign_permission",
          actionLabel: "assign_permission",
        },
      ]);

      const grouped = groupPermissionsByResource(parsed);
      expect(Object.keys(grouped)).toEqual(["order", "user", "shipper", "role"]);
      expect(grouped.order).toHaveLength(2);
      expect(grouped.user).toHaveLength(2);
      expect(groupPermissionsByResource([])).toEqual({});
    });
  });

  describe("formatDateTime, formatDateOnly & downloadCsv", () => {
    it("formats valid/invalid/empty dates and escapes CSV fields safely", () => {
      expect(formatDateTime(null)).toBe("—");
      expect(formatDateOnly(undefined)).toBe("—");
      expect(formatDateOnly("2026-12-29T10:20:30Z")).toBe("2026-12-29");
      expect(formatDateTime("not-a-date")).toBe("not-a-date");
      expect(() => downloadCsv([], "empty")).toThrow("No data rows available to export.");

      const clicked: string[] = [];
      const linkMock = {
        setAttribute: vi.fn((k: string, v: string) => {
          if (k === "download") clicked.push(v);
        }),
        click: vi.fn(),
        style: { visibility: "" },
      };
      vi.stubGlobal("document", {
        createElement: vi.fn(() => linkMock),
        body: {
          appendChild: vi.fn(),
          removeChild: vi.fn(),
        },
      });
      const createObjectURL = vi.fn(() => "blob:mock-url");
      const revokeObjectURL = vi.fn();
      vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });

      downloadCsv([{ Name: 'A "B"', Phone: "9801" }], "deleted_report");
      expect(clicked).toEqual(["deleted_report.csv"]);
      expect(linkMock.click).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");
    });
  });
});

describe("Domain 7 — serializeUploadFiles.ts & SSR Card", () => {
  it("drops error files, resolves fileUrl/path/url & mediaId/id, and handles empty lists", () => {
    expect(serializeUploadFiles([])).toEqual([]);

    const files: UploadFile[] = [
      {
        uid: "1",
        name: "failed.png",
        status: "error",
        response: { fileUrl: "/should-drop.png", mediaId: 99 },
      },
      {
        uid: "2",
        name: "pan.png",
        status: "done",
        response: { fileUrl: "https://cdn.test/pan.png", mediaId: 101 },
      },
      {
        uid: "3",
        name: "license.png",
        status: "done",
        response: { path: "/uploads/license.png", id: 202 },
      },
      {
        uid: "4",
        name: "existing.png",
        status: "done",
        url: "/media/existing.png",
      },
      {
        uid: "5",
        name: "nonstring-resp.png",
        status: "uploading",
        response: { fileUrl: 123, path: null },
        url: "/fallback.png",
      },
    ];

    expect(serializeUploadFiles(files)).toEqual([
      {
        uid: "2",
        name: "pan.png",
        fileUrl: "https://cdn.test/pan.png",
        mediaId: 101,
        response: { fileUrl: "https://cdn.test/pan.png", mediaId: 101 },
      },
      {
        uid: "3",
        name: "license.png",
        fileUrl: "/uploads/license.png",
        mediaId: 202,
        response: { path: "/uploads/license.png", id: 202 },
      },
      {
        uid: "4",
        name: "existing.png",
        fileUrl: "/media/existing.png",
        mediaId: undefined,
        response: undefined,
      },
      {
        uid: "5",
        name: "nonstring-resp.png",
        fileUrl: "/fallback.png",
        mediaId: undefined,
        response: { fileUrl: 123, path: null },
      },
    ]);
  });

  it("renders AccessRestrictedCard cleanly on the server", () => {
    const html = renderToString(
      React.createElement(AccessRestrictedCard, {
        subtitle: "Missing role:list_all permission.",
      })
    );
    expect(html).toContain("Access Restricted");
    expect(html).toContain("Missing role:list_all permission.");
    expect(html).toContain("Back to Dashboard");
  });
});

describe("Domain 7 — MockRestAdapter & Postman Contract Flows", () => {
  const adapter = new MockRestAdapter();

  it("executes users CRUD (users/new-user, get-user, shipper/list)", async () => {
    const listRes = await adapter.request("GET", "users/new-user", {
      query: { page: 1, limit: 10 },
    });
    expect(listRes.success).toBe(true);
    expect(Array.isArray(listRes.data)).toBe(true);

    const createdRes = await adapter.request<Record<string, unknown>, { userId: number; roles: Array<{ roleCode: string }>; permissions: string[] }>(
      "POST",
      "users/new-user",
      {
        body: {
          firstName: "Niraj",
          lastName: "Basnet",
          email: "niraj@lodbod.test",
          contactNumber: "9801999111",
          roleId: [2, 4],
        },
      }
    );
    expect(createdRes.success).toBe(true);
    const createdId = createdRes.data!.userId;
    expect(createdRes.data!.roles.map((r) => r.roleCode)).toEqual(["SHIPPER", "STAFF_DISPATCH"]);
    expect(createdRes.data!.permissions).toContain("order:create");

    const getRes = await adapter.request("GET", `users/new-user/${createdId}`);
    expect(getRes.success).toBe(true);

    const updateRes = await adapter.request("PUT", `users/new-user/${createdId}`, {
      body: { firstName: "NirajUpdated", email: "niraj2@lodbod.test" },
    });
    expect(updateRes.success).toBe(true);

    const getAfterUpdate = await adapter.request<unknown, { firstName: string; email: string }>(
      "GET",
      `users/get-user/${createdId}`
    );
    expect(getAfterUpdate.data?.firstName).toBe("NirajUpdated");
    expect(getAfterUpdate.data?.email).toBe("niraj2@lodbod.test");

    const delRes = await adapter.request("DELETE", `users/new-user/${createdId}`);
    expect(delRes.success).toBe(true);

    const afterDel = await adapter.request("GET", `users/new-user/${createdId}`);
    expect(afterDel.success).toBe(false);
    expect(afterDel.error?.code).toBe("NOT_FOUND");
  });

  it("executes roles CRUD and permission assignment (roles, roles/permissions, roles/assign-permissions)", async () => {
    const permsRes = await adapter.request<unknown, string[]>("GET", "roles/permissions");
    expect(permsRes.success).toBe(true);
    expect(permsRes.data?.length).toBeGreaterThan(10);

    const rolesRes = await adapter.request<unknown, Array<{ roleId: number }>>("GET", "roles/created");
    expect(rolesRes.success).toBe(true);
    expect(rolesRes.data?.length).toBeGreaterThanOrEqual(4);

    const createRole = await adapter.request<Record<string, unknown>, { roleId: number; roleName: string }>(
      "POST",
      "roles",
      {
        body: {
          roleName: "Regional Auditor",
          roleCode: "REGIONAL_AUDITOR",
          permissions: ["order:list_all", "audit_report:list_all"],
        },
      }
    );
    expect(createRole.success).toBe(true);
    const roleId = createRole.data!.roleId;

    const assignRes = await adapter.request("PUT", "roles/assign-permissions", {
      body: {
        roleId,
        permissions: ["order:list_all", "audit_report:list_all", "audit_report:detail"],
      },
    });
    expect(assignRes.success).toBe(true);

    const roleDetail = await adapter.request<unknown, { permissions: string[] }>(
      "GET",
      `roles/${roleId}`
    );
    expect(roleDetail.success).toBe(true);
    expect(roleDetail.data?.permissions).toEqual([
      "order:list_all",
      "audit_report:list_all",
      "audit_report:detail",
    ]);

    const delRole = await adapter.request("DELETE", `roles/${roleId}`);
    expect(delRole.success).toBe(true);
    const missingRole = await adapter.request("GET", `roles/${roleId}`);
    expect(missingRole.success).toBe(false);
    expect(missingRole.error?.code).toBe("NOT_FOUND");
  });

  it("executes shippers, vehicle owners & drivers management flows", async () => {
    // Shippers
    const shippersRes = await adapter.request<unknown, Array<{ shipperId: number }>>(
      "GET",
      "users/shipper/list"
    );
    expect(shippersRes.success).toBe(true);
    expect(shippersRes.data?.length).toBeGreaterThanOrEqual(2);

    const toggleTrip = await adapter.request("POST", "users/trip-access", {
      body: { shipperId: 101, tripAccess: false },
    });
    expect(toggleTrip.success).toBe(true);

    const toggleFlags = await adapter.request("PUT", "users/shipper/101/flags", {
      body: { normalBid: false, platformDepth: true },
    });
    expect(toggleFlags.success).toBe(true);

    const updatedShipper = await adapter.request<
      unknown,
      { tripAccess: boolean; normalBid?: boolean; platformDepth?: boolean }
    >("GET", "users/shipper/101");
    expect(updatedShipper.data).toMatchObject({
      tripAccess: false,
      normalBid: false,
      platformDepth: true,
    });

    // Vehicle Owners & TQMS review
    const ownersRes = await adapter.request<unknown, Array<{ vehicleOwnerId: number }>>(
      "GET",
      "auth/vehicle-owners"
    );
    expect(ownersRes.success).toBe(true);
    expect(ownersRes.data?.length).toBeGreaterThanOrEqual(2);

    const reviewRes = await adapter.request("POST", "users/tqms/202/review", {
      body: { vehicleOwnerId: 202, tqmsVerified: true },
    });
    expect(reviewRes.success).toBe(true);
    const owner202 = await adapter.request<
      unknown,
      { tqmsVerified: boolean; isApproved: boolean; status: string }
    >("GET", "auth/vehicle-owners/202");
    expect(owner202.data).toMatchObject({
      tqmsVerified: true,
      isApproved: true,
      status: "ACTIVE",
    });

    // Drivers CRUD
    const driversRes = await adapter.request<unknown, Array<{ driverId: number }>>(
      "GET",
      "users/drivers"
    );
    expect(driversRes.success).toBe(true);
    expect(driversRes.data?.length).toBeGreaterThanOrEqual(3);

    const newDrv = await adapter.request<Record<string, unknown>, { driverId: number }>(
      "POST",
      "users/driver",
      {
        body: {
          firstName: "Prem",
          lastName: "Tamang",
          contactNumber: "9841778899",
          licenseNumber: "03-04-998877",
        },
      }
    );
    expect(newDrv.success).toBe(true);
    const drvId = newDrv.data!.driverId;

    await adapter.request("PUT", `users/driver/${drvId}`, {
      body: { status: "INACTIVE" },
    });
    const drvDetail = await adapter.request<unknown, { status: string }>(
      "GET",
      `users/driver/${drvId}`
    );
    expect(drvDetail.data?.status).toBe("INACTIVE");

    const delDrv = await adapter.request("DELETE", `users/driver/${drvId}`);
    expect(delDrv.success).toBe(true);
    const missingDrv = await adapter.request("GET", `users/driver/${drvId}`);
    expect(missingDrv.success).toBe(false);
    expect(missingDrv.error?.code).toBe("NOT_FOUND");
  });

  it("executes awaiting approvals, deletion requests, cooling period & profile/onboarding flows", async () => {
    // Account approval
    const approvalList = await adapter.request<unknown, Array<{ userId: number; isApproved: boolean }>>(
      "GET",
      "users/account-approval"
    );
    expect(approvalList.success).toBe(true);
    expect(approvalList.data!.length).toBeGreaterThanOrEqual(1);

    const rejectRes = await adapter.request("POST", "users/account-approval/2", {
      body: { status: "rejected", isApproved: false },
    });
    expect(rejectRes.success).toBe(true);
    const afterReject = await adapter.request<unknown, Array<{ userId: number; isApproved: boolean }>>(
      "GET",
      "users/account-approval"
    );
    expect(afterReject.data?.find((u) => u.userId === 2)?.isApproved).toBe(false);

    const approveRes = await adapter.request("POST", "users/account-approval/2", {
      body: { status: "approved", isApproved: true },
    });
    expect(approveRes.success).toBe(true);

    // User deletion requests
    const delOwners = await adapter.request<unknown, Array<{ userRole: string }>>(
      "GET",
      "users/delete-requested",
      { query: { userRole: "VEHICLE_OWNER" } }
    );
    expect(delOwners.success).toBe(true);
    expect(delOwners.data?.[0]?.userRole).toBe("VEHICLE_OWNER");

    const delDrivers = await adapter.request<unknown, Array<{ userRole: string }>>(
      "GET",
      "users/delete-requested",
      { query: { userRole: "DRIVER" } }
    );
    expect(delDrivers.success).toBe(true);
    expect(delDrivers.data?.[0]?.userRole).toBe("DRIVER");

    const rejectDel = await adapter.request("POST", "users/reject-deletion/201", {
      body: { vehicleCount: 2 },
    });
    expect(rejectDel.success).toBe(true);

    const acceptDel = await adapter.request("DELETE", "users/202");
    expect(acceptDel.success).toBe(true);

    // Cooling period & unblock
    const coolingList = await adapter.request<unknown, Array<{ id: number; coolingHours: number }>>(
      "GET",
      "users/cooling-period"
    );
    expect(coolingList.success).toBe(true);
    expect(coolingList.data?.length).toBeGreaterThanOrEqual(2);

    const updateCooling = await adapter.request("PUT", "users/cooling-period/1", {
      body: { coolingHours: 48 },
    });
    expect(updateCooling.success).toBe(true);

    const resetCooling = await adapter.request<unknown, { unlocked: boolean; reset: boolean }>(
      "PUT",
      "users/reset-cooling-period/3",
      { body: { resetCoolingPeriod: true } }
    );
    expect(resetCooling.success).toBe(true);
    expect(resetCooling.data).toEqual({ unlocked: true, reset: true });

    // Profile & onboarding
    const profileGet = await adapter.request<unknown, { user: { userId: number; firstName: string } }>(
      "GET",
      "auth/profile",
      { ctx: { accessToken: "mock.2.9999999999999" } }
    );
    expect(profileGet.success).toBe(true);
    expect(profileGet.data?.user.userId).toBe(2);

    const profilePut = await adapter.request<
      Record<string, unknown>,
      { user: { firstName: string; address?: string } }
    >("PUT", "users/profile", {
      ctx: { accessToken: "mock.2.9999999999999" },
      body: { firstName: "SitaUpdated", address: "Koteshwor, Kathmandu" },
    });
    expect(profilePut.success).toBe(true);
    expect(profilePut.data?.user.firstName).toBe("SitaUpdated");
    expect(profilePut.data?.user.address).toBe("Koteshwor, Kathmandu");

    const onboardPut = await adapter.request("PUT", "users/additional-information/2", {
      body: { shipperCategory: "COMPANY", panNumber: "304567891" },
    });
    expect(onboardPut.success).toBe(true);

    const skipGet = await adapter.request("GET", "users/skip-additional-info");
    expect(skipGet.success).toBe(true);

    const pwdPut = await adapter.request("PUT", "auth/password", {
      body: { oldPassword: "Password123!", password: "NewPassword123!" },
    });
    expect(pwdPut.success).toBe(true);

    const uploadPost = await adapter.request<unknown, { fileUrl: string }>(
      "POST",
      "media/upload/v2"
    );
    expect(uploadPost.success).toBe(true);
    expect(uploadPost.data?.fileUrl).toBeTruthy();

    const divs = await adapter.request<unknown, unknown[]>(
      "GET",
      "public/administrative-divisions"
    );
    expect(divs.success).toBe(true);
    expect(divs.data!.length).toBeGreaterThan(0);
  });

  it("verifies all Domain 7 endpoints match the Postman contract and RustRestAdapter guards unknown paths", async () => {
    const domain7Calls: Array<["GET" | "POST" | "PUT" | "DELETE", string]> = [
      ["GET", "users/new-user"],
      ["POST", "users/new-user"],
      ["PUT", "users/new-user/1"],
      ["DELETE", "users/new-user/1"],
      ["GET", "users/platform-admin/1"],
      ["GET", "users/get-user/1"],
      ["PUT", "users/unique-email"],
      ["PUT", "users/unique-contact-number"],
      ["GET", "roles"],
      ["POST", "roles"],
      ["GET", "roles/1"],
      ["PUT", "roles/1"],
      ["DELETE", "roles/1"],
      ["GET", "roles/created"],
      ["GET", "roles/permissions"],
      ["PUT", "roles/assign-permissions"],
      ["GET", "users/shipper/list"],
      ["POST", "users/trip-access"],
      ["PUT", "users/shipper/1/flags"],
      ["PUT", "users/contract-shipper/1"],
      ["GET", "auth/vehicle-owners"],
      ["GET", "auth/vehicle-owners/v3"],
      ["PUT", "users/contract-owner/1"],
      ["POST", "users/tqms/1/review"],
      ["GET", "users/drivers"],
      ["POST", "users/driver"],
      ["GET", "users/driver/1"],
      ["PUT", "users/driver/1"],
      ["DELETE", "users/driver/1"],
      ["GET", "users/account-approval"],
      ["POST", "users/account-approval/1"],
      ["GET", "users/delete-requested"],
      ["POST", "users/reject-deletion/1"],
      ["DELETE", "users/1"],
      ["GET", "users/cooling-period"],
      ["PUT", "users/reset-cooling-period/1"],
      ["GET", "auth/profile"],
      ["GET", "users/profile"],
      ["PUT", "users/profile"],
      ["PUT", "users/additional-information/1"],
      ["GET", "users/skip-additional-info"],
      ["GET", "users/contract-history/1"],
      ["PUT", "auth/password"],
      ["POST", "media/upload/v2"],
      ["GET", "public/administrative-divisions"],
    ];

    for (const [method, path] of domain7Calls) {
      expect(
        isAllowedPostmanEndpoint(method, path),
        `Expected Postman contract to allow ${method} /${path}`
      ).toBe(true);
    }

    const userRolePatterns = new Set(
      POSTMAN_ENDPOINTS.filter((e) => e.folder.startsWith("02")).map((e) => e.pattern)
    );
    expect(userRolePatterns.has("roles/assign-permissions")).toBe(true);
    expect(userRolePatterns.has("users/account-approval/:param")).toBe(true);
    expect(userRolePatterns.has("users/delete-requested")).toBe(true);
    expect(userRolePatterns.has("users/reset-cooling-period/:param")).toBe(true);

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const rust = new RustRestAdapter();
    const bad = await rust.request("GET", "users/nonexistent/endpoint");
    expect(bad.success).toBe(false);
    expect(bad.error?.code).toBe("CONTRACT_VIOLATION");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("detects duplicate results from HTTP 200 unique-check payloads and translates DB constraint errors", () => {
    // Live Rust HTTP 200 { success: true, data: { exists: true, isUnique: false } }
    expect(
      isUniqueCheckDuplicate({
        success: true,
        data: { exists: true, isUnique: false },
      })
    ).toEqual({
      duplicate: true,
      message: "This value is already registered.",
    });

    // Nested data shape
    expect(
      isUniqueCheckDuplicate({
        success: true,
        data: { data: { exists: false, isUnique: false } },
      }).duplicate
    ).toBe(true);

    // Unique / available
    expect(
      isUniqueCheckDuplicate({
        success: true,
        data: { exists: false, isUnique: true },
      })
    ).toEqual({ duplicate: false });

    // Upstream failure
    expect(
      isUniqueCheckDuplicate({
        success: false,
        error: { message: "Phone already exists" },
      })
    ).toEqual({
      duplicate: true,
      message: "Phone already exists",
    });

    // Postgres constraint translation
    const contactErr = formatUserSaveError(
      'Duplicate record violates unique constraint: duplicate key value violates unique constraint "uq_usr_user_contact_active"'
    );
    expect(contactErr.field).toBe("contactNumber");
    expect(contactErr.message).toContain("contact number is already registered");

    const emailErr = formatUserSaveError(
      'duplicate key value violates unique constraint "uq_usr_user_email_active"'
    );
    expect(emailErr.field).toBe("email");
    expect(emailErr.message).toContain("email address is already registered");

    expect(formatUserSaveError("Upstream timeout")).toEqual({
      message: "Upstream timeout",
    });
  });
});
