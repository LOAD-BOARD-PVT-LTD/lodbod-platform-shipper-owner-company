import { NextResponse } from "next/server";
import { getActiveBackendDriver } from "@/core/adapters/factory";
import { validateRuntimeEnv } from "@/core/config/env";

export async function GET() {
  const envCheck = validateRuntimeEnv();
  return NextResponse.json({
    status: "ok",
    service: "lodbod-web-nextjs",
    backendDriver: getActiveBackendDriver(),
    envValid: envCheck.valid,
    timestamp: new Date().toISOString(),
  });
}
