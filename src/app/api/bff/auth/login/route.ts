import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRestAdapter } from "@/core/adapters/factory";
import { createSessionRecord, setSessionCookie } from "@/core/auth/session";
import { normalizeAuthSessionPayload } from "@/core/auth/normalizeAuth";
import { errEnvelope, okEnvelope, type ApiEnvelope } from "@/core/contracts/api";

const loginSchema = z.object({
  username: z.string().trim().min(3, "Username is required"),
  password: z.string().min(4, "Password is required"),
  rememberMe: z.boolean().optional(),
});

function statusFromLoginEnvelope(res: ApiEnvelope<unknown>): number {
  const code = res.error?.code ?? "";
  if (code.startsWith("HTTP_")) {
    const n = Number(code.slice(5));
    if (Number.isFinite(n) && n >= 400 && n <= 599) return n;
  }
  switch (code) {
    case "FORBIDDEN":
      return 403;
    case "VALIDATION_ERROR":
      return 422;
    case "RATE_LIMITED":
      return 429;
    case "UPSTREAM_UNREACHABLE":
    case "UPSTREAM_ERROR":
      return 502;
    default:
      return 401;
  }
}

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = loginSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        errEnvelope("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid credentials format"),
        { status: 400 }
      );
    }

    const adapter = getRestAdapter();
    const result = await adapter.request<{ username: string; password: string }, unknown>(
      "POST",
      "auth/login",
      {
        body: {
          username: parsed.data.username,
          password: parsed.data.password,
        },
      }
    );

    if (!result.success || !result.data) {
      return NextResponse.json(result, { status: statusFromLoginEnvelope(result) });
    }

    const normalized = await normalizeAuthSessionPayload(result.data, adapter);
    if (!normalized) {
      return NextResponse.json(
        errEnvelope("INVALID_AUTH_RESPONSE", "Auth backend did not return valid tokens and user profile"),
        { status: 502 }
      );
    }

    const { cookieValue } = createSessionRecord(normalized.tokens, normalized.profile);
    await setSessionCookie(cookieValue, { rememberMe: parsed.data.rememberMe });

    return NextResponse.json(
      okEnvelope({
        profile: normalized.profile,
      })
    );
  } catch {
    return NextResponse.json(
      errEnvelope("BAD_REQUEST", "Failed to process login request"),
      { status: 400 }
    );
  }
}
