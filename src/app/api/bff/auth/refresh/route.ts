import { NextResponse } from "next/server";
import { getRestAdapter } from "@/core/adapters/factory";
import { getCurrentSession } from "@/core/auth/session";
import { normalizeSessionTokens } from "@/core/auth/normalizeAuth";
import { refreshSessionTokensSingleFlight } from "@/core/auth/tokenRefresh";
import { errEnvelope, okEnvelope } from "@/core/contracts/api";

export async function POST() {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json(errEnvelope("UNAUTHORIZED", "No active session"), { status: 401 });
  }

  const adapter = getRestAdapter();
  const tokens = await refreshSessionTokensSingleFlight(session.sid, async (refreshToken) => {
    const res = await adapter.request<undefined, unknown>("GET", "auth/refresh", {
      headers: { Authorization: `Bearer ${refreshToken}` },
    });
    return res.success && res.data ? normalizeSessionTokens(res.data) : null;
  });

  if (!tokens) {
    return NextResponse.json(errEnvelope("REFRESH_FAILED", "Unable to refresh session"), { status: 401 });
  }

  return NextResponse.json(okEnvelope({ refreshed: true }));
}
