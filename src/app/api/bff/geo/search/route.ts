import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { searchOsmPlaces } from "@/core/cache/geoCache";
import { errEnvelope, okEnvelope } from "@/core/contracts/api";

export async function GET(req: NextRequest) {
  const ctx = await getAuthenticatedBffContext();
  if (!ctx) {
    return NextResponse.json(errEnvelope("UNAUTHORIZED", "Authentication required"), {
      status: 401,
    });
  }

  const rawQuery = req.nextUrl.searchParams.get("q") ?? "";
  const query = rawQuery.trim();
  if (query.length < 2 || query.length > 120) {
    return NextResponse.json(
      errEnvelope("VALIDATION_ERROR", "Query parameter 'q' must be between 2 and 120 characters."),
      { status: 400 }
    );
  }

  const rawLimit = Number(req.nextUrl.searchParams.get("limit") ?? 6);
  const limit = Number.isFinite(rawLimit) ? Math.min(10, Math.max(1, Math.floor(rawLimit))) : 6;
  const rawLang = (req.nextUrl.searchParams.get("lang") ?? "en").toLowerCase();
  const lang: "en" | "ne" = rawLang === "ne" ? "ne" : "en";
  const rawAdmin = req.nextUrl.searchParams.get("adminLevel") ?? "all";
  const adminLevel = ["province", "district", "municipality", "ward", "all"].includes(rawAdmin)
    ? (rawAdmin as "province" | "district" | "municipality" | "ward" | "all")
    : "all";

  try {
    const results = await searchOsmPlaces(query, { limit, lang, adminLevel });
    return NextResponse.json(okEnvelope(results));
  } catch {
    return NextResponse.json(errEnvelope("GEO_SEARCH_ERROR", "Unable to search places right now."), {
      status: 502,
    });
  }
}
