import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { fetchRoadRoute } from "@/core/cache/geoCache";
import { errEnvelope, okEnvelope } from "@/core/contracts/api";

const routeSchema = z.object({
  waypoints: z
    .array(
      z.object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      })
    )
    .min(2, "At least 2 waypoints are required")
    .max(25, "Maximum 25 waypoints per route request"),
  alternatives: z.boolean().optional(),
  steps: z.boolean().optional(),
  vehicleProfile: z
    .object({
      category: z.string().max(60).optional(),
      weightTons: z.number().min(0).max(120).optional(),
      heightMeters: z.number().min(0).max(10).optional(),
      widthMeters: z.number().min(0).max(6).optional(),
      axleCount: z.number().int().min(2).max(12).optional(),
      fuelKmPerLitre: z.number().min(1).max(40).optional(),
      dieselPriceNpr: z.number().min(50).max(500).optional(),
    })
    .optional(),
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
    const parsed = routeSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        errEnvelope("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid waypoints"),
        { status: 400 }
      );
    }

    const route = await fetchRoadRoute(parsed.data.waypoints, {
      alternatives: parsed.data.alternatives,
      steps: parsed.data.steps,
      vehicleProfile: parsed.data.vehicleProfile,
    });
    return NextResponse.json(okEnvelope(route));
  } catch {
    return NextResponse.json(errEnvelope("BAD_REQUEST", "Invalid JSON payload"), {
      status: 400,
    });
  }
}
