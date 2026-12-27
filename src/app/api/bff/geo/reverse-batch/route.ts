import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { reverseGeocodeBatch } from "@/core/cache/geoCache";
import { errEnvelope, okEnvelope } from "@/core/contracts/api";

const batchSchema = z.object({
  coordinates: z
    .array(
      z.object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      })
    )
    .max(100, "Maximum 100 coordinates per batch"),
});

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedBffContext();
  if (!ctx) {
    return NextResponse.json(errEnvelope("UNAUTHORIZED", "Authentication required"), { status: 401 });
  }

  try {
    const json = await req.json();
    const parsed = batchSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        errEnvelope("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid coordinates"),
        { status: 400 }
      );
    }

    const results = await reverseGeocodeBatch(parsed.data.coordinates);
    return NextResponse.json(okEnvelope(results));
  } catch {
    return NextResponse.json(errEnvelope("BAD_REQUEST", "Invalid JSON payload"), { status: 400 });
  }
}
