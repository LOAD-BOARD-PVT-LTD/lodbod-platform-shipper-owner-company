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

function resolveRequestOrigin(req: NextRequest): string {
  const rawHost = (
    req.headers.get("x-forwarded-host")?.split(",")[0] ??
    req.headers.get("host") ??
    ""
  ).trim();
  const isValidHost = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost);
  if (!isValidHost) {
    return req.nextUrl.origin;
  }
  const rawProto = (
    req.headers.get("x-forwarded-proto")?.split(",")[0] ??
    req.nextUrl.protocol.replace(":", "")
  )
    .trim()
    .toLowerCase();
  const proto = rawProto === "https" || rawProto === "http" ? rawProto : "http";
  return `${proto}://${rawHost}`;
}

export async function GET(req: NextRequest) {
  await revokeUpstreamSession();
  await clearSessionCookie();
  const safeNext = resolveSafeNext(req.nextUrl.searchParams.get("next"));
  return NextResponse.redirect(new URL(safeNext, resolveRequestOrigin(req)));
}

export async function POST() {
  await revokeUpstreamSession();
  await clearSessionCookie();
  return NextResponse.json(okEnvelope({ loggedOut: true }));
}
