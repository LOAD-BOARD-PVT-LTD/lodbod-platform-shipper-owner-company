import { NextResponse } from "next/server";
import { loadDashboardData } from "@/core/auth/loadDashboard";
import { errEnvelope, okEnvelope } from "@/core/contracts/api";

export async function GET() {
  const data = await loadDashboardData();
  if (!data) {
    return NextResponse.json(errEnvelope("UNAUTHORIZED", "Authentication required"), { status: 401 });
  }
  return NextResponse.json(okEnvelope(data));
}
