import { describe, expect, it } from "vitest";
import {
  checkPermission,
  getPrimaryRoleCode,
  hasPermission,
  isCustomCreatedRole,
  isPlatformAdmin,
  isShipper,
  isStaff,
  isVehicleOwner,
} from "@/core/auth/rbac";
import type { RoleCode, UserProfile } from "@/core/contracts/auth";

function makeProfile(
  permissions: string[] | undefined,
  roleCode: RoleCode = "SHIPPER",
  systemDefault = 1
): UserProfile {
  return {
    user: {
      userId: 1,
      firstName: "A",
      lastName: "B",
      email: "ab@lodbod.test",
      contactNumber: "9801000000",
      isApproved: true,
      roles: [{ roleId: 1, roleName: roleCode, roleCode, systemDefault }],
      permissions: permissions as string[],
    },
  };
}

describe("rbac fail-closed guard & role helpers", () => {
  describe("hasPermission / checkPermission", () => {
    it("fails closed for null/undefined profile or missing user", () => {
      expect(hasPermission(null, "order:list")).toBe(false);
      expect(hasPermission(undefined, "order:list")).toBe(false);
      expect(hasPermission({} as UserProfile, "order:list")).toBe(false);
      expect(checkPermission(null, "*")).toBe(false);
    });

    it("fails closed when permissions array is empty or undefined", () => {
      expect(hasPermission(makeProfile([]), "order:list")).toBe(false);
      expect(hasPermission(makeProfile([]), "*")).toBe(false);
      expect(hasPermission(makeProfile(undefined), "order:list")).toBe(false);
    });

    it("fails closed when required permissions array is empty", () => {
      expect(hasPermission(makeProfile(["order:list"]), [])).toBe(false);
    });

    it("grants wildcard '*' when user has at least one permission", () => {
      expect(hasPermission(makeProfile(["profile:update"]), "*")).toBe(true);
      expect(hasPermission(makeProfile(["profile:update"]), ["nonexistent", "*"])).toBe(true);
    });

    it("matches exact permission string or any-of array", () => {
      const profile = makeProfile(["order:list", "order:create"]);
      expect(hasPermission(profile, "order:list")).toBe(true);
      expect(checkPermission(profile, "order:create")).toBe(true);
      expect(hasPermission(profile, "order:delete")).toBe(false);
      expect(hasPermission(profile, ["order:delete", "order:create"])).toBe(true);
      expect(hasPermission(profile, ["vehicle:list", "trip:list"])).toBe(false);
    });
  });

  describe("role helpers", () => {
    it("identifies primary role code and role predicates", () => {
      expect(getPrimaryRoleCode(null)).toBeNull();

      const shipper = makeProfile(["order:list"], "SHIPPER", 1);
      expect(getPrimaryRoleCode(shipper)).toBe("SHIPPER");
      expect(isShipper(shipper)).toBe(true);
      expect(isVehicleOwner(shipper)).toBe(false);
      expect(isPlatformAdmin(shipper)).toBe(false);
      expect(isStaff(shipper)).toBe(false);
      expect(isCustomCreatedRole(shipper)).toBe(false);

      const owner = makeProfile(["vehicle:list"], "VEHICLE_OWNER", 1);
      expect(isVehicleOwner(owner)).toBe(true);
      expect(isShipper(owner)).toBe(false);

      const superAdmin = makeProfile(["user:list_all"], "SUPER_ADMIN", 1);
      const platformAdmin = makeProfile(["user:list_all"], "PLATFORM_ADMIN", 0);
      const platformAdminOps = makeProfile(["user:list_all"], "PLATFORM_ADMIN_OPS", 0);
      expect(isPlatformAdmin(superAdmin)).toBe(true);
      expect(isPlatformAdmin(platformAdmin)).toBe(true);
      expect(isPlatformAdmin(platformAdminOps)).toBe(true);
      expect(isCustomCreatedRole(platformAdmin)).toBe(true);

      const staff = makeProfile(["order:list"], "STAFF_DISPATCH", 0);
      expect(isStaff(staff)).toBe(true);
      expect(isCustomCreatedRole(staff)).toBe(true);
    });

    it("grants active SUPER_ADMIN full portal permissions while still failing closed on empty permissions", () => {
      const liveSuperAdmin = makeProfile(
        [
          "account_approval:update",
          "account_deletion_request:update",
          "audit_report:detail",
          "audit_report:list_all",
          "bid_request:accept",
          "bid_request:list_all",
          "content:create",
          "content:delete",
          "content:list",
          "content:update",
          "cooling_period:update",
          "dashboard:access",
          "device_location:list_all",
          "driver:delete",
          "order:create",
          "order:delete",
          "order:list_all",
          "order:update",
          "payment:admin",
          "promotion:manage",
          "refund:approve",
          "role:create",
          "role:delete",
          "role:list",
          "role:update",
          "rule:manage",
          "shipment_tracking:list_all",
          "sms:admin",
          "subscription:manage",
          "tqms_hash:update",
          "vehicle:approve",
          "vehicle:create",
          "vehicle:list",
          "vehicle:update",
          "vehicle_owner:delete",
        ],
        "SUPER_ADMIN"
      );
      expect(hasPermission(liveSuperAdmin, "user:list_all")).toBe(true);
      expect(hasPermission(liveSuperAdmin, "shipper:list_all")).toBe(true);
      expect(hasPermission(liveSuperAdmin, "trip:list_all")).toBe(true);
      expect(hasPermission(liveSuperAdmin, "digital_contract:update")).toBe(true);
      expect(hasPermission(liveSuperAdmin, "role:list_all")).toBe(true);

      const emptySuperAdmin = makeProfile([], "SUPER_ADMIN");
      expect(hasPermission(emptySuperAdmin, "user:list_all")).toBe(false);
    });

    it("honors wildcard '*' in user permissions and maps live Rust permission names for non-SUPER_ADMIN roles", () => {
      const wildcardUser = makeProfile(["*"], "PLATFORM_ADMIN");
      expect(hasPermission(wildcardUser, "shipper:list_all")).toBe(true);

      const rustAdmin = makeProfile(
        [
          "role:list",
          "subscription:manage",
          "promotion:manage",
          "refund:approve",
          "account_approval:update",
          "vehicle:approve",
          "audit_report:list_all",
          "payment:admin",
          "rule:manage",
          "sms:admin",
          "content:list",
        ],
        "PLATFORM_ADMIN"
      );

      expect(hasPermission(rustAdmin, "role:list_all")).toBe(true);
      expect(hasPermission(rustAdmin, "subscription_table:list_all")).toBe(true);
      expect(hasPermission(rustAdmin, "promotion_code:list_all")).toBe(true);
      expect(hasPermission(rustAdmin, "refund_policy:list_all")).toBe(true);
      expect(hasPermission(rustAdmin, "account_approval:list_all")).toBe(true);
      expect(hasPermission(rustAdmin, "tqms:list_all")).toBe(true);
      expect(hasPermission(rustAdmin, "vehicle:list_all")).toBe(true);
      expect(hasPermission(rustAdmin, "report:list_all")).toBe(true);
      expect(hasPermission(rustAdmin, "payment_commission:list_all")).toBe(true);
      expect(hasPermission(rustAdmin, "profile:update")).toBe(true);
      expect(hasPermission(rustAdmin, "customize_notification:detail")).toBe(true);
      expect(hasPermission(rustAdmin, "tutorial_content:list_all")).toBe(true);
      expect(hasPermission(rustAdmin, "promotion_content:list_all")).toBe(true);
      expect(hasPermission(rustAdmin, "shipper:delete")).toBe(false);
    });
  });
});
