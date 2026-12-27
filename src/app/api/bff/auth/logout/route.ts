import { NextRequest, NextResponse } from "next/server";
import { getRestAdapter } from "@/core/adapters/factory";
import { clearSessionCookie, getCurrentSession } from "@/core/auth/session";
import { okEnvelope } from "@/core/contracts/api";

function resolveSafeNext(rawNext: string | null): string {
  if (!rawNext) return "/login";
  if (
    !rawNext.startsWith("/") ||
    rawNext.startsWith("//") ||
    rawNext.includes("\\") ||
    rawNext.includes("://")
  ) {
    return "/login";
  }
  return rawNext;
}

async function revokeUpstreamSession(): Promise<void> {
  const session = await getCurrentSession();
  if (!session) return;
  const adapter = getRestAdapter();
  await adapter
    .request("POST", "auth/logout", {
      body: {},
      ctx: { accessToken: session.tokens.accessToken },
    })
    .catch(() => undefined);
}

export async function GET(req: NextRequest) {
  await revokeUpstreamSession();
  await clearSessionCookie();
  const safeNext = resolveSafeNext(req.nextUrl.searchParams.get("next"));
  return NextResponse.redirect(new URL(safeNext, req.url));
}

export async function POST() {
  await revokeUpstreamSession();
  await clearSessionCookie();
  return NextResponse.json(okEnvelope({ loggedOut: true }));
}
