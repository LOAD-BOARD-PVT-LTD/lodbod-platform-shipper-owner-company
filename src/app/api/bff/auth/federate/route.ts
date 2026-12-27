import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRestAdapter } from "@/core/adapters/factory";
import { normalizeFederateResponse } from "@/core/auth/normalizeAuth";
import { errEnvelope, okEnvelope, type ApiEnvelope } from "@/core/contracts/api";

const federateSchema = z.object({
  username: z.string().trim().min(3, "Email or contact number is required"),
});

function statusFromEnvelope(res: ApiEnvelope<unknown>, fallback = 400): number {
  const code = res.error?.code ?? "";
  if (code.startsWith("HTTP_")) {
    const n = Number(code.slice(5));
    if (Number.isFinite(n) && n >= 400 && n <= 599) return n;
  }
  switch (code) {
    case "USER_NOT_FOUND":
    case "NOT_FOUND":
      return 404;
    case "UNAUTHORIZED":
    case "INVALID_CREDENTIALS":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "UPSTREAM_UNREACHABLE":
    case "UPSTREAM_ERROR":
      return 502;
    default:
      return fallback;
  }
}

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = federateSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        errEnvelope("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid input"),
        { status: 400 }
      );
    }

    const adapter = getRestAdapter();
    const result = await adapter.request<{ username: string; is_web: boolean }, unknown>(
      "POST",
      "auth/federate",
      { body: { username: parsed.data.username, is_web: true } }
    );

    if (!result.success || !result.data) {
      return NextResponse.json(result, { status: statusFromEnvelope(result, 400) });
    }

    return NextResponse.json(
      okEnvelope(normalizeFederateResponse(result.data, parsed.data.username), result.meta)
    );
  } catch {
    return NextResponse.json(
      errEnvelope("BAD_REQUEST", "Invalid JSON payload"),
      { status: 400 }
    );
  }
}
