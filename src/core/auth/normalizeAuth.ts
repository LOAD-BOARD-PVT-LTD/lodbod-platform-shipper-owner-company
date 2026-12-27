import { decodeJwt } from "jose";
import type { BackendRestAdapter } from "@/core/contracts/api";
import type {
  AuthSessionPayload,
  FederateResponse,
  LoginMethod,
  SessionTokens,
  UserAddress,
  UserEntity,
  UserProfile,
  UserRole,
} from "@/core/contracts/auth";

export function normalizeSessionTokens(raw: unknown): SessionTokens | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const tokenContainer =
    obj.tokens && typeof obj.tokens === "object"
      ? (obj.tokens as Record<string, unknown>)
      : obj;

  const accessToken =
    typeof tokenContainer.accessToken === "string"
      ? tokenContainer.accessToken
      : typeof tokenContainer.access_token === "string"
      ? tokenContainer.access_token
      : typeof tokenContainer.token === "string"
      ? tokenContainer.token
      : null;

  if (!accessToken) return null;

  const refreshToken =
    typeof tokenContainer.refreshToken === "string"
      ? tokenContainer.refreshToken
      : typeof tokenContainer.refresh_token === "string"
      ? tokenContainer.refresh_token
      : "";

  const idToken =
    typeof tokenContainer.idToken === "string"
      ? tokenContainer.idToken
      : typeof tokenContainer.id_token === "string"
      ? tokenContainer.id_token
      : undefined;

  const expiresRaw =
    tokenContainer.expiresInSeconds ??
    tokenContainer.expires_in ??
    tokenContainer.expiresIn;
  const expiresInSeconds =
    typeof expiresRaw === "number" && Number.isFinite(expiresRaw)
      ? expiresRaw
      : 3600;

  return {
    accessToken,
    refreshToken,
    idToken,
    expiresInSeconds,
  };
}

function unwrapNestedData(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (
    "data" in obj &&
    obj.data &&
    typeof obj.data === "object" &&
    !Array.isArray(obj.data) &&
    !("user" in obj) &&
    !("userId" in obj) &&
    !("contactNumber" in obj) &&
    !("contact_number" in obj) &&
    !("username" in obj) &&
    !("loginMethod" in obj) &&
    !("login_method" in obj)
  ) {
    return obj.data as Record<string, unknown>;
  }
  return obj;
}

export function normalizeFederateResponse(
  raw: unknown,
  fallbackUsername: string
): FederateResponse {
  const obj = unwrapNestedData(raw) ?? {};
  const contactRaw = obj.contactNumber ?? obj.contact_number;
  const contactNumber =
    contactRaw !== undefined && contactRaw !== null && String(contactRaw).trim() !== ""
      ? String(contactRaw).trim()
      : undefined;
  const email =
    typeof obj.email === "string" && obj.email.trim() !== ""
      ? obj.email.trim()
      : undefined;
  const usernameRaw =
    typeof obj.username === "string" && obj.username.trim() !== ""
      ? obj.username.trim()
      : undefined;
  const username = usernameRaw ?? contactNumber ?? email ?? fallbackUsername.trim();

  const methodRaw = String(obj.loginMethod ?? obj.login_method ?? obj.type ?? "PASSWORD")
    .trim()
    .toUpperCase();
  const loginMethod: LoginMethod = methodRaw === "OTP" ? "OTP" : "PASSWORD";

  const hasIsVerified = "isVerified" in obj || "is_verified" in obj;
  const isVerifiedRaw = "isVerified" in obj ? obj.isVerified : obj.is_verified;
  const isVerified = hasIsVerified ? Boolean(isVerifiedRaw) : true;

  const emailVerified = Boolean(obj.emailVerified ?? obj.email_verified ?? false);

  const cancelledRaw = obj.cancelledOrders ?? obj.cancelled_orders ?? 0;
  const cancelledNum = Number(cancelledRaw);
  const cancelledOrders = Number.isFinite(cancelledNum) ? cancelledNum : 0;

  const blockedRaw = obj.blockedUntil ?? obj.blocked_until ?? null;
  const blockedUntil =
    typeof blockedRaw === "string" && blockedRaw.trim() !== "" ? blockedRaw : null;

  const maskedRaw = obj.maskedContact ?? obj.masked_contact;
  const maskedContact =
    typeof maskedRaw === "string" && maskedRaw.trim() !== "" ? maskedRaw : undefined;

  return {
    username,
    ...(contactNumber ? { contactNumber } : {}),
    ...(email ? { email } : {}),
    loginMethod,
    emailVerified,
    isVerified,
    cancelledOrders,
    blockedUntil,
    ...(maskedContact ? { maskedContact } : {}),
  };
}

function normalizeRoleEntry(entry: unknown, index: number): {
  role: UserRole;
  permissions: string[];
} | null {
  if (typeof entry === "string" && entry.trim()) {
    const code = entry.trim();
    return {
      role: {
        roleId: index + 1,
        roleName: code,
        roleCode: code,
      },
      permissions: [],
    };
  }
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    return null;
  }
  const r = entry as Record<string, unknown>;
  const roleCodeRaw = r.roleCode ?? r.role_code ?? r.code ?? r.roleName ?? r.role_name ?? r.name;
  if (typeof roleCodeRaw !== "string" || !roleCodeRaw.trim()) {
    return null;
  }
  const roleCode = roleCodeRaw.trim();
  const roleNameRaw = r.roleName ?? r.role_name ?? r.name ?? roleCode;
  const roleIdNum = Number(r.roleId ?? r.role_id ?? r.id ?? index + 1);
  const sysDefRaw = r.systemDefault ?? r.system_default;
  const systemDefault =
    typeof sysDefRaw === "number"
      ? sysDefRaw
      : typeof sysDefRaw === "boolean"
      ? sysDefRaw
        ? 1
        : 0
      : undefined;

  const perms = Array.isArray(r.permissions)
    ? r.permissions.filter((p): p is string => typeof p === "string" && p.trim().length > 0)
    : [];

  return {
    role: {
      roleId: Number.isFinite(roleIdNum) ? roleIdNum : index + 1,
      roleName: typeof roleNameRaw === "string" ? roleNameRaw : roleCode,
      roleCode,
      ...(systemDefault !== undefined ? { systemDefault } : {}),
    },
    permissions: perms,
  };
}

function safeDecodeJwtPayload(token?: string): Record<string, unknown> | null {
  if (!token || token.startsWith("mock.")) return null;
  try {
    const payload = decodeJwt(token);
    return payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function extractClaimsFromTokens(tokens?: SessionTokens): {
  userId?: number;
  name?: string;
  email?: string;
  roles: UserRole[];
  permissions: string[];
  rawUser?: Record<string, unknown>;
} {
  const candidates = [
    safeDecodeJwtPayload(tokens?.idToken),
    safeDecodeJwtPayload(tokens?.accessToken),
  ].filter((c): c is Record<string, unknown> => c !== null);

  let userId: number | undefined;
  let name: string | undefined;
  let email: string | undefined;
  let rawUser: Record<string, unknown> | undefined;
  const roles: UserRole[] = [];
  const seenRoleCodes = new Set<string>();
  const permissions = new Set<string>();

  for (const claims of candidates) {
    const nestedUser =
      claims.user && typeof claims.user === "object" && !Array.isArray(claims.user)
        ? (claims.user as Record<string, unknown>)
        : undefined;
    if (nestedUser && !rawUser) rawUser = nestedUser;

    if (userId === undefined) {
      const subCandidate =
        nestedUser?.userId ?? nestedUser?.user_id ?? nestedUser?.id ?? claims.userId ?? claims.user_id ?? claims.sub;
      const num = Number(subCandidate);
      if (subCandidate !== undefined && subCandidate !== null && Number.isFinite(num) && num > 0) {
        userId = num;
      }
    }

    if (!name) {
      const n = nestedUser?.name ?? claims.name;
      if (typeof n === "string" && n.trim()) name = n.trim();
    }
    if (!email) {
      const e = nestedUser?.email ?? claims.email;
      if (typeof e === "string" && e.trim()) email = e.trim();
    }

    const roleSources = [nestedUser?.roles, claims.roles, claims.role ? [claims.role] : undefined];
    for (const src of roleSources) {
      if (!Array.isArray(src)) continue;
      for (let i = 0; i < src.length; i += 1) {
        const normalized = normalizeRoleEntry(src[i], i);
        if (!normalized) continue;
        if (!seenRoleCodes.has(normalized.role.roleCode)) {
          seenRoleCodes.add(normalized.role.roleCode);
          roles.push(normalized.role);
        }
        for (const p of normalized.permissions) permissions.add(p);
      }
    }

    const permSources = [nestedUser?.permissions, claims.permissions, claims.scopes];
    for (const src of permSources) {
      if (!Array.isArray(src)) continue;
      for (const p of src) {
        if (typeof p === "string" && p.trim()) permissions.add(p.trim());
      }
    }
  }

  return {
    userId,
    name,
    email,
    roles,
    permissions: [...permissions],
    rawUser,
  };
}

function normalizeAddressString(addr: unknown): string | null {
  if (addr === null || addr === undefined) return null;
  if (typeof addr === "string") return addr;
  if (typeof addr === "object") {
    const a = addr as Record<string, unknown>;
    const street = typeof a.streetAddress === "string" ? a.streetAddress : typeof a.street_address === "string" ? a.street_address : "";
    const div =
      a.administrativeDivision && typeof a.administrativeDivision === "object"
        ? (a.administrativeDivision as Record<string, unknown>)
        : a;
    const parts = [
      street,
      div.municipality ?? div.localBody ?? div.municipalityName,
      div.district ?? div.districtName,
      div.state ?? div.province ?? div.provinceName,
    ]
      .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
      .map((p) => p.trim());
    return parts.length > 0 ? parts.join(", ") : null;
  }
  return String(addr);
}

export function normalizeUserProfile(
  raw: unknown,
  fallbackTokens?: SessionTokens
): UserProfile | null {
  const container = unwrapNestedData(raw);
  const tokenClaims = fallbackTokens ? extractClaimsFromTokens(fallbackTokens) : null;

  let userObj: Record<string, unknown> | null = null;
  let outerObj: Record<string, unknown> = {};

  if (container) {
    outerObj = container;
    if (container.profile && typeof container.profile === "object" && !Array.isArray(container.profile)) {
      const innerProfile = container.profile as Record<string, unknown>;
      outerObj = innerProfile;
      if (innerProfile.user && typeof innerProfile.user === "object" && !Array.isArray(innerProfile.user)) {
        userObj = innerProfile.user as Record<string, unknown>;
      } else if ("userId" in innerProfile || "user_id" in innerProfile || "id" in innerProfile) {
        userObj = innerProfile;
      }
    } else if (container.user && typeof container.user === "object" && !Array.isArray(container.user)) {
      userObj = container.user as Record<string, unknown>;
    } else if ("userId" in container || "user_id" in container || "id" in container) {
      userObj = container;
    }
  }

  if (!userObj && tokenClaims?.rawUser) {
    userObj = tokenClaims.rawUser;
  }
  if (!userObj && tokenClaims && (tokenClaims.userId !== undefined || tokenClaims.roles.length > 0)) {
    const nameParts = (tokenClaims.name ?? "").split(/\s+/).filter(Boolean);
    userObj = {
      userId: tokenClaims.userId ?? 0,
      firstName: nameParts[0] ?? "User",
      lastName: nameParts.slice(1).join(" "),
      email: tokenClaims.email ?? "",
      contactNumber: "",
      roles: tokenClaims.roles,
      permissions: tokenClaims.permissions,
    };
  }

  if (!userObj) return null;

  const userIdNum = Number(userObj.userId ?? userObj.user_id ?? userObj.id ?? tokenClaims?.userId ?? 0);
  const userId = Number.isFinite(userIdNum) ? userIdNum : 0;

  let firstName = String(userObj.firstName ?? userObj.first_name ?? "").trim();
  const middleNameRaw = userObj.middleName ?? userObj.middle_name;
  const middleName =
    typeof middleNameRaw === "string" ? middleNameRaw : middleNameRaw === null ? null : undefined;
  let lastName = String(userObj.lastName ?? userObj.last_name ?? "").trim();

  if (!firstName && !lastName && typeof userObj.name === "string" && userObj.name.trim()) {
    const parts = userObj.name.trim().split(/\s+/);
    firstName = parts[0] ?? "";
    lastName = parts.slice(1).join(" ");
  }

  const email = String(userObj.email ?? tokenClaims?.email ?? "");
  const contactNumberRaw = userObj.contactNumber ?? userObj.contact_number ?? "";
  const contactNumber = contactNumberRaw !== null && contactNumberRaw !== undefined ? String(contactNumberRaw) : "";
  const username =
    typeof userObj.username === "string" && userObj.username.trim() !== ""
      ? userObj.username.trim()
      : undefined;

  const accountStatusRaw = String(userObj.accountStatus ?? userObj.account_status ?? "").toUpperCase();
  const isApproved =
    typeof userObj.isApproved === "boolean"
      ? userObj.isApproved
      : typeof userObj.is_approved === "boolean"
      ? userObj.is_approved
      : accountStatusRaw
      ? accountStatusRaw === "APPROVED" || accountStatusRaw === "ACTIVE"
      : true;

  const isVerified =
    typeof userObj.isVerified === "boolean"
      ? userObj.isVerified
      : typeof userObj.is_verified === "boolean"
      ? userObj.is_verified
      : undefined;

  const emailVerified =
    typeof userObj.emailVerified === "boolean"
      ? userObj.emailVerified
      : typeof userObj.email_verified === "boolean"
      ? userObj.email_verified
      : undefined;

  const isAdditionalInfoSkipped =
    typeof userObj.isAdditionalInfoSkipped === "boolean"
      ? userObj.isAdditionalInfoSkipped
      : typeof userObj.is_additional_info_skipped === "boolean"
      ? userObj.is_additional_info_skipped
      : undefined;

  const isFirstLogin =
    typeof userObj.isFirstLogin === "boolean"
      ? userObj.isFirstLogin
      : typeof userObj.is_first_login === "boolean"
      ? userObj.is_first_login
      : undefined;

  const termsRaw =
    userObj.isTermsAgreed ??
    userObj.tcAgreed ??
    userObj.tcAggreed ??
    userObj.tc_agreed ??
    userObj.is_terms_agreed;
  const isTermsAgreed = typeof termsRaw === "boolean" ? termsRaw : undefined;

  const cancelledNum = Number(userObj.cancelledOrders ?? userObj.cancelled_orders);
  const cancelledOrders = Number.isFinite(cancelledNum) ? cancelledNum : undefined;

  const blockedRaw = userObj.blockedUntil ?? userObj.blocked_until;
  const blockedUntil =
    typeof blockedRaw === "string" ? blockedRaw : blockedRaw === null ? null : undefined;

  const pointsRaw = userObj.points ?? userObj.point;
  const points =
    typeof pointsRaw === "number" && Number.isFinite(pointsRaw) ? pointsRaw : undefined;

  const profileImageRaw = userObj.profileImage ?? userObj.profile_image;
  const profileImage =
    typeof profileImageRaw === "string"
      ? profileImageRaw
      : profileImageRaw === null
      ? null
      : undefined;

  const roles: UserRole[] = [];
  const seenRoleCodes = new Set<string>();
  const permissions = new Set<string>();

  const rawRoles = Array.isArray(userObj.roles)
    ? userObj.roles
    : Array.isArray(outerObj.roles)
    ? outerObj.roles
    : userObj.role
    ? [userObj.role]
    : [];

  for (let i = 0; i < rawRoles.length; i += 1) {
    const normalized = normalizeRoleEntry(rawRoles[i], i);
    if (!normalized) continue;
    if (!seenRoleCodes.has(normalized.role.roleCode)) {
      seenRoleCodes.add(normalized.role.roleCode);
      roles.push(normalized.role);
    }
    for (const p of normalized.permissions) permissions.add(p);
  }

  for (const permList of [userObj.permissions, outerObj.permissions]) {
    if (!Array.isArray(permList)) continue;
    for (const p of permList) {
      if (typeof p === "string" && p.trim()) permissions.add(p.trim());
    }
  }

  if (roles.length === 0 && tokenClaims?.roles.length) {
    roles.push(...tokenClaims.roles);
  }
  if (permissions.size === 0 && tokenClaims?.permissions.length) {
    for (const p of tokenClaims.permissions) permissions.add(p);
  }

  const userEntity: UserEntity = {
    userId,
    firstName: firstName || "User",
    ...(middleName !== undefined ? { middleName } : {}),
    lastName,
    email,
    contactNumber,
    ...(username ? { username } : {}),
    isApproved,
    ...(isVerified !== undefined ? { isVerified } : {}),
    ...(emailVerified !== undefined ? { emailVerified } : {}),
    ...(isAdditionalInfoSkipped !== undefined ? { isAdditionalInfoSkipped } : {}),
    ...(isFirstLogin !== undefined ? { isFirstLogin } : {}),
    ...(isTermsAgreed !== undefined ? { isTermsAgreed } : {}),
    ...(cancelledOrders !== undefined ? { cancelledOrders } : {}),
    ...(blockedUntil !== undefined ? { blockedUntil } : {}),
    address: normalizeAddressString(userObj.address),
    ...(profileImage !== undefined ? { profileImage } : {}),
    roles,
    permissions: [...permissions],
    company: (userObj.company as UserEntity["company"]) ?? null,
    staff: (userObj.staff as UserEntity["staff"]) ?? null,
    ...(Array.isArray(userObj.digitalContract)
      ? { digitalContract: userObj.digitalContract as UserEntity["digitalContract"] }
      : {}),
    ...(points !== undefined ? { points } : {}),
  };

  const tripAccess =
    typeof outerObj.tripAccess === "boolean"
      ? outerObj.tripAccess
      : typeof outerObj.trip_access === "boolean"
      ? outerObj.trip_access
      : undefined;
  const userAddress =
    (outerObj.userAddress ?? outerObj.user_address ?? null) as UserAddress | null;
  const voIdRaw = outerObj.vehicleOwnerId ?? outerObj.vehicle_owner_id;
  const vehicleOwnerId =
    typeof voIdRaw === "number" && Number.isFinite(voIdRaw) ? voIdRaw : null;
  const shipperIdRaw = outerObj.shipperId ?? outerObj.shipper_id;
  const shipperId =
    typeof shipperIdRaw === "number" && Number.isFinite(shipperIdRaw) ? shipperIdRaw : null;

  return {
    user: userEntity,
    ...(tripAccess !== undefined ? { tripAccess } : {}),
    userAddress,
    vehicleOwnerId,
    shipperId,
  };
}

export function extractInlineProfile(
  raw: unknown,
  fallbackTokens?: SessionTokens
): UserProfile | null {
  return normalizeUserProfile(raw, fallbackTokens);
}

export async function normalizeAuthSessionPayload(
  raw: unknown,
  adapter: BackendRestAdapter
): Promise<AuthSessionPayload | null> {
  const tokens = normalizeSessionTokens(raw);
  if (!tokens) return null;

  // Prefer inline profile from login/verify response when it has a real user object (not just token claims)
  const container = unwrapNestedData(raw);
  let profile: UserProfile | null = null;
  if (
    container &&
    ((container.profile && typeof container.profile === "object") ||
      (container.user && typeof container.user === "object"))
  ) {
    profile = normalizeUserProfile(container, tokens);
  }

  if (!profile) {
    const profileRes = await adapter.request<undefined, unknown>("GET", "auth/profile", {
      ctx: { accessToken: tokens.accessToken },
    });
    if (profileRes.success && profileRes.data) {
      profile = normalizeUserProfile(profileRes.data, tokens);
    }
  }

  if (!profile) {
    profile = normalizeUserProfile(null, tokens);
  }

  if (!profile) return null;
  return { tokens, profile };
}
