import { connection } from "next/server";
import { getRestAdapter } from "@/core/adapters/factory";
import { normalizeSessionTokens, normalizeUserProfile } from "./normalizeAuth";
import {
  getCurrentSession,
  persistSessionTokenCookie,
  sessionStore,
  type StoredSessionRecord,
} from "./session";
import { isTokenExpired, refreshSessionTokensSingleFlight } from "./tokenRefresh";

export interface AuthenticatedBffContext {
  session: StoredSessionRecord;
  accessToken: string;
}

export async function getAuthenticatedBffContext(): Promise<AuthenticatedBffContext | null> {
  await connection();
  let session = await getCurrentSession();
  if (!session) return null;

  let accessToken = session.tokens.accessToken;
  if (isTokenExpired(accessToken)) {
    const adapter = getRestAdapter();
    const refreshed = await refreshSessionTokensSingleFlight(
      session.sid,
      async (refreshToken) => {
        const res = await adapter.request<undefined, unknown>("GET", "auth/refresh", {
          headers: { Authorization: `Bearer ${refreshToken}` },
        });
        return res.success && res.data ? normalizeSessionTokens(res.data) : null;
      }
    );
    if (!refreshed) {
      return null;
    }
    accessToken = refreshed.accessToken;
    const updatedRecord = sessionStore.get(session.sid);
    if (updatedRecord) {
      session = updatedRecord;
      await persistSessionTokenCookie(updatedRecord);
    }
  }

  if (session.needsProfileHydration) {
    try {
      const adapter = getRestAdapter();
      const profileRes = await adapter.request<undefined, unknown>("GET", "auth/profile", {
        ctx: { accessToken },
      });
      if (profileRes.success && profileRes.data) {
        const normalizedProfile = normalizeUserProfile(profileRes.data, session.tokens);
        if (normalizedProfile) {
          const updated = sessionStore.updateProfile(session.sid, normalizedProfile);
          if (updated) {
            session = updated;
          }
        }
      }
    } catch {
      // Keep JWT-derived session rather than failing the request on transient profile error
    }
  }

  return { session, accessToken };
}
