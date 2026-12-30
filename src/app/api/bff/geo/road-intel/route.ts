import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { errEnvelope, okEnvelope } from "@/core/contracts/api";
import { getGeoProviders } from "@/core/geo/providers/osmProviders";

const intelSchema = z.object({
  waypoints: z
    .array(
      z.object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      })
    )
    .min(1)
    .max(10),
  vehicleWeightTons: z.number().min(0).max(120).optional(),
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
    const parsed = intelSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        errEnvelope("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid waypoints"),
        { status: 400 }
      );
    }

    const intel = await getGeoProviders().roadIntel.inspectRoute(
      parsed.data.waypoints,
      parsed.data.vehicleWeightTons
    );
    return NextResponse.json(okEnvelope(intel));
  } catch {
    return NextResponse.json(errEnvelope("BAD_REQUEST", "Invalid JSON payload"), {
      status: 400,
    });
  }
}
