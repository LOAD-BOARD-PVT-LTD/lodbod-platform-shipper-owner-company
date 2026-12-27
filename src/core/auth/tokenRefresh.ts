import { decodeJwt } from "jose";
import type { SessionTokens } from "@/core/contracts/auth";
import { sessionStore } from "./session";

const MAX_INFLIGHT_REFRESHES = 10_000;
const CLOCK_SKEW_MS = 30_000;

const globalForRefresh = globalThis as unknown as {
  __lodbodRefreshMap?: Map<string, Promise<SessionTokens | null>>;
};

const refreshPromiseMap =
  globalForRefresh.__lodbodRefreshMap ??
  (globalForRefresh.__lodbodRefreshMap = new Map<string, Promise<SessionTokens | null>>());

/**
 * Fixes legacy seconds-vs-milliseconds bug:
 * JWT `exp` is in Unix seconds, so convert `exp * 1000` before comparing against `Date.now()`.
 */
export function isTokenExpired(token: string | undefined | null, skewMs = CLOCK_SKEW_MS): boolean {
  if (!token) return true;

  if (token.startsWith("mock.")) {
    const parts = token.split(".");
    const expMs = Number(parts[2]);
    if (!Number.isFinite(expMs)) return true;
    return expMs - skewMs < Date.now();
  }

  try {
    const payload = decodeJwt(token);
    if (typeof payload.exp !== "number") {
      return true;
    }
    return payload.exp * 1000 - skewMs < Date.now();
  } catch {
    return true;
  }
}

export async function refreshSessionTokensSingleFlight(
  sid: string,
  performRefresh: (refreshToken: string) => Promise<SessionTokens | null>
): Promise<SessionTokens | null> {
  const existingPromise = refreshPromiseMap.get(sid);
  if (existingPromise) {
    return existingPromise;
  }

  const session = sessionStore.get(sid);
  if (!session) return null;

  if (!isTokenExpired(session.tokens.accessToken)) {
    return session.tokens;
  }

  if (refreshPromiseMap.size >= MAX_INFLIGHT_REFRESHES) {
    const oldestKey = refreshPromiseMap.keys().next().value;
    if (oldestKey) {
      refreshPromiseMap.delete(oldestKey);
    }
  }

  const pending = (async () => {
    const nextTokens = await performRefresh(session.tokens.refreshToken);
    if (nextTokens) {
      sessionStore.updateTokens(sid, nextTokens);
    }
    return nextTokens;
  })().finally(() => {
    refreshPromiseMap.delete(sid);
  });

  refreshPromiseMap.set(sid, pending);
  return pending;
}

export function getInFlightRefreshCount(): number {
  return refreshPromiseMap.size;
}
