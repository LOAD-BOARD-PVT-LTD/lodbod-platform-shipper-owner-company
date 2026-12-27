import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { errEnvelope, okEnvelope } from "@/core/contracts/api";

const revalidateSchema = z.object({
  tag: z.string().trim().min(1).max(100),
});

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedBffContext();
  if (!ctx) {
    return NextResponse.json(errEnvelope("UNAUTHORIZED", "Authentication required"), { status: 401 });
  }

  try {
    const json = await req.json();
    const parsed = revalidateSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        errEnvelope("VALIDATION_ERROR", "Tag is required"),
        { status: 400 }
      );
    }

    revalidateTag(parsed.data.tag, "max");
    return NextResponse.json(okEnvelope({ revalidated: parsed.data.tag }));
  } catch {
    return NextResponse.json(errEnvelope("BAD_REQUEST", "Invalid JSON payload"), { status: 400 });
  }
}
