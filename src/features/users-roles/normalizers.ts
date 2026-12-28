import type { UserEntity, UserRole } from "@/core/contracts/auth";
import type { DriverDto, ShipperDto, VehicleOwnerDto } from "@/core/contracts/domain";

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

function asStr(v: unknown): string {
  return typeof v === "string" ? v.trim() : v === null || v === undefined ? "" : String(v);
}

function asOptionalStr(v: unknown): string | null {
  const s = asStr(v);
  return s ? s : null;
}

function asNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function joinName(first: unknown, middle: unknown, last: unknown): string {
  return [asStr(first), asStr(middle), asStr(last)].filter(Boolean).join(" ").trim();
}

function normalizeAccountStatus(
  rawStatus: unknown,
  isApproved?: boolean,
  isActive?: boolean
): "ACTIVE" | "PENDING" | "BLOCKED" | "INACTIVE" {
  const s = asStr(rawStatus).toUpperCase();
  if (s === "BLOCKED" || s === "SUSPENDED") return "BLOCKED";
  if (s === "INACTIVE" || s === "DISABLED" || s === "REJECTED") return "INACTIVE";
  if (s === "ACTIVE" || s === "APPROVED") return "ACTIVE";
  if (s === "SIGN_UP" || s === "PENDING" || s === "AWAITING_APPROVAL") return "PENDING";
  if (isActive === false) return "INACTIVE";
  if (isApproved === false) return "PENDING";
  return "ACTIVE";
}

function normalizeRoleAssignments(rawRoles: unknown): UserRole[] {
  if (!Array.isArray(rawRoles)) return [];
  return rawRoles.map((entry, idx) => {
    if (typeof entry === "string") {
      const code = entry.trim().toUpperCase();
      return {
        roleId: idx + 1,
        roleCode: code,
        roleName: code
          .replace(/_/g, " ")
          .toLowerCase()
          .replace(/\b\w/g, (ch) => ch.toUpperCase()),
        systemDefault: 1,
      };
    }
    const obj = asRecord(entry);
    const code = asStr(obj.roleCode ?? obj.role_code ?? obj.code ?? "USER").toUpperCase();
    return {
      roleId: asNum(obj.roleId ?? obj.role_id ?? idx + 1, idx + 1),
      roleCode: code,
      roleName: asStr(obj.roleName ?? obj.role_name ?? obj.name) || code,
      systemDefault: asNum(obj.systemDefault ?? obj.system_default ?? 0, 0),
    };
  });
}

export interface NormalizedDriver extends DriverDto {
  bidAuthority: boolean;
  pointsBalance: number;
  cancelledOrders: number;
  blockedUntil: string | null;
  accountStatusRaw: string;
}

export interface NormalizedShipper extends ShipperDto {
  companyContactNumber: string | null;
  shipperCategory: string | null;
  accountStatusRaw: string;
}

export interface NormalizedVehicleOwner extends VehicleOwnerDto {
  companyContactNumber: string | null;
  completedBids: number;
  cancelledOrders: number;
  blockedUntil: string | null;
  accountStatusRaw: string;
}

export interface NormalizedPlatformUser extends UserEntity {
  accountStatusRaw: string;
  createdAt?: string;
}

export function normalizeDriver(raw: unknown): NormalizedDriver {
  const o = asRecord(raw);
  const firstName = asStr(o.firstName ?? o.first_name);
  const middleName = asOptionalStr(o.middleName ?? o.middle_name);
  const lastName = asStr(o.lastName ?? o.last_name);
  const fullName =
    asStr(o.fullName ?? o.full_name) || joinName(firstName, middleName, lastName) || "—";

  const ownerFull =
    asStr(o.vehicleOwnerName ?? o.vehicle_owner_name) ||
    joinName(o.ownerFirstName ?? o.owner_first_name, "", o.ownerLastName ?? o.owner_last_name);

  const isApproved =
    typeof o.isApproved === "boolean"
      ? o.isApproved
      : typeof o.is_approved === "boolean"
      ? o.is_approved
      : undefined;
  const isActive =
    typeof o.isActive === "boolean"
      ? o.isActive
      : typeof o.is_active === "boolean"
      ? o.is_active
      : undefined;

  const accountStatusRaw = asStr(o.accountStatus ?? o.account_status ?? o.status);
  const status = normalizeAccountStatus(accountStatusRaw, isApproved, isActive);

  const assignedVehRaw = o.assignedVehicle ?? o.assigned_vehicle ?? o.assignedVehicleNumber ?? o.assigned_vehicle_number;
  const assignedVehicleNumber =
    typeof assignedVehRaw === "string"
      ? asOptionalStr(assignedVehRaw)
      : assignedVehRaw && typeof assignedVehRaw === "object"
      ? asOptionalStr(
          asRecord(assignedVehRaw).vehicleNumber ?? asRecord(assignedVehRaw).vehicle_number
        )
      : null;

  const tqmsId = asOptionalStr(o.tqmsId ?? o.tqms_id);
  const tqmsStatus =
    asStr(o.tqmsStatus ?? o.tqms_status) || (tqmsId ? "VERIFIED" : "PENDING");

  return {
    driverId: asNum(o.driverId ?? o.driver_id ?? o.id),
    userId: o.userId !== undefined || o.user_id !== undefined ? asNum(o.userId ?? o.user_id) : undefined,
    firstName,
    middleName,
    lastName,
    fullName,
    email: asOptionalStr(o.email),
    contactNumber: asStr(o.contactNumber ?? o.contact_number),
    licenseNumber: asStr(o.licenseNumber ?? o.license_number),
    licenseExpiry: asOptionalStr(
      o.licenseExpiry ?? o.licenseExpiryDate ?? o.license_expiry ?? o.license_expiry_date
    ),
    citizenshipNumber: asOptionalStr(o.citizenshipNumber ?? o.citizenship_number),
    vehicleOwnerId:
      o.vehicleOwnerId !== undefined || o.vehicle_owner_id !== undefined
        ? asNum(o.vehicleOwnerId ?? o.vehicle_owner_id)
        : undefined,
    vehicleOwnerName: ownerFull || undefined,
    assignedVehicleId:
      o.assignedVehicleId !== null && o.assignedVehicleId !== undefined
        ? asNum(o.assignedVehicleId)
        : o.assigned_vehicle_id !== null && o.assigned_vehicle_id !== undefined
        ? asNum(o.assigned_vehicle_id)
        : null,
    assignedVehicleNumber,
    status,
    tqmsStatus,
    createdAt: asStr(o.createdAt ?? o.created_at),
    bidAuthority: Boolean(o.bidAuthority ?? o.bid_authority ?? false),
    pointsBalance: asNum(o.pointsBalance ?? o.points_balance ?? o.points ?? o.point ?? 0),
    cancelledOrders: asNum(o.cancelledOrders ?? o.cancelled_orders ?? 0),
    blockedUntil: asOptionalStr(o.blockedUntil ?? o.blocked_until),
    accountStatusRaw: accountStatusRaw || status,
  };
}

export function normalizeShipper(raw: unknown): NormalizedShipper {
  const o = asRecord(raw);
  const fullName =
    asStr(o.contactPersonName ?? o.contact_person_name) ||
    joinName(o.firstName ?? o.first_name, o.middleName ?? o.middle_name, o.lastName ?? o.last_name) ||
    "—";
  const companyName = asStr(o.companyName ?? o.company_name) || fullName;
  const isApproved = Boolean(o.isApproved ?? o.is_approved ?? false);
  const accountStatusRaw = asStr(o.accountStatus ?? o.account_status ?? o.status);

  return {
    shipperId: asNum(o.shipperId ?? o.shipper_id ?? o.id),
    userId: asNum(o.userId ?? o.user_id ?? o.shipperId ?? o.shipper_id),
    companyName,
    contactPersonName: fullName,
    email: asStr(o.email),
    contactNumber: asStr(o.contactNumber ?? o.contact_number),
    companyContactNumber: asOptionalStr(
      o.companyContactNumber ?? o.company_contact_number
    ),
    panNumber: asOptionalStr(o.panNumber ?? o.pan_number),
    address: asOptionalStr(o.address),
    isApproved,
    tripAccess: Boolean(o.tripAccess ?? o.trip_access ?? false),
    totalOrders: asNum(o.totalOrders ?? o.total_orders ?? 0),
    status: normalizeAccountStatus(accountStatusRaw, isApproved),
    shipperCategory: asOptionalStr(o.shipperCategory ?? o.shipper_category),
    accountStatusRaw: accountStatusRaw || (isApproved ? "ACTIVE" : "PENDING"),
    createdAt: asStr(o.createdAt ?? o.created_at),
  };
}

export function normalizeVehicleOwner(raw: unknown): NormalizedVehicleOwner {
  const o = asRecord(raw);
  const fullName =
    asStr(o.fullName ?? o.full_name) ||
    joinName(o.firstName ?? o.first_name, o.middleName ?? o.middle_name, o.lastName ?? o.last_name) ||
    "—";
  const isApproved = Boolean(o.isApproved ?? o.is_approved ?? false);
  const isActive =
    typeof o.isActive === "boolean"
      ? o.isActive
      : typeof o.is_active === "boolean"
      ? o.is_active
      : undefined;
  const accountStatusRaw = asStr(o.accountStatus ?? o.account_status ?? o.status);
  const tqmsId = asOptionalStr(o.tqmsId ?? o.tqms_id);

  return {
    vehicleOwnerId: asNum(o.vehicleOwnerId ?? o.vehicle_owner_id ?? o.id),
    userId: asNum(o.userId ?? o.user_id ?? o.vehicleOwnerId ?? o.vehicle_owner_id),
    companyName: asOptionalStr(o.companyName ?? o.company_name),
    fullName,
    email: asStr(o.email),
    contactNumber: asStr(o.contactNumber ?? o.contact_number),
    companyContactNumber: asOptionalStr(
      o.companyContactNumber ?? o.company_contact_number
    ),
    panNumber: asOptionalStr(o.panNumber ?? o.pan_number),
    totalVehicles: asNum(o.totalVehicles ?? o.vehicleCount ?? o.total_vehicles ?? o.vehicle_count ?? 0),
    completedBids: asNum(o.completedBids ?? o.bidCount ?? o.completed_bids ?? o.bid_count ?? 0),
    pointsBalance: asNum(o.pointsBalance ?? o.points_balance ?? o.points ?? o.point ?? 0),
    isApproved,
    tqmsVerified: Boolean(o.tqmsVerified ?? o.tqms_verified ?? tqmsId),
    status: normalizeAccountStatus(accountStatusRaw, isApproved, isActive),
    cancelledOrders: asNum(o.cancelledOrders ?? o.cancelled_orders ?? 0),
    blockedUntil: asOptionalStr(o.blockedUntil ?? o.blocked_until),
    accountStatusRaw: accountStatusRaw || (isApproved ? "ACTIVE" : "PENDING"),
    createdAt: asStr(o.createdAt ?? o.created_at),
  };
}

export function normalizePlatformUser(raw: unknown): NormalizedPlatformUser {
  const o = asRecord(raw);
  const firstName = asStr(o.firstName ?? o.first_name);
  const middleName = asOptionalStr(o.middleName ?? o.middle_name);
  const lastName = asStr(o.lastName ?? o.last_name);
  const isApproved = Boolean(o.isApproved ?? o.is_approved ?? false);
  const accountStatusRaw = asStr(o.accountStatus ?? o.account_status ?? o.status);

  return {
    userId: asNum(o.userId ?? o.user_id ?? o.id),
    firstName,
    middleName,
    lastName,
    email: asStr(o.email),
    contactNumber: asStr(o.contactNumber ?? o.contact_number),
    isApproved,
    isVerified: Boolean(o.isVerified ?? o.is_verified ?? false),
    emailVerified: Boolean(o.emailVerified ?? o.email_verified ?? false),
    points: asNum(o.points ?? o.point ?? 0),
    roles: normalizeRoleAssignments(o.roles),
    permissions: Array.isArray(o.permissions)
      ? o.permissions.filter((p): p is string => typeof p === "string")
      : [],
    company:
      o.company && typeof o.company === "object"
        ? (o.company as UserEntity["company"])
        : asOptionalStr(o.companyName ?? o.company_name)
        ? { companyName: asStr(o.companyName ?? o.company_name) }
        : undefined,
    accountStatusRaw: accountStatusRaw || (isApproved ? "ACTIVE" : "PENDING"),
    createdAt: asStr(o.createdAt ?? o.created_at) || undefined,
  };
}
