import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockCookieMap = new Map<
  string,
  { value: string; options?: Record<string, unknown> }
>();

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
      const entry = mockCookieMap.get(name);
      return entry ? { name, value: entry.value } : undefined;
    },
    set: (name: string, value: string, options?: Record<string, unknown>) => {
      mockCookieMap.set(name, { value, options });
    },
    delete: (name: string) => {
      mockCookieMap.delete(name);
    },
  }),
}));

import { proxy } from "@/proxy";
import {
  clearSessionCookie,
  createSessionRecord,
  decryptCompactSessionToken,
  getCurrentSession,
  getSessionSecret,
  SESSION_COOKIE_NAME,
  SESSION_TOKEN_COOKIE_NAME,
  sessionStore,
  setSessionCookie,
  verifySignedSidCookie,
} from "@/core/auth/session";
import {
  getInFlightRefreshCount,
  isTokenExpired,
  refreshSessionTokensSingleFlight,
} from "@/core/auth/tokenRefresh";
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
import {
  extractInlineProfile,
  normalizeAuthSessionPayload,
  normalizeFederateResponse,
  normalizeSessionTokens,
  normalizeUserProfile,
} from "@/core/auth/normalizeAuth";
import { loadBootstrapData } from "@/core/auth/loadBootstrap";
import {
  formatBlockedUntil,
  validateAlternativeContactValue,
  validateCitizenshipNumberValue,
  validateEmailValue,
  validateFirstNameValue,
  validateLastNameValue,
  validateMiddleNameValue,
  validateMobileValue,
  validatePanNumberValue,
  validatePasswordStrength,
  validateUsernameValue,
} from "@/features/auth/utils/validation";
import { POST as federatePost } from "@/app/api/bff/auth/federate/route";
import { POST as loginPost } from "@/app/api/bff/auth/login/route";
import { GET as logoutGet, POST as logoutPost } from "@/app/api/bff/auth/logout/route";
import { POST as refreshPost } from "@/app/api/bff/auth/refresh/route";
import { GET as sessionGet } from "@/app/api/bff/auth/session/route";
import { POST as verifyOtpPost } from "@/app/api/bff/auth/verify-otp/route";
import { GET as bootstrapGet } from "@/app/api/bff/bootstrap/route";
import type { BackendRestAdapter } from "@/core/contracts/api";
import type { RoleCode, SessionTokens, UserProfile } from "@/core/contracts/auth";

function makeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode(payload)}.synthetic-sig`;
}

function makeProfile(
  overrides?: Partial<UserProfile["user"]> & {
    roles?: UserProfile["user"]["roles"];
    permissions?: string[];
  },
  outer?: Partial<Omit<UserProfile, "user">>
): UserProfile {
  return {
    user: {
      userId: 101,
      firstName: "Aarav",
      lastName: "Shrestha",
      email: "aarav@lodbod.test",
      contactNumber: "9801000101",
      isApproved: true,
      roles: [{ roleId: 2, roleName: "Shipper", roleCode: "SHIPPER", systemDefault: 1 }],
      permissions: ["order:list"],
      ...overrides,
    },
    ...outer,
  };
}

const ENV_SNAPSHOT = { ...process.env };
const createdSids: string[] = [];

function trackSession(tokens: SessionTokens, profile: UserProfile) {
  const created = createSessionRecord(tokens, profile);
  createdSids.push(created.sid);
  return created;
}

describe("Domain 1 — Core Auth, Session, Token Refresh, RBAC, Validation & Proxy", () => {
  let mockStateSnapshot: unknown;

  beforeEach(() => {
    mockCookieMap.clear();
    createdSids.length = 0;
    const g = globalThis as Record<string, unknown>;
    mockStateSnapshot = g.__lodbodMockState
      ? structuredClone(g.__lodbodMockState)
      : undefined;
    process.env = { ...ENV_SNAPSHOT };
    process.env.SESSION_COOKIE_SECRET = "test-only-synthetic-session-secret-32chars";
    process.env.BACKEND_DRIVER = "mock";
  });

  afterEach(() => {
    for (const sid of createdSids) {
      sessionStore.delete(sid);
    }
    createdSids.length = 0;
    const g = globalThis as Record<string, unknown>;
    if (mockStateSnapshot === undefined) {
      delete g.__lodbodMockState;
    } else {
      g.__lodbodMockState = mockStateSnapshot;
    }
    delete g.__lodbodSessionSecretFallback;
    process.env = { ...ENV_SNAPSHOT };
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("session.ts — secret policy, cookie security, HMAC verification & LRU store", () => {
    it("throws in production if SESSION_COOKIE_SECRET is missing, whitespace, or < 32 chars", () => {
      vi.stubEnv("NODE_ENV", "production");

      delete process.env.SESSION_COOKIE_SECRET;
      expect(() => getSessionSecret()).toThrow(/at least 32 characters/i);

      process.env.SESSION_COOKIE_SECRET = "   ";
      expect(() => getSessionSecret()).toThrow(/at least 32 characters/i);

      process.env.SESSION_COOKIE_SECRET = "short-31-character-secret-12345";
      expect(() => getSessionSecret()).toThrow(/at least 32 characters/i);

      process.env.SESSION_COOKIE_SECRET = "valid-production-secret-exactly32";
      expect(getSessionSecret()).toBe("valid-production-secret-exactly32");
    });

    it("falls back to a stable ephemeral secret in non-production when SESSION_COOKIE_SECRET is missing or short", () => {
      vi.stubEnv("NODE_ENV", "test");
      delete process.env.SESSION_COOKIE_SECRET;
      const first = getSessionSecret();
      const second = getSessionSecret();
      expect(first.length).toBeGreaterThanOrEqual(32);
      expect(second).toBe(first);

      process.env.SESSION_COOKIE_SECRET = "too-short";
      expect(getSessionSecret()).toBe(first);
    });

    it("sets HttpOnly SameSite=lax cookie with 86400s maxAge for rememberMe:false and 604800s default/true", async () => {
      delete process.env.SESSION_COOKIE_SECURE;
      await setSessionCookie("sid1.sig1", { rememberMe: false });
      const shortCookie = mockCookieMap.get(SESSION_COOKIE_NAME);
      expect(shortCookie?.value).toBe("sid1.sig1");
      expect(shortCookie?.options).toEqual({
        httpOnly: true,
        sameSite: "lax",
        secure: false,
        path: "/",
        maxAge: 86_400,
      });

      process.env.SESSION_COOKIE_SECURE = "true";
      await setSessionCookie("sid2.sig2", { rememberMe: true });
      expect(mockCookieMap.get(SESSION_COOKIE_NAME)?.options).toEqual({
        httpOnly: true,
        sameSite: "lax",
        secure: true,
        path: "/",
        maxAge: 604_800,
      });

      await setSessionCookie("sid3.sig3");
      expect(mockCookieMap.get(SESSION_COOKIE_NAME)?.options?.maxAge).toBe(604_800);
    });

    it("clearSessionCookie deletes both the store record and cookie", async () => {
      const { sid, cookieValue } = trackSession(
        { accessToken: "acc", refreshToken: "ref" },
        makeProfile()
      );
      await setSessionCookie(cookieValue);
      expect(sessionStore.get(sid)).not.toBeNull();

      await clearSessionCookie();
      expect(sessionStore.get(sid)).toBeNull();
      expect(mockCookieMap.get(SESSION_COOKIE_NAME)).toBeUndefined();
    });

    it("verifySignedSidCookie rejects malformed, empty, wrong-length, tampered, or cross-secret cookies", () => {
      const { sid, cookieValue } = trackSession(
        { accessToken: "acc", refreshToken: "ref" },
        makeProfile()
      );
      expect(verifySignedSidCookie(cookieValue)).toBe(sid);

      const [rawSid, rawSig] = cookieValue.split(".");
      expect(verifySignedSidCookie(null)).toBeNull();
      expect(verifySignedSidCookie(undefined)).toBeNull();
      expect(verifySignedSidCookie("")).toBeNull();
      expect(verifySignedSidCookie("nodot")).toBeNull();
      expect(verifySignedSidCookie(".onlysig")).toBeNull();
      expect(verifySignedSidCookie(`${rawSid}.`)).toBeNull();
      expect(verifySignedSidCookie(`${rawSid}.${rawSig.slice(0, -1)}`)).toBeNull();
      expect(verifySignedSidCookie(`${rawSid}x.${rawSig}`)).toBeNull();

      const flippedFirstChar =
        (rawSig[0] === "A" ? "B" : "A") + rawSig.slice(1);
      expect(verifySignedSidCookie(`${rawSid}.${flippedFirstChar}`)).toBeNull();

      // Rotating secret invalidates previously issued cookie
      process.env.SESSION_COOKIE_SECRET = "another-synthetic-secret-at-least-32-chars";
      expect(verifySignedSidCookie(cookieValue)).toBeNull();
    });

    it("persists encrypted companion cookie across Worker isolates and deletes both on clearSessionCookie", async () => {
      vi.stubEnv("NODE_ENV", "test");
      process.env.SESSION_COOKIE_SECRET = "0123456789abcdef0123456789abcdef-secret";
      const { sid, cookieValue } = trackSession(
        { accessToken: "acc-cross-iso", refreshToken: "ref-cross-iso", expiresInSeconds: 3600 },
        makeProfile({ userId: 777 })
      );
      await setSessionCookie(cookieValue, { rememberMe: true });

      const tokEntry = mockCookieMap.get(SESSION_TOKEN_COOKIE_NAME);
      expect(tokEntry?.value).toBeTruthy();
      expect(decryptCompactSessionToken(tokEntry?.value)?.s).toBe(sid);

      // Simulate cold isolate: evict from in-memory Map
      sessionStore.delete(sid);
      expect(sessionStore.get(sid)).toBeNull();

      const rehydrated = await getCurrentSession();
      expect(rehydrated).not.toBeNull();
      expect(rehydrated?.sid).toBe(sid);
      expect(rehydrated?.tokens.accessToken).toBe("acc-cross-iso");
      expect(rehydrated?.tokens.refreshToken).toBe("ref-cross-iso");
      expect(rehydrated?.needsProfileHydration).toBe(true);
      expect(sessionStore.get(sid)).not.toBeNull();

      await clearSessionCookie();
      expect(mockCookieMap.get(SESSION_COOKIE_NAME)).toBeUndefined();
      expect(mockCookieMap.get(SESSION_TOKEN_COOKIE_NAME)).toBeUndefined();
    });

    it("rejects tampered or cross-secret companion token cookies when in-memory store misses", async () => {
      vi.stubEnv("NODE_ENV", "test");
      process.env.SESSION_COOKIE_SECRET = "0123456789abcdef0123456789abcdef-secret";
      const { sid, cookieValue } = trackSession(
        { accessToken: "acc-tamper", refreshToken: "ref-tamper", expiresInSeconds: 3600 },
        makeProfile({ userId: 778 })
      );
      await setSessionCookie(cookieValue);
      const tokVal = mockCookieMap.get(SESSION_TOKEN_COOKIE_NAME)!.value;

      sessionStore.delete(sid);
      const flipped = (tokVal[0] === "A" ? "B" : "A") + tokVal.slice(1);
      mockCookieMap.set(SESSION_TOKEN_COOKIE_NAME, { value: flipped });
      expect(await getCurrentSession()).toBeNull();

      // Valid companion cookie encrypted with different secret fails decryption
      mockCookieMap.set(SESSION_TOKEN_COOKIE_NAME, { value: tokVal });
      process.env.SESSION_COOKIE_SECRET = "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-rotated";
      expect(await getCurrentSession()).toBeNull();
    });

    it("BoundedSessionStore expires TTL entries, updates tokens/profile, and evicts LRU at 10,000", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-06-01T00:00:00Z"));

      const { sid } = trackSession(
        { accessToken: "a1", refreshToken: "r1" },
        makeProfile({ userId: 500 })
      );
      expect(sessionStore.get(sid)?.userId).toBe(500);

      // Update tokens & profile
      const updatedTok = sessionStore.updateTokens(sid, { accessToken: "a2" });
      expect(updatedTok?.tokens).toEqual({ accessToken: "a2", refreshToken: "r1" });
      expect(sessionStore.updateTokens("missing-sid", { accessToken: "x" })).toBeNull();

      const nextProfile = makeProfile({
        userId: 501,
        roles: [{ roleId: 1, roleName: "Admin", roleCode: "PLATFORM_ADMIN" }],
      });
      const updatedProf = sessionStore.updateProfile(sid, nextProfile);
      expect(updatedProf?.userId).toBe(501);
      expect(updatedProf?.roleCode).toBe("PLATFORM_ADMIN");
      expect(sessionStore.updateProfile("missing-sid", nextProfile)).toBeNull();

      // Advance past 7-day TTL
      vi.advanceTimersByTime(1000 * 60 * 60 * 24 * 7 + 1);
      expect(sessionStore.get(sid)).toBeNull();

      // LRU eviction: hot entry touched after cold entry survives 10,000 cap
      const cold = trackSession({ accessToken: "cold", refreshToken: "r" }, makeProfile({ userId: 1 }));
      const hot = trackSession({ accessToken: "hot", refreshToken: "r" }, makeProfile({ userId: 2 }));
      expect(sessionStore.get(hot.sid)?.userId).toBe(2);

      for (let i = 0; i < 9_999; i += 1) {
        trackSession(
          { accessToken: `t-${i}`, refreshToken: "r" },
          makeProfile({ userId: 1000 + i })
        );
      }
      expect(sessionStore.size()).toBe(10_000);
      expect(sessionStore.get(cold.sid)).toBeNull();
      expect(sessionStore.get(hot.sid)?.userId).toBe(2);
    });
  });

  describe("tokenRefresh.ts — expiry skew, single-flight dedup, throw cleanup & cap", () => {
    it("correctly evaluates JWT exp (seconds * 1000), skew window, and mock tokens", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
      const nowSec = Math.floor(Date.now() / 1000);

      expect(isTokenExpired(makeJwt({ exp: nowSec + 31 }))).toBe(false);
      expect(isTokenExpired(makeJwt({ exp: nowSec + 29 }))).toBe(true);
      expect(isTokenExpired(makeJwt({ exp: nowSec + 29 }), 10_000)).toBe(false);
      expect(isTokenExpired(makeJwt({ exp: "not-a-number" }))).toBe(true);
      expect(isTokenExpired("invalid.jwt")).toBe(true);

      expect(isTokenExpired(`mock.7.${Date.now() + 31_000}`)).toBe(false);
      expect(isTokenExpired(`mock.7.${Date.now() + 29_000}`)).toBe(true);
      expect(isTokenExpired("mock.7.NaN")).toBe(true);
    });

    it("deduplicates concurrent refreshes per sid, isolates distinct sids, and cleans up on sync throw and async reject", async () => {
      const s1 = trackSession(
        { accessToken: `mock.1.${Date.now() - 1000}`, refreshToken: "ref-1" },
        makeProfile({ userId: 1 })
      );
      const s2 = trackSession(
        { accessToken: `mock.2.${Date.now() - 1000}`, refreshToken: "ref-2" },
        makeProfile({ userId: 2 })
      );

      let resolve1!: (v: SessionTokens | null) => void;
      let resolve2!: (v: SessionTokens | null) => void;
      const fn1 = vi.fn(
        () => new Promise<SessionTokens | null>((r) => { resolve1 = r; })
      );
      const fn2 = vi.fn(
        () => new Promise<SessionTokens | null>((r) => { resolve2 = r; })
      );

      const batch1 = [
        refreshSessionTokensSingleFlight(s1.sid, fn1),
        refreshSessionTokensSingleFlight(s1.sid, fn1),
      ];
      const batch2 = [
        refreshSessionTokensSingleFlight(s2.sid, fn2),
        refreshSessionTokensSingleFlight(s2.sid, fn2),
      ];

      expect(fn1).toHaveBeenCalledTimes(1);
      expect(fn2).toHaveBeenCalledTimes(1);
      expect(getInFlightRefreshCount()).toBe(2);

      resolve1({ accessToken: `mock.1.${Date.now() + 60_000}`, refreshToken: "ref-1b" });
      resolve2(null);
      const [r1, r2] = await Promise.all([Promise.all(batch1), Promise.all(batch2)]);
      expect(r1[0]?.refreshToken).toBe("ref-1b");
      expect(r1[1]?.refreshToken).toBe("ref-1b");
      expect(r2).toEqual([null, null]);
      expect(getInFlightRefreshCount()).toBe(0);

      // Sync throw cleanup
      await expect(
        refreshSessionTokensSingleFlight(s2.sid, () => {
          throw new Error("sync failure");
        })
      ).rejects.toThrow("sync failure");
      expect(getInFlightRefreshCount()).toBe(0);

      // Async rejection cleanup
      await expect(
        refreshSessionTokensSingleFlight(s2.sid, async () => {
          throw new Error("async failure");
        })
      ).rejects.toThrow("async failure");
      expect(getInFlightRefreshCount()).toBe(0);
    });

    it("caps inflight refresh map at MAX_INFLIGHT_REFRESHES (10,000)", async () => {
      const resolvers: Array<(v: SessionTokens | null) => void> = [];
      const promises: Array<Promise<SessionTokens | null>> = [];
      for (let i = 0; i < 10_003; i += 1) {
        const { sid } = trackSession(
          { accessToken: `mock.${i}.${Date.now() - 1000}`, refreshToken: `r-${i}` },
          makeProfile({ userId: i + 1 })
        );
        promises.push(
          refreshSessionTokensSingleFlight(
            sid,
            () => new Promise<SessionTokens | null>((res) => { resolvers.push(res); })
          )
        );
      }
      expect(getInFlightRefreshCount()).toBe(10_000);
      for (const r of resolvers) r(null);
      await Promise.all(promises);
      expect(getInFlightRefreshCount()).toBe(0);
    });
  });

  describe("rbac.ts — fail-closed checks, all RUST_PERMISSION_ALIASES, multi-role & predicates", () => {
    it("fails closed on null/undefined/empty permissions across all role types including SUPER_ADMIN", () => {
      for (const roleCode of [
        "SHIPPER",
        "VEHICLE_OWNER",
        "PLATFORM_ADMIN",
        "SUPER_ADMIN",
      ] as RoleCode[]) {
        for (const perms of [
          undefined,
          null as unknown as string[],
          [],
        ]) {
          const prof = makeProfile({
            roles: [{ roleId: 1, roleName: roleCode, roleCode }],
            permissions: perms,
          });
          expect(hasPermission(prof, "order:list")).toBe(false);
          expect(hasPermission(prof, "*")).toBe(false);
          expect(checkPermission(prof, "role:list_all")).toBe(false);
        }
      }
      expect(hasPermission(makeProfile({ permissions: ["*:*"] }), "anything:here")).toBe(true);
      expect(hasPermission(makeProfile({ permissions: ["order:list"] }), [])).toBe(false);
    });

    it("expands every entry in RUST_PERMISSION_ALIASES for non-SUPER_ADMIN roles", () => {
      const aliasCases: Array<[string, string[]]> = [
        ["role:list", ["role:list_all", "role:detail"]],
        [
          "subscription:manage",
          [
            "subscription_table:list_all",
            "subscription_table:update",
            "subscription_plan:list_all",
            "subscription_plan:update",
          ],
        ],
        [
          "promotion:manage",
          [
            "promotion_code:list_all",
            "promotion_code:create",
            "promotion_code:update",
            "promotion_code:detail",
          ],
        ],
        ["refund:approve", ["refund_policy:list_all", "refund_policy:update"]],
        ["account_approval:update", ["account_approval:list_all"]],
        ["account_deletion_request:update", ["account_deletion_request:list_all"]],
        ["vehicle:approve", ["vehicle:list_all", "tqms:list_all", "tqms:list"]],
        ["tqms_hash:update", ["tqms_hash:detail", "tqms:list_all"]],
        [
          "audit_report:list_all",
          [
            "report:list_all",
            "vehicle_owner_report:list",
            "driver_report:list",
            "vehicle_report:list",
          ],
        ],
        ["audit_report:detail", ["report:list_all"]],
        [
          "payment:admin",
          [
            "payment_commission:list_all",
            "payment_commission:detail",
            "payment_commission:update",
            "report:list_all",
          ],
        ],
        [
          "rule:manage",
          [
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
        ],
        [
          "cooling_period:update",
          ["profile:update", "cancellation_policy:list_all", "cancellation_policy:update"],
        ],
        ["sms:admin", ["customize_notification:detail", "customize_notification:update"]],
        [
          "content:list",
          ["tutorial_content:list_all", "promotion_content:list_all", "promotional_content:list_all"],
        ],
        [
          "content:create",
          ["tutorial_content:create", "promotion_content:create", "promotional_content:create"],
        ],
        [
          "content:update",
          ["tutorial_content:update", "promotion_content:update", "promotional_content:update"],
        ],
        [
          "content:delete",
          ["tutorial_content:delete", "promotion_content:delete", "promotional_content:delete"],
        ],
        ["driver:delete", ["driver:list_all", "driver:list", "driver:detail"]],
        ["vehicle_owner:delete", ["vehicle_owner:list_all", "vehicle_owner:detail"]],
      ];

      for (const [rustPerm, expectedLegacyPerms] of aliasCases) {
        const prof = makeProfile({
          roles: [{ roleId: 4, roleName: "Platform Admin", roleCode: "PLATFORM_ADMIN", systemDefault: 1 }],
          permissions: [rustPerm],
        });
        expect(hasPermission(prof, rustPerm)).toBe(true);
        for (const legacyPerm of expectedLegacyPerms) {
          expect(
            hasPermission(prof, legacyPerm),
            `Alias ${rustPerm} should grant ${legacyPerm}`
          ).toBe(true);
        }
        expect(hasPermission(prof, "unrelated:permission")).toBe(false);
      }
    });

    it("evaluates multi-role aggregation and role helper predicates", () => {
      const multiRole = makeProfile({
        roles: [
          { roleId: 2, roleName: "Shipper", roleCode: "SHIPPER", systemDefault: 1 },
          { roleId: 99, roleName: "Custom Ops", roleCode: "CUSTOM_OPS", systemDefault: 0 },
        ],
        permissions: ["order:list"],
      });
      expect(getPrimaryRoleCode(multiRole)).toBe("SHIPPER");
      expect(isShipper(multiRole)).toBe(true);
      expect(isVehicleOwner(multiRole)).toBe(false);
      expect(isPlatformAdmin(multiRole)).toBe(false);
      expect(isStaff(multiRole)).toBe(false);
      expect(isCustomCreatedRole(multiRole)).toBe(true);

      const staffProfile = makeProfile({
        roles: [{ roleId: 5, roleName: "Staff Dispatch", roleCode: "STAFF_DISPATCH", systemDefault: 0 }],
      });
      expect(isStaff(staffProfile)).toBe(true);

      const adminSubRole = makeProfile({
        roles: [{ roleId: 6, roleName: "Ops Admin", roleCode: "PLATFORM_ADMIN_FINANCE", systemDefault: 0 }],
      });
      expect(isPlatformAdmin(adminSubRole)).toBe(true);

      const ownerProfile = makeProfile({
        roles: [{ roleId: 3, roleName: "Owner", roleCode: "VEHICLE_OWNER", systemDefault: 1 }],
      });
      expect(isVehicleOwner(ownerProfile)).toBe(true);
    });
  });

  describe("normalizeAuth.ts — tokens, federate, nested profiles, tcAggreed, string roles & JWT claims", () => {
    it("normalizes session tokens from snake_case, nested tokens, and legacy token field", () => {
      expect(normalizeSessionTokens(null)).toBeNull();
      expect(normalizeSessionTokens({ refresh_token: "only-refresh" })).toBeNull();

      expect(
        normalizeSessionTokens({
          tokens: {
            access_token: "acc-1",
            refresh_token: "ref-1",
            id_token: "id-1",
            expires_in: 1800,
          },
        })
      ).toEqual({
        accessToken: "acc-1",
        refreshToken: "ref-1",
        idToken: "id-1",
        expiresInSeconds: 1800,
      });

      expect(normalizeSessionTokens({ token: "tok-only" })).toEqual({
        accessToken: "tok-only",
        refreshToken: "",
        idToken: undefined,
        expiresInSeconds: 3600,
      });
    });

    it("normalizes federate responses across camelCase, snake_case, nested data, and fallbacks", () => {
      const normalized = normalizeFederateResponse(
        {
          data: {
            contact_number: "9801234567",
            email: "ship@lodbod.test",
            type: "otp",
            is_verified: false,
            email_verified: true,
            cancelled_orders: "3",
            blocked_until: "2026-07-01T00:00:00Z",
            masked_contact: "98******67",
          },
        },
        "fallback@lodbod.test"
      );
      expect(normalized).toEqual({
        username: "9801234567",
        contactNumber: "9801234567",
        email: "ship@lodbod.test",
        loginMethod: "OTP",
        emailVerified: true,
        isVerified: false,
        cancelledOrders: 3,
        blockedUntil: "2026-07-01T00:00:00Z",
        maskedContact: "98******67",
      });

      const emptyDefaults = normalizeFederateResponse({}, " 9801000002 ");
      expect(emptyDefaults.username).toBe("9801000002");
      expect(emptyDefaults.loginMethod).toBe("PASSWORD");
      expect(emptyDefaults.isVerified).toBe(true);
    });

    it("normalizes nested data.profile.user, tcAggreed/tcAgreed, string roles, address objects, and JWT claim fallbacks", () => {
      const nested = extractInlineProfile({
        data: {
          profile: {
            tripAccess: true,
            shipperId: 88,
            vehicleOwnerId: null,
            userAddress: { provinceId: 3, streetAddress: "Kalanki" },
            user: {
              user_id: 404,
              name: "Ramesh Bahadur Thapa",
              email: "ramesh@lodbod.test",
              contact_number: 9801112233,
              account_status: "PENDING",
              tcAggreed: true,
              is_first_login: true,
              is_additional_info_skipped: false,
              cancelled_orders: 2,
              blocked_until: null,
              points: 450,
              address: {
                streetAddress: "Ring Road",
                administrativeDivision: {
                  municipality: "Kathmandu",
                  district: "Kathmandu",
                  state: "Bagmati",
                },
              },
              roles: ["SHIPPER", { role_id: 9, role_name: "Dispatcher", role_code: "STAFF_DISPATCH", system_default: false, permissions: ["trip:list"] }],
              permissions: ["order:create"],
            },
          },
        },
      });

      expect(nested).not.toBeNull();
      expect(nested?.shipperId).toBe(88);
      expect(nested?.tripAccess).toBe(true);
      expect(nested?.user.userId).toBe(404);
      expect(nested?.user.firstName).toBe("Ramesh");
      expect(nested?.user.lastName).toBe("Bahadur Thapa");
      expect(nested?.user.isApproved).toBe(false);
      expect(nested?.user.isTermsAgreed).toBe(true);
      expect(nested?.user.isFirstLogin).toBe(true);
      expect(nested?.user.isAdditionalInfoSkipped).toBe(false);
      expect(nested?.user.cancelledOrders).toBe(2);
      expect(nested?.user.points).toBe(450);
      expect(nested?.user.address).toBe("Ring Road, Kathmandu, Kathmandu, Bagmati");
      expect(nested?.user.roles.map((r) => r.roleCode)).toEqual(["SHIPPER", "STAFF_DISPATCH"]);
      expect(nested?.user.roles[1].systemDefault).toBe(0);
      expect(nested?.user.permissions).toEqual(expect.arrayContaining(["trip:list", "order:create"]));

      // tcAgreed spelling also accepted
      const agreed = normalizeUserProfile({
        userId: 5,
        firstName: "Sita",
        lastName: "Rai",
        tcAgreed: false,
        roles: ["VEHICLE_OWNER"],
      });
      expect(agreed?.user.isTermsAgreed).toBe(false);

      // JWT claim fallback with malformed accessToken + valid idToken
      const idToken = makeJwt({
        sub: "99",
        name: "Bikash Gurung",
        email: "bikash@lodbod.test",
        roles: ["PLATFORM_ADMIN"],
        scopes: ["role:list", "order:list_all"],
      });
      const fromJwt = normalizeUserProfile(null, {
        accessToken: "not-a-valid-jwt",
        refreshToken: "ref",
        idToken,
      });
      expect(fromJwt?.user.userId).toBe(99);
      expect(fromJwt?.user.firstName).toBe("Bikash");
      expect(fromJwt?.user.lastName).toBe("Gurung");
      expect(fromJwt?.user.roles[0].roleCode).toBe("PLATFORM_ADMIN");
      expect(fromJwt?.user.permissions).toEqual(["role:list", "order:list_all"]);

      // Completely malformed JWT and no payload returns null
      expect(
        normalizeUserProfile(null, {
          accessToken: "bad.jwt",
          refreshToken: "ref",
        })
      ).toBeNull();
    });

    it("normalizeAuthSessionPayload falls back to GET auth/profile when inline profile is absent", async () => {
      const adapter: BackendRestAdapter = {
        driver: "rust",
        request: vi.fn(async () => ({
          success: true,
          data: {
            userId: 12,
            firstName: "Maya",
            lastName: "Lama",
            email: "maya@lodbod.test",
            contactNumber: "9801000012",
            roles: ["VEHICLE_OWNER"],
            permissions: ["vehicle:list"],
          },
          error: null,
        })) as BackendRestAdapter["request"],
      };

      const payload = await normalizeAuthSessionPayload(
        { accessToken: "opaque-token", refreshToken: "ref-token" },
        adapter
      );
      expect(payload).not.toBeNull();
      expect(payload?.profile.user.userId).toBe(12);
      expect(payload?.profile.user.roles[0].roleCode).toBe("VEHICLE_OWNER");
    });
  });

  describe("features/auth/utils/validation.ts — all 11 validators", () => {
    it("validates username, mobile, and alternative contact numbers", () => {
      expect(validateUsernameValue("")).toMatch(/enter your email or mobile/i);
      expect(validateUsernameValue("user@lodbod.com")).toBeNull();
      expect(validateUsernameValue("+977 9612345678")).toBeNull();
      expect(validateUsernameValue("9801000001")).toBeNull();
      expect(validateUsernameValue("12345")).toMatch(/valid email address/i);
      expect(validateUsernameValue("user@bad")).toMatch(/valid email address/i);

      expect(validateMobileValue(undefined)).toMatch(/enter your mobile/i);
      expect(validateMobileValue("9712345678")).toBeNull();
      expect(validateMobileValue("+977-9812345678")).toBeNull();
      expect(validateMobileValue("9612345678")).toMatch(/97 or 98/i);

      expect(validateAlternativeContactValue("")).toBeNull();
      expect(validateAlternativeContactValue("014123456")).toBeNull();
      expect(validateAlternativeContactValue("9801234567")).toBeNull();
      expect(validateAlternativeContactValue("01412345")).toMatch(/valid 10-digit mobile/i);
    });

    it("validates email, firstName, middleName, and lastName including boundaries and Nepali script", () => {
      expect(validateEmailValue("", false)).toBeNull();
      expect(validateEmailValue("", true)).toMatch(/input your email/i);
      expect(validateEmailValue("test@example.com")).toBeNull();
      expect(validateEmailValue("not an@email.com")).toMatch(/valid email/i);

      expect(validateFirstNameValue("")).toMatch(/required/i);
      expect(validateFirstNameValue("A")).toMatch(/between 2 and 20/i);
      expect(validateFirstNameValue("A".repeat(21))).toMatch(/between 2 and 20/i);
      expect(validateFirstNameValue("Ram Prasad")).toMatch(/no spaces/i);
      expect(validateFirstNameValue("<script>")).toMatch(/only contain letters/i);
      expect(validateFirstNameValue("राम")).toBeNull();
      expect(validateFirstNameValue("Sita")).toBeNull();

      expect(validateMiddleNameValue("")).toBeNull();
      expect(validateMiddleNameValue("B".repeat(21))).toMatch(/not exceed 20/i);
      expect(validateMiddleNameValue("Bahadur  Jung")).toMatch(/single spaces/i);
      expect(validateMiddleNameValue("Bahadur-Jung")).toBeNull();
      expect(validateMiddleNameValue("Bahadur Jung")).toBeNull();

      expect(validateLastNameValue("")).toMatch(/required/i);
      expect(validateLastNameValue("X")).toMatch(/between 2 and 20/i);
      expect(validateLastNameValue("X".repeat(21))).toMatch(/between 2 and 20/i);
      expect(validateLastNameValue("K.C.")).toMatch(/only contain letters/i);
      expect(validateLastNameValue("Thapa")).toBeNull();
    });

    it("validates PAN, citizenship, password strength, and blockedUntil formatting", () => {
      expect(validatePanNumberValue("")).toBeNull();
      expect(validatePanNumberValue("123456789")).toBeNull();
      expect(validatePanNumberValue("12345678")).toMatch(/9 digits/i);
      expect(validatePanNumberValue("12345678A")).toMatch(/9 digits/i);

      expect(validateCitizenshipNumberValue("")).toBeNull();
      expect(validateCitizenshipNumberValue("27-01-75-01923")).toBeNull();
      expect(validateCitizenshipNumberValue("27/01/75")).toBeNull();
      expect(validateCitizenshipNumberValue("27--01")).toMatch(/valid citizenship/i);
      expect(validateCitizenshipNumberValue("27-01;DROP")).toMatch(/valid citizenship/i);

      expect(validatePasswordStrength("Ab1!xyz")).toMatch(/at least 8/i);
      expect(validatePasswordStrength("lowercase1!")).toMatch(/uppercase/i);
      expect(validatePasswordStrength("UPPERCASE1!")).toMatch(/lowercase/i);
      expect(validatePasswordStrength("NoDigits!!")).toMatch(/number/i);
      expect(validatePasswordStrength("NoSpecial123")).toMatch(/special character/i);
      expect(validatePasswordStrength("ValidPass1!")).toBeNull();

      expect(formatBlockedUntil(null)).toBe("a later time");
      expect(formatBlockedUntil("not-a-date")).toBe("a later time");
      const formatted = formatBlockedUntil("2026-05-15T14:05:09");
      expect(formatted).toContain("15 May 2026");
      expect(formatted).toContain("2:05:09 PM");
    });
  });

  describe("BFF auth route handlers & /api/bff/bootstrap", () => {
    it("federate handles validation error (400), malformed JSON (400), and upstream status mapping", async () => {
      const badJsonReq = new NextRequest("http://localhost:3100/api/bff/auth/federate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not-json",
      });
      expect((await federatePost(badJsonReq)).status).toBe(400);

      const shortReq = new NextRequest("http://localhost:3100/api/bff/auth/federate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "ab" }),
      });
      expect((await federatePost(shortReq)).status).toBe(400);

      process.env.BACKEND_DRIVER = "rust";
      process.env.RUST_API_BASE_URL = "http://rust.lodbod.test";
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          new Response(JSON.stringify({ success: false, message: "Upstream down", error: null }), {
            status: 502,
            headers: { "content-type": "application/json" },
          })
        )
      );
      const upstream502 = await federatePost(
        new NextRequest("http://localhost:3100/api/bff/auth/federate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: "9801000001" }),
        })
      );
      expect(upstream502.status).toBe(502);
    });

    it("login validates input, returns 502 on invalid auth payload, and sets rememberMe cookie maxAge", async () => {
      const badLogin = await loginPost(
        new NextRequest("http://localhost:3100/api/bff/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: "shipper@lodbod.test", password: "12" }),
        })
      );
      expect(badLogin.status).toBe(400);

      // Mock login with rememberMe: true -> 7 days maxAge
      const okLogin = await loginPost(
        new NextRequest("http://localhost:3100/api/bff/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            username: "shipper@lodbod.test",
            password: "Password123!",
            rememberMe: true,
          }),
        })
      );
      expect(okLogin.status).toBe(200);
      expect(mockCookieMap.get(SESSION_COOKIE_NAME)?.options?.maxAge).toBe(604_800);

      // Mock login with rememberMe: false -> 24h maxAge
      const shortLogin = await loginPost(
        new NextRequest("http://localhost:3100/api/bff/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            username: "shipper@lodbod.test",
            password: "Password123!",
            rememberMe: false,
          }),
        })
      );
      expect(shortLogin.status).toBe(200);
      expect(mockCookieMap.get(SESSION_COOKIE_NAME)?.options?.maxAge).toBe(86_400);

      // Rust backend returning 200 without tokens -> 502 INVALID_AUTH_RESPONSE
      process.env.BACKEND_DRIVER = "rust";
      process.env.RUST_API_BASE_URL = "http://rust.lodbod.test";
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          new Response(JSON.stringify({ success: true, data: { nope: true }, error: null }), {
            status: 200,
            headers: { "content-type": "application/json" },
          })
        )
      );
      const invalidAuthRes = await loginPost(
        new NextRequest("http://localhost:3100/api/bff/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: "9801000001", password: "Password123!" }),
        })
      );
      expect(invalidAuthRes.status).toBe(502);
      expect((await invalidAuthRes.json()).error?.code).toBe("INVALID_AUTH_RESPONSE");
    });

    it("session returns 401 when unauthenticated, refresh returns 401 on missing/failed session, and verify-otp validates inputs", async () => {
      const unauthSession = await sessionGet();
      expect(unauthSession.status).toBe(401);

      const unauthRefresh = await refreshPost();
      expect(unauthRefresh.status).toBe(401);

      const { sid, cookieValue } = trackSession(
        { accessToken: `mock.2.${Date.now() - 10_000}`, refreshToken: "ref-fail" },
        makeProfile({ userId: 2 })
      );
      await setSessionCookie(cookieValue);
      process.env.BACKEND_DRIVER = "rust";
      process.env.RUST_API_BASE_URL = "http://rust.lodbod.test";
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          new Response(JSON.stringify({ success: false, message: "Expired", error: null }), {
            status: 401,
            headers: { "content-type": "application/json" },
          })
        )
      );
      const failedRefresh = await refreshPost();
      expect(failedRefresh.status).toBe(401);
      expect((await failedRefresh.json()).error?.code).toBe("REFRESH_FAILED");
      expect(sessionStore.get(sid)).not.toBeNull();

      const badOtp = await verifyOtpPost(
        new NextRequest("http://localhost:3100/api/bff/auth/verify-otp", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: "9801000001", otp: "12" }),
        })
      );
      expect(badOtp.status).toBe(400);
    });

    it("logout GET blocks open-redirect payloads via resolveSafeNext and clears session", async () => {
      const unsafeTargets = [
        "//evil.com",
        "https://evil.com/phish",
        "http://evil.com",
        "\\evil.com",
        "/foo\\bar",
        "evil.com",
        "javascript:alert(1)",
      ];

      for (const next of unsafeTargets) {
        const { sid, cookieValue } = trackSession(
          { accessToken: `mock.2.${Date.now() + 60_000}`, refreshToken: "r" },
          makeProfile({ userId: 2 })
        );
        await setSessionCookie(cookieValue);

        const req = new NextRequest(
          `http://localhost:3100/api/bff/auth/logout?next=${encodeURIComponent(next)}`
        );
        const res = await logoutGet(req);
        expect(res.status).toBe(307);
        expect(res.headers.get("location")).toBe("http://localhost:3100/login");
        expect(sessionStore.get(sid)).toBeNull();
        expect(mockCookieMap.get(SESSION_COOKIE_NAME)).toBeUndefined();
      }

      const safeRes = await logoutGet(
        new NextRequest("http://localhost:3100/api/bff/auth/logout?next=%2Forders%3Ftab%3Dnew")
      );
      expect(safeRes.status).toBe(307);
      expect(safeRes.headers.get("location")).toBe("http://localhost:3100/orders?tab=new");

      const postRes = await logoutPost();
      expect(postRes.status).toBe(200);
      expect((await postRes.json()).data).toEqual({ loggedOut: true });
    });

    it("/api/bff/bootstrap returns 401 when unauthenticated and full runtimeConfig when authenticated", async () => {
      expect((await bootstrapGet()).status).toBe(401);

      const { cookieValue } = trackSession(
        { accessToken: `mock.2.${Date.now() + 60_000}`, refreshToken: "r" },
        makeProfile({ userId: 2 })
      );
      await setSessionCookie(cookieValue);

      process.env.BACKEND_DRIVER = "mock";
      process.env.MAX_UPLOAD_FILES = "0";
      const okRes = await bootstrapGet();
      expect(okRes.status).toBe(200);
      const json = await okRes.json();
      expect(json.success).toBe(true);
      expect(json.data.runtimeConfig.backendDriver).toBe("mock");
      expect(json.data.runtimeConfig.maxUploadFiles).toBe(1);

      const direct = await loadBootstrapData();
      expect(direct?.userProfile.user.userId).toBe(2);
    });
  });

  describe("src/proxy.ts — routing invariants & malformed cookie rejection", () => {
    it("treats malformed or short cookies as unauthenticated", () => {
      for (const badCookie of ["short.sig", "abcdefghijk.", ".abcdefghijk", "nodotatall"]) {
        const headers = new Headers({ cookie: `${SESSION_COOKIE_NAME}=${badCookie}` });
        const req = new NextRequest("http://localhost:3100/orders", { headers });
        const res = proxy(req);
        expect(res.status).toBe(307);
        expect(res.headers.get("location")).toBe("http://localhost:3100/login?next=%2Forders");
      }
    });

    it("passes all 9 public auth/policy pages through without redirect even with a valid-shape cookie", () => {
      const publicPages = [
        "/login",
        "/register",
        "/verifyEmail",
        "/verifyNumber",
        "/verifyUsername",
        "/forgotPassword",
        "/resetPassword",
        "/setPassword",
        "/privacy-policy",
      ];
      const validShape = "sid123456789012.sig123456789012";
      for (const p of publicPages) {
        const res = proxy(
          new NextRequest(`http://localhost:3100${p}`, {
            headers: { cookie: `${SESSION_COOKIE_NAME}=${validShape}` },
          })
        );
        expect(res.headers.get("location")).toBeNull();
        expect(res.headers.get("x-middleware-next")).toBe("1");
      }
    });

    it("rewrites unauthenticated '/' to '/login' and redirects unauthenticated portal paths with query", () => {
      const rootRes = proxy(new NextRequest("http://localhost:3100/"));
      expect(rootRes.headers.get("x-middleware-rewrite")).toBe("http://localhost:3100/login");

      const portalRes = proxy(new NextRequest("http://localhost:3100/vehicle?status=PENDING"));
      expect(portalRes.status).toBe(307);
      expect(portalRes.headers.get("location")).toBe(
        "http://localhost:3100/login?next=%2Fvehicle%3Fstatus%3DPENDING"
      );
    });
  });
});
