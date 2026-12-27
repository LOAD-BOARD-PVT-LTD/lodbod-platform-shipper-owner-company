import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import type { RoleCode, SessionTokens, UserProfile } from "@/core/contracts/auth";

export const SESSION_COOKIE_NAME = "lodbod_session";
const MAX_SESSIONS = 10_000;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export interface StoredSessionRecord {
  sid: string;
  userId: number;
  roleCode: RoleCode;
  tokens: SessionTokens;
  profile: UserProfile;
  createdAt: number;
  lastAccessedAt: number;
  expiresAt: number;
}

class BoundedSessionStore {
  private readonly store = new Map<string, StoredSessionRecord>();

  get(sid: string): StoredSessionRecord | null {
    const entry = this.store.get(sid);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(sid);
      return null;
    }
    entry.lastAccessedAt = Date.now();
    entry.expiresAt = Date.now() + SESSION_TTL_MS;
    this.store.delete(sid);
    this.store.set(sid, entry);
    return entry;
  }

  set(record: StoredSessionRecord): void {
    if (this.store.has(record.sid)) {
      this.store.delete(record.sid);
    } else if (this.store.size >= MAX_SESSIONS) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(record.sid, record);
  }

  updateTokens(sid: string, tokens: Partial<SessionTokens>): StoredSessionRecord | null {
    const existing = this.get(sid);
    if (!existing) return null;
    const updated: StoredSessionRecord = {
      ...existing,
      tokens: { ...existing.tokens, ...tokens },
      lastAccessedAt: Date.now(),
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    this.set(updated);
    return updated;
  }

  updateProfile(sid: string, profile: UserProfile): StoredSessionRecord | null {
    const existing = this.get(sid);
    if (!existing) return null;
    const updated: StoredSessionRecord = {
      ...existing,
      profile,
      userId: profile.user.userId,
      roleCode: profile.user.roles?.[0]?.roleCode ?? existing.roleCode,
      lastAccessedAt: Date.now(),
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    this.set(updated);
    return updated;
  }

  delete(sid: string): void {
    this.store.delete(sid);
  }

  size(): number {
    return this.store.size;
  }
}

const globalForSession = globalThis as unknown as {
  __lodbodSessionStore?: BoundedSessionStore;
  __lodbodSessionSecretFallback?: string;
};

export const sessionStore =
  globalForSession.__lodbodSessionStore ??
  (globalForSession.__lodbodSessionStore = new BoundedSessionStore());

export function getSessionSecret(): string {
  const configured = process.env.SESSION_COOKIE_SECRET?.trim();
  if (configured && configured.length >= 32) {
    return configured;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SESSION_COOKIE_SECRET must be set to a random string of at least 32 characters in production."
    );
  }

  if (!globalForSession.__lodbodSessionSecretFallback) {
    globalForSession.__lodbodSessionSecretFallback = randomBytes(32).toString("hex");
  }
  return globalForSession.__lodbodSessionSecretFallback;
}

function signSid(sid: string): string {
  const sig = createHmac("sha256", getSessionSecret())
    .update(sid)
    .digest("base64url");
  return `${sid}.${sig}`;
}

export function verifySignedSidCookie(rawCookie: string | undefined | null): string | null {
  if (!rawCookie) return null;
  const dotIdx = rawCookie.indexOf(".");
  if (dotIdx <= 0) return null;
  const sid = rawCookie.slice(0, dotIdx);
  const sig = rawCookie.slice(dotIdx + 1);
  if (!sid || !sig) return null;

  const expected = createHmac("sha256", getSessionSecret())
    .update(sid)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!timingSafeEqual(sigBuf, expBuf)) return null;
  return sid;
}

export function createSessionRecord(
  tokens: SessionTokens,
  profile: UserProfile
): { sid: string; cookieValue: string; record: StoredSessionRecord } {
  const sid = randomBytes(24).toString("base64url");
  const now = Date.now();
  const record: StoredSessionRecord = {
    sid,
    userId: profile.user.userId,
    roleCode: profile.user.roles?.[0]?.roleCode ?? "SHIPPER",
    tokens,
    profile,
    createdAt: now,
    lastAccessedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  sessionStore.set(record);
  const cookieValue = signSid(sid);
  return { sid, cookieValue, record };
}

export async function setSessionCookie(
  cookieValue: string,
  options?: { rememberMe?: boolean }
): Promise<void> {
  const cookieStore = await cookies();
  const isSecure = process.env.SESSION_COOKIE_SECURE === "true";
  const maxAgeSeconds =
    options?.rememberMe === false
      ? 60 * 60 * 24 // 24 hours
      : Math.floor(SESSION_TTL_MS / 1000); // 7 days default
  cookieStore.set(SESSION_COOKIE_NAME, cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    path: "/",
    maxAge: maxAgeSeconds,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const sid = verifySignedSidCookie(raw);
  if (sid) {
    sessionStore.delete(sid);
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getCurrentSession(): Promise<StoredSessionRecord | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const sid = verifySignedSidCookie(raw);
  if (!sid) return null;
  return sessionStore.get(sid);
}
