import type { RoleCode, UserProfile } from "@/core/contracts/auth";

/**
 * Maps live Rust API permission keys to their equivalent legacy portal permission keys
 * so non-SUPER_ADMIN roles issued Rust permissions render matching UI controls.
 */
const RUST_PERMISSION_ALIASES: Record<string, readonly string[]> = {
  "role:list": ["role:list_all", "role:detail"],
  "subscription:manage": [
    "subscription_table:list_all",
    "subscription_table:update",
    "subscription_plan:list_all",
    "subscription_plan:update",
  ],
  "promotion:manage": [
    "promotion_code:list_all",
    "promotion_code:create",
    "promotion_code:update",
    "promotion_code:detail",
  ],
  "refund:approve": ["refund_policy:list_all", "refund_policy:update"],
  "account_approval:update": ["account_approval:list_all"],
  "account_deletion_request:update": ["account_deletion_request:list_all"],
  "vehicle:approve": ["vehicle:list_all", "tqms:list_all", "tqms:list"],
  "tqms_hash:update": ["tqms_hash:detail", "tqms:list_all"],
  "audit_report:list_all": [
    "report:list_all",
    "vehicle_owner_report:list",
    "driver_report:list",
    "vehicle_report:list",
  ],
  "audit_report:detail": ["report:list_all"],
  "payment:admin": [
    "payment_commission:list_all",
    "payment_commission:detail",
    "payment_commission:update",
    "report:list_all",
  ],
  "rule:manage": [
    "profile:update",
    "rule:update",
    "cancellation_policy:list_all",
    "cancellation_policy:update",
    "matching_criteria:list_all",
    "speed_limit:detail",
    "document_expiry_day:list_all",
    "transaction_fee:access",
    "vehicle_type_config:list_all",
    "vehicle_type_config:update",
    "vehicle_status_config:list_all",
    "vehicle_status_config:update",
    "social_media:list_all",
    "social_media:update",
  ],
  "cooling_period:update": [
    "profile:update",
    "cancellation_policy:list_all",
    "cancellation_policy:update",
  ],
  "sms:admin": ["customize_notification:detail", "customize_notification:update"],
  "content:list": [
    "tutorial_content:list_all",
    "promotion_content:list_all",
    "promotional_content:list_all",
  ],
  "content:create": [
    "tutorial_content:create",
    "promotion_content:create",
    "promotional_content:create",
  ],
  "content:update": [
    "tutorial_content:update",
    "promotion_content:update",
    "promotional_content:update",
  ],
  "content:delete": [
    "tutorial_content:delete",
    "promotion_content:delete",
    "promotional_content:delete",
  ],
  "driver:delete": ["driver:list_all", "driver:list", "driver:detail"],
  "vehicle_owner:delete": ["vehicle_owner:list_all", "vehicle_owner:detail"],
};

/**
 * Fail-closed RBAC guard (fixes legacy fail-open bug when permissions array is empty/undefined).
 * Expands live Rust permission names and honors active SUPER_ADMIN / wildcard grants.
 */
export function hasPermission(
  userProfile: UserProfile | null | undefined,
  required: string | string[]
): boolean {
  const permissions = userProfile?.user?.permissions;
  if (!userProfile?.user || !Array.isArray(permissions) || permissions.length === 0) {
    return false;
  }

  const requiredList = Array.isArray(required) ? required : [required];
  if (requiredList.length === 0) {
    return false;
  }

  if (
    requiredList.includes("*") ||
    permissions.includes("*") ||
    permissions.includes("*:*") ||
    getPrimaryRoleCode(userProfile) === "SUPER_ADMIN"
  ) {
    return true;
  }

  const effectivePermissions = new Set<string>(permissions);
  for (const perm of permissions) {
    const aliases = RUST_PERMISSION_ALIASES[perm];
    if (aliases) {
      for (const alias of aliases) {
        effectivePermissions.add(alias);
      }
    }
  }

  return requiredList.some((perm) => effectivePermissions.has(perm));
}

export function checkPermission(
  userProfile: UserProfile | null | undefined,
  permission: string
): boolean {
  return hasPermission(userProfile, [permission]);
}

export function getPrimaryRoleCode(userProfile: UserProfile | null | undefined): RoleCode | null {
  return userProfile?.user?.roles?.[0]?.roleCode ?? null;
}

export function isShipper(userProfile: UserProfile | null | undefined): boolean {
  return getPrimaryRoleCode(userProfile) === "SHIPPER";
}

export function isVehicleOwner(userProfile: UserProfile | null | undefined): boolean {
  return getPrimaryRoleCode(userProfile) === "VEHICLE_OWNER";
}

export function isPlatformAdmin(userProfile: UserProfile | null | undefined): boolean {
  const role = getPrimaryRoleCode(userProfile);
  return (
    role === "SUPER_ADMIN" ||
    role === "PLATFORM_ADMIN" ||
    (typeof role === "string" && role.startsWith("PLATFORM_ADMIN"))
  );
}

export function isStaff(userProfile: UserProfile | null | undefined): boolean {
  const role = getPrimaryRoleCode(userProfile);
  return typeof role === "string" && role.startsWith("STAFF_");
}

export function isCustomCreatedRole(userProfile: UserProfile | null | undefined): boolean {
  const roles = userProfile?.user?.roles ?? [];
  return roles.some((r) => r.systemDefault === 0);
}
