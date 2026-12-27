import { connection } from "next/server";
import { getRestAdapter } from "@/core/adapters/factory";
import { normalizeSessionTokens } from "./normalizeAuth";
import { getCurrentSession, type StoredSessionRecord } from "./session";
import { isTokenExpired, refreshSessionTokensSingleFlight } from "./tokenRefresh";

export interface AuthenticatedBffContext {
  session: StoredSessionRecord;
  accessToken: string;
}

export async function getAuthenticatedBffContext(): Promise<AuthenticatedBffContext | null> {
  await connection();
  const session = await getCurrentSession();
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
  }

  return { session, accessToken };
}
