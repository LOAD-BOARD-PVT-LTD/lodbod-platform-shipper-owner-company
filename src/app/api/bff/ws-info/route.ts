import { SignJWT } from "jose";
import { NextResponse } from "next/server";
import { getActiveBackendDriver } from "@/core/adapters/factory";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { getSessionSecret } from "@/core/auth/session";
import { errEnvelope, okEnvelope } from "@/core/contracts/api";
import type { WsInfoPayload } from "@/core/contracts/realtime";

export async function GET() {
  const ctx = await getAuthenticatedBffContext();
  if (!ctx) {
    return NextResponse.json(errEnvelope("UNAUTHORIZED", "Authentication required"), { status: 401 });
  }

  const driver = getActiveBackendDriver();
  const wsUrl =
    driver === "rust"
      ? process.env.RUST_WS_BASE_URL || "ws://127.0.0.1:3100/ws"
      : driver === "legacy"
      ? process.env.LEGACY_WS_BASE_URL || ""
      : "";

  const secret = new TextEncoder().encode(getSessionSecret());
  const expSeconds = Math.floor(Date.now() / 1000) + 120;
  const ticket = await new SignJWT({
    sub: String(ctx.session.userId),
    role: ctx.session.roleCode,
    sid: ctx.session.sid,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(expSeconds)
    .sign(secret);

  const payload: WsInfoPayload = {
    backendDriver: driver,
    wsUrl,
    ticket,
    expiresAt: new Date(expSeconds * 1000).toISOString(),
  };

  return NextResponse.json(okEnvelope(payload));
}
