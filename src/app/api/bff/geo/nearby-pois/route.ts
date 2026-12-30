import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { errEnvelope, okEnvelope } from "@/core/contracts/api";
import { getGeoProviders } from "@/core/geo/providers/osmProviders";

const poiSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusMeters: z.number().min(500).max(25_000).default(5_000),
  categories: z
    .array(
      z.enum([
        "fuel",
        "parking",
        "workshop",
        "weighbridge",
        "rest_area",
        "restaurant",
        "lodging",
        "warehouse",
        "loading",
      ])
    )
    .optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedBffContext();
  if (!ctx) {
    return NextResponse.json(errEnvelope("UNAUTHORIZED", "Authentication required"), {
      status: 401,
    });
  }

  try {
    const json = await req.json();
    const parsed = poiSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        errEnvelope("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid POI query"),
        { status: 400 }
      );
    }

    const pois = await getGeoProviders().pois.searchNearby(parsed.data);
    return NextResponse.json(okEnvelope(pois));
  } catch {
    return NextResponse.json(errEnvelope("BAD_REQUEST", "Invalid JSON payload"), {
      status: 400,
    });
  }
}
