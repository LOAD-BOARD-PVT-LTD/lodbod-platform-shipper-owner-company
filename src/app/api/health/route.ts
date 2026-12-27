import { NextResponse } from "next/server";
import { getActiveBackendDriver } from "@/core/adapters/factory";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "lodbod-web-nextjs",
    backendDriver: getActiveBackendDriver(),
    timestamp: new Date().toISOString(),
  });
}
