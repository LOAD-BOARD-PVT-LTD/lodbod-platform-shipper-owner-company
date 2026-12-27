import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRestAdapter } from "@/core/adapters/factory";
import { createSessionRecord, setSessionCookie } from "@/core/auth/session";
import { normalizeAuthSessionPayload, normalizeSessionTokens } from "@/core/auth/normalizeAuth";
import { errEnvelope, okEnvelope, type ApiEnvelope } from "@/core/contracts/api";
import type { UserProfile } from "@/core/contracts/auth";

const verifyOtpSchema = z.object({
  username: z.string().trim().min(3),
  otp: z.string().trim().min(4).max(8),
  purpose: z.enum(["LOGIN", "REGISTER", "FORGOT_PASSWORD"]).optional(),
});

function statusFromEnvelope(res: ApiEnvelope<unknown>, fallback = 400): number {
  const code = res.error?.code ?? "";
  if (code.startsWith("HTTP_")) {
    const n = Number(code.slice(5));
    if (Number.isFinite(n) && n >= 400 && n <= 599) return n;
  }
  switch (code) {
    case "UNAUTHORIZED":
    case "INVALID_CREDENTIALS":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
    case "USER_NOT_FOUND":
      return 404;
    case "RATE_LIMITED":
      return 429;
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
    const parsed = verifyOtpSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        errEnvelope("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid OTP input"),
        { status: 400 }
      );
    }

    const adapter = getRestAdapter();
    const isForgot = parsed.data.purpose === "FORGOT_PASSWORD";
    const result = isForgot
      ? await adapter.request<
          { username: string; verificationCode: string },
          unknown
        >("POST", "auth/verify-reset-password", {
          body: {
            username: parsed.data.username,
            verificationCode: parsed.data.otp,
          },
        })
      : await adapter.request<
          { contactNumber: string; verificationCode: string },
          unknown
        >("POST", "auth/verify-code", {
          body: {
            contactNumber: parsed.data.username,
            verificationCode: parsed.data.otp,
          },
        });

    if (!result.success || !result.data) {
      return NextResponse.json(result, { status: statusFromEnvelope(result, 400) });
    }

    const normalized = await normalizeAuthSessionPayload(result.data, adapter);
    let profile: UserProfile | null = null;
    if (normalized) {
      const { cookieValue } = createSessionRecord(normalized.tokens, normalized.profile);
      await setSessionCookie(cookieValue);
      profile = normalized.profile;
      return NextResponse.json(
        okEnvelope({
          profile,
          verified: true,
          ...(isForgot ? { resetToken: normalized.tokens.accessToken } : {}),
        })
      );
    }

    const tokensOnly = normalizeSessionTokens(result.data);
    if (isForgot && tokensOnly) {
      return NextResponse.json(
        okEnvelope({
          profile: null,
          verified: true,
          resetToken: tokensOnly.accessToken,
        })
      );
    }

    if (
      result.data &&
      typeof result.data === "object" &&
      "profile" in result.data
    ) {
      profile = (result.data as { profile?: UserProfile | null }).profile ?? null;
    }

    return NextResponse.json(okEnvelope({ profile, verified: true }));
  } catch {
    return NextResponse.json(
      errEnvelope("BAD_REQUEST", "Failed to verify OTP"),
      { status: 400 }
    );
  }
}
