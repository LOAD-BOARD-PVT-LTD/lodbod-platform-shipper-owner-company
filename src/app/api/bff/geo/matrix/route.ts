import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { errEnvelope, okEnvelope } from "@/core/contracts/api";
import { getGeoProviders } from "@/core/geo/providers/osmProviders";

const coordSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const matrixSchema = z.object({
  origins: z.array(coordSchema).min(1).max(15),
  destinations: z.array(coordSchema).min(1).max(15),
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
    const parsed = matrixSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        errEnvelope("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid matrix input"),
        { status: 400 }
      );
    }

    const matrix = await getGeoProviders().routing.matrix(
      parsed.data.origins,
      parsed.data.destinations
    );
    return NextResponse.json(okEnvelope(matrix));
  } catch {
    return NextResponse.json(errEnvelope("BAD_REQUEST", "Invalid JSON payload"), {
      status: 400,
    });
  }
}
