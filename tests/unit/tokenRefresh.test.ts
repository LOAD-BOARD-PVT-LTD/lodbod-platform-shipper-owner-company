import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  getInFlightRefreshCount,
  isTokenExpired,
  refreshSessionTokensSingleFlight,
} from "@/core/auth/tokenRefresh";
import { createSessionRecord, sessionStore } from "@/core/auth/session";
import type { SessionTokens, UserProfile } from "@/core/contracts/auth";

function makeUnsignedJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.sig`;
}

function makeDummyProfile(userId = 1): UserProfile {
  return {
    user: {
      userId,
      firstName: "Test",
      lastName: "User",
      email: `user${userId}@lodbod.test`,
      contactNumber: "9801000001",
      isApproved: true,
      roles: [{ roleId: 1, roleName: "Shipper", roleCode: "SHIPPER", systemDefault: 1 }],
      permissions: ["order:list"],
    },
  };
}

describe("tokenRefresh", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("isTokenExpired (Unix seconds vs ms regression)", () => {
    it("returns true for null, undefined, empty, or malformed tokens", () => {
      expect(isTokenExpired(null)).toBe(true);
      expect(isTokenExpired(undefined)).toBe(true);
      expect(isTokenExpired("")).toBe(true);
      expect(isTokenExpired("not-a-jwt")).toBe(true);
    });

    it("returns true when JWT has no numeric exp claim", () => {
      const token = makeUnsignedJwt({ sub: "1" });
      expect(isTokenExpired(token)).toBe(true);
    });

    it("treats JWT exp as Unix SECONDS (not milliseconds)", () => {
      const nowSec = Math.floor(Date.now() / 1000);
      // 1 hour in the future in Unix seconds (~1.7e9).
      // If mistakenly compared directly against Date.now() (~1.7e12), it would wrongly look expired!
      const futureToken = makeUnsignedJwt({ sub: "1", exp: nowSec + 3600 });
      expect(isTokenExpired(futureToken)).toBe(false);

      // 10 seconds in the past in Unix seconds
      const pastToken = makeUnsignedJwt({ sub: "1", exp: nowSec - 10 });
      expect(isTokenExpired(pastToken)).toBe(true);
    });

    it("respects the clock skew buffer", () => {
      const nowSec = Math.floor(Date.now() / 1000);
      // 15s left, default skew is 30s -> considered expired
      const nearExpiryToken = makeUnsignedJwt({ sub: "1", exp: nowSec + 15 });
      expect(isTokenExpired(nearExpiryToken)).toBe(true);
      // With 5s skew -> not expired
      expect(isTokenExpired(nearExpiryToken, 5_000)).toBe(false);
    });

    it("handles mock.<userId>.<expiresAtMs> tokens properly", () => {
      expect(isTokenExpired(`mock.1.${Date.now() + 120_000}`)).toBe(false);
      expect(isTokenExpired(`mock.1.${Date.now() - 1_000}`)).toBe(true);
      expect(isTokenExpired("mock.1.invalid")).toBe(true);
    });
  });

  describe("refreshSessionTokensSingleFlight", () => {
    it("returns null when session does not exist", async () => {
      const performRefresh = vi.fn();
      const res = await refreshSessionTokensSingleFlight("non-existent-sid", performRefresh);
      expect(res).toBeNull();
      expect(performRefresh).not.toHaveBeenCalled();
    });

    it("returns existing tokens without refreshing if access token is still valid", async () => {
      const validTokens: SessionTokens = {
        accessToken: `mock.10.${Date.now() + 300_000}`,
        refreshToken: "refresh-valid",
      };
      const { sid } = createSessionRecord(validTokens, makeDummyProfile(10));
      const performRefresh = vi.fn();

      const res = await refreshSessionTokensSingleFlight(sid, performRefresh);
      expect(res).toEqual(validTokens);
      expect(performRefresh).not.toHaveBeenCalled();
      sessionStore.delete(sid);
    });

    it("deduplicates 20 concurrent refresh calls into a single upstream refresh", async () => {
      const expiredTokens: SessionTokens = {
        accessToken: `mock.20.${Date.now() - 60_000}`,
        refreshToken: "refresh-20",
      };
      const { sid } = createSessionRecord(expiredTokens, makeDummyProfile(20));

      const refreshedTokens: SessionTokens = {
        accessToken: `mock.20.${Date.now() + 3_600_000}`,
        refreshToken: "refresh-20-next",
      };

      let resolveRefresh!: (val: SessionTokens | null) => void;
      const performRefresh = vi.fn(
        () =>
          new Promise<SessionTokens | null>((resolve) => {
            resolveRefresh = resolve;
          })
      );

      const calls = Array.from({ length: 20 }, () =>
        refreshSessionTokensSingleFlight(sid, performRefresh)
      );

      expect(performRefresh).toHaveBeenCalledTimes(1);
      expect(performRefresh).toHaveBeenCalledWith("refresh-20");
      expect(getInFlightRefreshCount()).toBe(1);

      resolveRefresh(refreshedTokens);
      const results = await Promise.all(calls);

      expect(results).toHaveLength(20);
      for (const item of results) {
        expect(item).toEqual(refreshedTokens);
      }
      expect(sessionStore.get(sid)?.tokens).toEqual(refreshedTokens);
      expect(getInFlightRefreshCount()).toBe(0);

      sessionStore.delete(sid);
    });

    it("bounds refreshPromiseMap to MAX_INFLIGHT_REFRESHES (10,000) via oldest-key eviction", async () => {
      const total = 10_005;
      const resolvers: Array<(v: SessionTokens | null) => void> = [];
      const createdSids: string[] = [];
      const pendingPromises: Array<Promise<SessionTokens | null>> = [];

      for (let i = 0; i < total; i++) {
        const expired: SessionTokens = {
          accessToken: `mock.${1000 + i}.${Date.now() - 10_000}`,
          refreshToken: `ref-${i}`,
        };
        const { sid } = createSessionRecord(expired, makeDummyProfile(1000 + i));
        createdSids.push(sid);

        const p = refreshSessionTokensSingleFlight(
          sid,
          () =>
            new Promise<SessionTokens | null>((resolve) => {
              resolvers.push(resolve);
            })
        );
        pendingPromises.push(p);
      }

      expect(getInFlightRefreshCount()).toBeLessThanOrEqual(10_000);
      expect(getInFlightRefreshCount()).toBe(10_000);

      for (const resolve of resolvers) {
        resolve(null);
      }
      await Promise.all(pendingPromises);

      expect(getInFlightRefreshCount()).toBe(0);
      for (const sid of createdSids) {
        sessionStore.delete(sid);
      }
    });
  });
});
