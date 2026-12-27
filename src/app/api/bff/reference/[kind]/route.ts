import { NextRequest, NextResponse } from "next/server";
import {
  getCachedReferenceData,
  REFERENCE_KINDS,
  type ReferenceKind,
} from "@/core/cache/referenceCache";
import { errEnvelope, okEnvelope } from "@/core/contracts/api";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ kind: string }> }
) {
  const { kind } = await context.params;
  if (!REFERENCE_KINDS.includes(kind as ReferenceKind)) {
    return NextResponse.json(
      errEnvelope("INVALID_REFERENCE_KIND", `Unsupported reference kind: ${kind}`),
      { status: 400 }
    );
  }

  const data = await getCachedReferenceData(kind as ReferenceKind);
  return NextResponse.json(okEnvelope(data));
}
