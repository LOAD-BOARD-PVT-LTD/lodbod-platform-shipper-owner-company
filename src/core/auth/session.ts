import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import type { RoleCode, SessionTokens, UserProfile } from "@/core/contracts/auth";
import { normalizeUserProfile } from "./normalizeAuth";

export const SESSION_COOKIE_NAME = "lodbod_session";
export const SESSION_TOKEN_COOKIE_NAME = "lodbod_session_tok";
const MAX_SESSIONS = 10_000;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const MAX_COMPACT_COOKIE_LENGTH = 3950;

export interface StoredSessionRecord {
  sid: string;
  userId: number;
  roleCode: RoleCode;
  tokens: SessionTokens;
  profile: UserProfile;
  createdAt: number;
  lastAccessedAt: number;
  expiresAt: number;
  needsProfileHydration?: boolean;
}

interface CompactSessionTokenPayload {
  s: string;
  a: string;
  r: string;
  e: number;
  u: number;
  c: RoleCode;
  x: number;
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
      needsProfileHydration: false,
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

function getEncryptionKey(): Buffer {
  return createHash("sha256").update(getSessionSecret()).digest();
}

export function encryptCompactSessionToken(record: StoredSessionRecord): string | null {
  try {
    const payload: CompactSessionTokenPayload = {
      s: record.sid,
      a: record.tokens.accessToken,
      r: record.tokens.refreshToken,
      e: record.tokens.expiresInSeconds ?? 3600,
      u: record.userId,
      c: record.roleCode,
      x: record.expiresAt,
    };
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(payload), "utf8"),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    const encoded = Buffer.concat([iv, tag, ciphertext]).toString("base64url");
    if (encoded.length > MAX_COMPACT_COOKIE_LENGTH) {
      return null;
    }
    return encoded;
  } catch {
    return null;
  }
}

export function decryptCompactSessionToken(
  raw: string | undefined | null
): CompactSessionTokenPayload | null {
  if (!raw || raw.length > MAX_COMPACT_COOKIE_LENGTH) return null;
  try {
    const buf = Buffer.from(raw, "base64url");
    if (buf.length < 29) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(plaintext) as Partial<CompactSessionTokenPayload>;
    if (
      typeof parsed.s !== "string" ||
      typeof parsed.a !== "string" ||
      typeof parsed.r !== "string" ||
      typeof parsed.e !== "number" ||
      typeof parsed.u !== "number" ||
      typeof parsed.c !== "string" ||
      typeof parsed.x !== "number"
    ) {
      return null;
    }
    return parsed as CompactSessionTokenPayload;
  } catch {
    return null;
  }
}

export async function persistSessionTokenCookie(
  record: StoredSessionRecord,
  options?: { rememberMe?: boolean }
): Promise<void> {
  const encoded = encryptCompactSessionToken(record);
  if (!encoded) return;
  try {
    const cookieStore = await cookies();
    const isSecure = process.env.SESSION_COOKIE_SECURE === "true";
    const maxAgeSeconds =
      options?.rememberMe === false
        ? 60 * 60 * 24 // 24 hours
        : Math.max(
            60,
            Math.floor((record.expiresAt - Date.now()) / 1000) ||
              Math.floor(SESSION_TTL_MS / 1000)
          );
    cookieStore.set(SESSION_TOKEN_COOKIE_NAME, encoded, {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecure,
      path: "/",
      maxAge: maxAgeSeconds,
    });
  } catch {
    // Best-effort: Server Components cannot mutate cookies
  }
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

  const sid = verifySignedSidCookie(cookieValue);
  const record = sid ? sessionStore.get(sid) : null;
  if (record) {
    const encoded = encryptCompactSessionToken(record);
    if (encoded) {
      cookieStore.set(SESSION_TOKEN_COOKIE_NAME, encoded, {
        httpOnly: true,
        sameSite: "lax",
        secure: isSecure,
        path: "/",
        maxAge: maxAgeSeconds,
      });
    }
  }
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const sid = verifySignedSidCookie(raw);
  if (sid) {
    sessionStore.delete(sid);
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
  cookieStore.delete(SESSION_TOKEN_COOKIE_NAME);
}

export async function getCurrentSession(): Promise<StoredSessionRecord | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const sid = verifySignedSidCookie(raw);
  if (!sid) return null;

  const hit = sessionStore.get(sid);
  if (hit) return hit;

  const tokRaw = cookieStore.get(SESSION_TOKEN_COOKIE_NAME)?.value;
  const payload = decryptCompactSessionToken(tokRaw);
  if (!payload || payload.s !== sid || payload.x <= Date.now()) {
    return null;
  }

  const tokens: SessionTokens = {
    accessToken: payload.a,
    refreshToken: payload.r,
    expiresInSeconds: payload.e,
  };
  const fallbackProfile: UserProfile = {
    user: {
      userId: payload.u,
      firstName: "User",
      lastName: "",
      email: "",
      contactNumber: "",
      isApproved: true,
      roles: [{ roleId: 1, roleName: payload.c, roleCode: payload.c }],
      permissions: [],
    },
  };
  const profile = normalizeUserProfile(null, tokens) ?? fallbackProfile;
  const now = Date.now();
  const record: StoredSessionRecord = {
    sid,
    userId: profile.user.userId || payload.u,
    roleCode: profile.user.roles?.[0]?.roleCode ?? payload.c,
    tokens,
    profile,
    createdAt: now,
    lastAccessedAt: now,
    expiresAt: payload.x,
    needsProfileHydration: true,
  };
  sessionStore.set(record);
  return record;
}
