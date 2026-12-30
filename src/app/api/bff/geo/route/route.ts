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

    const route = await fetchRoadRoute(parsed.data.waypoints);
    return NextResponse.json(okEnvelope(route));
  } catch {
    return NextResponse.json(errEnvelope("BAD_REQUEST", "Invalid JSON payload"), {
      status: 400,
    });
  }
}
