import { NextResponse } from "next/server";
import { loadBootstrapData } from "@/core/auth/loadBootstrap";
import { errEnvelope, okEnvelope } from "@/core/contracts/api";

export async function GET() {
  const payload = await loadBootstrapData();
  if (!payload) {
    return NextResponse.json(errEnvelope("UNAUTHORIZED", "Authentication required"), { status: 401 });
  }
  return NextResponse.json(okEnvelope(payload));
}
