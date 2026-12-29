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
  if (s === "SIGN_UP" || s === "PENDING" || s === "AWAITING_APPROVAL" || s === "CREATED") {
    return "PENDING";
  }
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
  totalCancelledOrders: number;
  blockedUntil: string | null;
  ongoingBids: number;
  accountStatusRaw: string;
  userAddress?: {
    state?: string;
    district?: string;
    localLevel?: string;
    streetAddress?: string;
  };
}

export interface NormalizedShipper extends ShipperDto {
  companyContactNumber: string | null;
  shipperCategory: string | null;
  normalBid: boolean;
  platformDepth: boolean;
  contractShipper: boolean;
  onGoingTrips: number;
  onGoingOrders: number;
  staffCount: number;
  cancelledOrders: number;
  totalCancelledOrders: number;
  blockedUntil: string | null;
  accountStatusRaw: string;
  userAddress?: {
    state?: string;
    district?: string;
    localLevel?: string;
    streetAddress?: string;
  };
  contactPerson?: Array<{
    key?: string;
    contactPersonId?: number;
    name: string;
    contactNumber: string;
    designation: string;
    email: string;
  }>;
  alternativeContacts?: string[];
  registrationNumber?: string | null;
}

export interface NormalizedVehicleOwner extends VehicleOwnerDto {
  companyContactNumber: string | null;
  vehicleOwnerCategory: string | null;
  completedBids: number;
  cancelledOrders: number;
  totalCancelledOrders: number;
  blockedUntil: string | null;
  contractOwner: boolean;
  pendingVehicles: number;
  approvalPendingVehicles: number;
  editRequestedVehicles: number;
  driverCount: number;
  ongoingBids: number;
  accountStatusRaw: string;
  userAddress?: {
    state?: string;
    district?: string;
    localLevel?: string;
    streetAddress?: string;
  };
  contactPerson?: Array<{
    key?: string;
    contactPersonId?: number;
    name: string;
    contactNumber: string;
    designation: string;
    email: string;
  }>;
}

export interface NormalizedPlatformUser extends UserEntity {
  accountStatusRaw: string;
  shipperName?: string | null;
  createdAt?: string;
}

export function normalizeDriver(raw: unknown): NormalizedDriver {
  const o = asRecord(raw);
  const nestedUser = asRecord(o.user);
  const u = Object.keys(nestedUser).length > 0 ? nestedUser : o;
  const userAuth = asRecord(u.__userAuth__ ?? o.__userAuth__);
  const ownerObj = asRecord(o.vehicleOwner);
  const ownerUser = asRecord(ownerObj.userId);
  const ownerCompany = asRecord(ownerUser.company);
  const addrObj = asRecord(o.userAddress ?? u.address);
  const adminDiv = asRecord(addrObj.administrativeDivision);

  const firstName = asStr(u.firstName ?? u.first_name ?? o.firstName ?? o.first_name);
  const middleName = asOptionalStr(u.middleName ?? u.middle_name ?? o.middleName ?? o.middle_name);
  const lastName = asStr(u.lastName ?? u.last_name ?? o.lastName ?? o.last_name);
  const fullName =
    asStr(o.fullName ?? o.full_name ?? u.fullName ?? u.full_name) ||
    joinName(firstName, middleName, lastName) ||
    "—";

  const ownerFull =
    asStr(o.vehicleOwnerName ?? o.vehicle_owner_name) ||
    asStr(ownerCompany.companyName) ||
    joinName(
      ownerUser.firstName ?? o.ownerFirstName ?? o.owner_first_name,
      ownerUser.middleName,
      ownerUser.lastName ?? o.ownerLastName ?? o.owner_last_name
    );

  const isApproved =
    typeof u.isApproved === "boolean"
      ? u.isApproved
      : typeof o.isApproved === "boolean"
      ? o.isApproved
      : undefined;
  const isActive =
    typeof u.isActive === "boolean"
      ? u.isActive
      : typeof o.isActive === "boolean"
      ? o.isActive
      : undefined;

  const accountStatusRaw = asStr(
    u.accountStatus ?? u.account_status ?? o.accountStatus ?? o.account_status ?? o.status
  );
  const status = normalizeAccountStatus(accountStatusRaw, isApproved, isActive);

  const assignedVehRaw =
    o.assignedVehicle ??
    o.assigned_vehicle ??
    o.assignedVehicleNumber ??
    o.assigned_vehicle_number;
  const assignedVehicleNumber =
    typeof assignedVehRaw === "string"
      ? asOptionalStr(assignedVehRaw)
      : assignedVehRaw && typeof assignedVehRaw === "object"
      ? asOptionalStr(
          asRecord(assignedVehRaw).vehicleNumber ?? asRecord(assignedVehRaw).vehicle_number
        )
      : null;

  const tqmsId = asOptionalStr(o.tqmsId ?? o.tqms_id ?? u.tqmsId);
  const tqmsStatus =
    asStr(o.tqmsStatus ?? o.tqms_status) || (tqmsId ? "VERIFIED" : "PENDING");

  const cancelled = asNum(
    userAuth.cancelledOrders ?? o.cancelledOrders ?? o.cancelled_orders ?? 0
  );
  const totalCancelled = asNum(
    userAuth.totalCancelledOrders ?? o.totalCancelledOrders ?? cancelled
  );

  return {
    driverId: asNum(o.driverId ?? o.driver_id ?? o.id),
    userId:
      u.userId !== undefined || o.userId !== undefined || o.user_id !== undefined
        ? asNum(u.userId ?? o.userId ?? o.user_id)
        : undefined,
    firstName,
    middleName,
    lastName,
    fullName,
    email: asOptionalStr(u.email ?? o.email),
    contactNumber: asStr(u.contactNumber ?? u.contact_number ?? o.contactNumber ?? o.contact_number),
    licenseNumber: asStr(o.licenseNumber ?? o.license_number),
    licenseExpiry: asOptionalStr(
      o.licenseExpiry ?? o.licenseExpiryDate ?? o.license_expiry ?? o.license_expiry_date
    ),
    citizenshipNumber: asOptionalStr(
      u.citizenshipNumber ?? u.citizenship_number ?? o.citizenshipNumber ?? o.citizenship_number
    ),
    vehicleOwnerId:
      ownerObj.vehicleOwnerId !== undefined ||
      o.vehicleOwnerId !== undefined ||
      o.vehicle_owner_id !== undefined
        ? asNum(ownerObj.vehicleOwnerId ?? o.vehicleOwnerId ?? o.vehicle_owner_id)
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
    pointsBalance: asNum(u.point ?? u.points ?? o.pointsBalance ?? o.points_balance ?? o.points ?? o.point ?? 0),
    cancelledOrders: cancelled,
    totalCancelledOrders: totalCancelled,
    blockedUntil: asOptionalStr(userAuth.blockedUntil ?? o.blockedUntil ?? o.blocked_until),
    ongoingBids: asNum(o.ongoingBids ?? 0),
    accountStatusRaw: accountStatusRaw || status,
    userAddress: Object.keys(addrObj).length > 0
      ? {
          state: asStr(addrObj.state ?? adminDiv.state),
          district: asStr(addrObj.district ?? adminDiv.district),
          localLevel: asStr(addrObj.localLevel ?? addrObj.municipality ?? adminDiv.municipality),
          streetAddress: asStr(addrObj.streetAddress),
        }
      : undefined,
  };
}

export function normalizeShipper(raw: unknown): NormalizedShipper {
  const o = asRecord(raw);
  // In legacy /users/shipper/list, `userId` can be a nested User object!
  const nestedUser = typeof o.userId === "object" && o.userId !== null ? asRecord(o.userId) : {};
  const u = Object.keys(nestedUser).length > 0 ? nestedUser : o;
  const company = asRecord(u.company ?? o.company);
  const userAuth = asRecord(u.__userAuth__ ?? o.__userAuth__);
  const addrObj = asRecord(o.userAddress ?? u.address);
  const adminDiv = asRecord(addrObj.administrativeDivision);

  const shipperCategory = asOptionalStr(o.shipperCategory ?? o.shipper_category);
  const firstName = asStr(u.firstName ?? u.first_name ?? o.firstName);
  const middleName = asOptionalStr(u.middleName ?? u.middle_name ?? o.middleName);
  const lastName = asStr(u.lastName ?? u.last_name ?? o.lastName);
  const fullName =
    asStr(o.contactPersonName ?? o.contact_person_name) ||
    joinName(firstName, middleName, lastName) ||
    "—";
  const companyName =
    asStr(company.companyName ?? o.companyName ?? o.company_name) ||
    (shipperCategory === "INDIVIDUAL" ? fullName : "") ||
    fullName;

  const resolvedUserId = asNum(
    typeof o.userId === "number" || typeof o.userId === "string"
      ? o.userId
      : u.userId ?? o.user_id ?? o.shipperId ?? o.shipper_id ?? o.id
  );
  const shipperId = asNum(o.shipperId ?? o.shipper_id ?? o.id ?? resolvedUserId);

  const isApproved = Boolean(u.isApproved ?? o.isApproved ?? o.is_approved ?? false);
  const accountStatusRaw = asStr(
    u.accountStatus ?? u.account_status ?? o.accountStatus ?? o.account_status ?? o.status
  );

  const cancelled = asNum(userAuth.cancelledOrders ?? o.cancelledOrders ?? 0);
  const totalCancelled = asNum(userAuth.totalCancelledOrders ?? o.totalCancelledOrders ?? cancelled);

  const contactPersonRaw = Array.isArray(o.contactPerson) ? o.contactPerson : [];

  return {
    shipperId,
    userId: resolvedUserId || shipperId,
    companyName,
    contactPersonName: fullName,
    email: asStr(u.email ?? o.email),
    contactNumber: asStr(
      u.contactNumber ?? u.contact_number ?? company.companyContactNumber ?? o.contactNumber ?? o.contact_number
    ),
    companyContactNumber: asOptionalStr(
      company.companyContactNumber ?? o.companyContactNumber ?? o.company_contact_number
    ),
    panNumber: asOptionalStr(
      company.PANVATNumber ?? o.PANNumber ?? o.panNumber ?? o.pan_number
    ),
    registrationNumber: asOptionalStr(company.registrationNumber ?? o.registrationNumber),
    address: asOptionalStr(
      typeof u.address === "string"
        ? u.address
        : o.address && typeof o.address === "string"
        ? o.address
        : [addrObj.streetAddress, addrObj.localLevel ?? adminDiv.municipality, addrObj.district ?? adminDiv.district, addrObj.state ?? adminDiv.state]
            .filter(Boolean)
            .join(", ")
    ),
    isApproved,
    tripAccess: Boolean(o.tripAccess ?? o.trip_access ?? false),
    normalBid: Boolean(o.normalBid ?? o.normal_bid ?? true),
    platformDepth: Boolean(o.platformDepth ?? o.platform_depth ?? false),
    contractShipper: Boolean(o.contractShipper ?? o.contract_shipper ?? o.isContractShipper ?? false),
    onGoingTrips: asNum(o.onGoingTrips ?? 0),
    onGoingOrders: asNum(o.onGoingOrders ?? 0),
    staffCount: asNum(o.staffCount ?? 0),
    totalOrders: asNum(o.totalOrders ?? o.total_orders ?? 0),
    status: normalizeAccountStatus(accountStatusRaw, isApproved),
    shipperCategory,
    cancelledOrders: cancelled,
    totalCancelledOrders: totalCancelled,
    blockedUntil: asOptionalStr(userAuth.blockedUntil ?? o.blockedUntil),
    accountStatusRaw: accountStatusRaw || (isApproved ? "ACTIVE" : "PENDING"),
    createdAt: asStr(o.createdAt ?? o.created_at),
    userAddress: Object.keys(addrObj).length > 0
      ? {
          state: asStr(addrObj.state ?? adminDiv.state),
          district: asStr(addrObj.district ?? adminDiv.district),
          localLevel: asStr(addrObj.localLevel ?? addrObj.municipality ?? adminDiv.municipality),
          streetAddress: asStr(addrObj.streetAddress),
        }
      : undefined,
    contactPerson: contactPersonRaw.map((cp, idx) => {
      const c = asRecord(cp);
      return {
        key: String(c.contactPersonId ?? c.key ?? idx),
        contactPersonId: c.contactPersonId ? asNum(c.contactPersonId) : undefined,
        name: asStr(c.name),
        contactNumber: asStr(c.contactNumber),
        designation: asStr(c.designation),
        email: asStr(c.email),
      };
    }),
    alternativeContacts: Array.isArray(o.alternativeContacts)
      ? o.alternativeContacts.map((x) => asStr(x)).filter(Boolean)
      : [],
  };
}

export function normalizeVehicleOwner(raw: unknown): NormalizedVehicleOwner {
  const o = asRecord(raw);
  const nestedUser = typeof o.userId === "object" && o.userId !== null ? asRecord(o.userId) : {};
  const u = Object.keys(nestedUser).length > 0 ? nestedUser : o;
  const company = asRecord(u.company ?? o.company);
  const userAuth = asRecord(u.__userAuth__ ?? o.__userAuth__);
  const addrObj = asRecord(o.userAddress ?? u.address);
  const adminDiv = asRecord(addrObj.administrativeDivision);

  const firstName = asStr(u.firstName ?? u.first_name ?? o.firstName);
  const middleName = asOptionalStr(u.middleName ?? u.middle_name ?? o.middleName);
  const lastName = asStr(u.lastName ?? u.last_name ?? o.lastName);

  const fullName =
    asStr(o.fullName ?? o.full_name) ||
    joinName(firstName, middleName, lastName) ||
    "—";
  const companyName = asOptionalStr(company.companyName ?? o.companyName ?? o.company_name);
  const isApproved = Boolean(u.isApproved ?? o.isApproved ?? o.is_approved ?? false);
  const isActive =
    typeof u.isActive === "boolean"
      ? u.isActive
      : typeof o.isActive === "boolean"
      ? o.isActive
      : undefined;
  const accountStatusRaw = asStr(
    u.accountStatus ?? u.account_status ?? o.accountStatus ?? o.account_status ?? o.status
  );
  const tqmsId = asOptionalStr(o.tqmsId ?? o.tqms_id ?? u.tqmsId);

  const resolvedUserId = asNum(
    typeof o.userId === "number" || typeof o.userId === "string"
      ? o.userId
      : u.userId ?? o.user_id ?? o.vehicleOwnerId ?? o.vehicle_owner_id ?? o.id
  );
  const vehicleOwnerId = asNum(
    o.vehicleOwnerId ?? o.vehicle_owner_id ?? o.id ?? resolvedUserId
  );

  const cancelled = asNum(userAuth.cancelledOrders ?? o.cancelledOrders ?? o.cancelled_orders ?? 0);
  const totalCancelled = asNum(userAuth.totalCancelledOrders ?? o.totalCancelledOrders ?? cancelled);

  const contactPersonRaw = Array.isArray(o.contactPerson) ? o.contactPerson : [];

  return {
    vehicleOwnerId,
    userId: resolvedUserId || vehicleOwnerId,
    companyName,
    fullName,
    email: asStr(company.email ?? u.email ?? o.email),
    contactNumber: asStr(u.contactNumber ?? u.contact_number ?? o.contactNumber ?? o.contact_number),
    companyContactNumber: asOptionalStr(
      company.companyContactNumber ?? o.companyContactNumber ?? o.company_contact_number
    ),
    vehicleOwnerCategory: asOptionalStr(o.vehicleOwnerCategory ?? o.vehicle_owner_category),
    panNumber: asOptionalStr(company.PANVATNumber ?? o.PANNumber ?? o.panNumber ?? o.pan_number),
    totalVehicles: asNum(
      o.totalVehicles ?? o.vehicleCount ?? o.total_vehicles ?? o.vehicle_count ?? 0
    ),
    completedBids: asNum(
      o.completedBids ?? o.totalBids ?? o.bidCount ?? o.completed_bids ?? o.bid_count ?? 0
    ),
    pointsBalance: asNum(
      u.point ?? u.points ?? o.pointsBalance ?? o.points_balance ?? o.points ?? o.point ?? 0
    ),
    isApproved,
    tqmsVerified: Boolean(o.tqmsVerified ?? o.tqms_verified ?? tqmsId),
    contractOwner: Boolean(o.contractOwner ?? o.contract_owner ?? o.isContractOwner ?? false),
    status: normalizeAccountStatus(accountStatusRaw, isApproved, isActive),
    cancelledOrders: cancelled,
    totalCancelledOrders: totalCancelled,
    blockedUntil: asOptionalStr(userAuth.blockedUntil ?? o.blockedUntil ?? o.blocked_until),
    pendingVehicles: asNum(o.pendingVehicles ?? 0),
    approvalPendingVehicles: asNum(o.approvalPendingVehicles ?? 0),
    editRequestedVehicles: asNum(o.editRequestedVehicles ?? 0),
    driverCount: asNum(o.driverCount ?? 0),
    ongoingBids: asNum(o.ongoingBids ?? 0),
    accountStatusRaw: accountStatusRaw || (isApproved ? "ACTIVE" : "PENDING"),
    createdAt: asStr(o.createdAt ?? o.created_at),
    userAddress: Object.keys(addrObj).length > 0
      ? {
          state: asStr(addrObj.state ?? adminDiv.state),
          district: asStr(addrObj.district ?? adminDiv.district),
          localLevel: asStr(addrObj.localLevel ?? addrObj.municipality ?? adminDiv.municipality),
          streetAddress: asStr(addrObj.streetAddress),
        }
      : undefined,
    contactPerson: contactPersonRaw.map((cp, idx) => {
      const c = asRecord(cp);
      return {
        key: String(c.contactPersonId ?? c.key ?? idx),
        contactPersonId: c.contactPersonId ? asNum(c.contactPersonId) : undefined,
        name: asStr(c.name),
        contactNumber: asStr(c.contactNumber),
        designation: asStr(c.designation),
        email: asStr(c.email),
      };
    }),
  };
}

export function normalizePlatformUser(raw: unknown): NormalizedPlatformUser {
  const o = asRecord(raw);
  const nestedUser = asRecord(o.user);
  const u = Object.keys(nestedUser).length > 0 ? nestedUser : o;
  const nestedUserId =
    typeof o.userId === "object" && o.userId !== null ? asRecord(o.userId) : {};
  const src = Object.keys(nestedUserId).length > 0 ? nestedUserId : u;

  const firstName = asStr(src.firstName ?? src.first_name ?? o.firstName);
  const middleName = asOptionalStr(src.middleName ?? src.middle_name ?? o.middleName);
  const lastName = asStr(src.lastName ?? src.last_name ?? o.lastName);
  const isApproved = Boolean(src.isApproved ?? src.is_approved ?? o.isApproved ?? o.is_approved ?? false);
  const accountStatusRaw = asStr(
    src.accountStatus ?? src.account_status ?? o.accountStatus ?? o.account_status ?? o.status
  );

  const staffObj = asRecord(src.staff ?? o.staff);
  const shipperUser = asRecord(staffObj.shipperUser);
  const shipperCompany = asRecord(src.company ?? shipperUser.company ?? o.company);
  const shipperName =
    asOptionalStr(src.shipperName ?? o.shipperName) ||
    asOptionalStr(shipperCompany.companyName) ||
    (Object.keys(shipperUser).length > 0
      ? asOptionalStr(joinName(shipperUser.firstName, shipperUser.middleName, shipperUser.lastName))
      : null);

  const rawRoles = o.roles ?? src.roles ?? o.__roles__;
  const resolvedRoles = normalizeRoleAssignments(rawRoles);
  const resolvedFallbackRoles =
    resolvedRoles.length > 0
      ? resolvedRoles
      : o.shipperId
      ? [{ roleId: 2, roleCode: "SHIPPER", roleName: "Shipper", systemDefault: 1 }]
      : [];

  return {
    userId: asNum(src.userId ?? src.user_id ?? o.userId ?? o.id),
    firstName,
    middleName,
    lastName,
    email: asStr(src.email ?? o.email),
    contactNumber: asStr(src.contactNumber ?? src.contact_number ?? o.contactNumber),
    isApproved,
    isVerified: Boolean(src.isVerified ?? o.isVerified ?? false),
    emailVerified: Boolean(src.emailVerified ?? o.emailVerified ?? false),
    points: asNum(src.points ?? src.point ?? o.points ?? 0),
    roles: resolvedFallbackRoles,
    permissions: Array.isArray(src.permissions ?? o.permissions)
      ? ((src.permissions ?? o.permissions) as unknown[]).filter(
          (p): p is string => typeof p === "string"
        )
      : [],
    company:
      src.company && typeof src.company === "object"
        ? (src.company as UserEntity["company"])
        : asOptionalStr(src.companyName ?? o.companyName)
        ? { companyName: asStr(src.companyName ?? o.companyName) }
        : undefined,
    staff:
      Object.keys(staffObj).length > 0
        ? (staffObj as UserEntity["staff"])
        : undefined,
    shipperName,
    accountStatusRaw: accountStatusRaw || (isApproved ? "ACTIVE" : "PENDING"),
    createdAt: asStr(src.createdAt ?? src.created_at ?? o.createdAt ?? o.created_at) || undefined,
  };
}
