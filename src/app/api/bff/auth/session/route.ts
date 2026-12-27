import { NextResponse } from "next/server";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { errEnvelope, okEnvelope } from "@/core/contracts/api";

export async function GET() {
  const ctx = await getAuthenticatedBffContext();
  if (!ctx) {
    return NextResponse.json(errEnvelope("UNAUTHORIZED", "Not authenticated"), { status: 401 });
  }

  return NextResponse.json(
    okEnvelope({
      authenticated: true,
      profile: ctx.session.profile,
    })
  );
}
