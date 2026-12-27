import { cacheLife, cacheTag } from "next/cache";
import { getRestAdapter } from "@/core/adapters/factory";

export const REFERENCE_KINDS = [
  "divisions",
  "units",
  "vehicle-types",
  "vehicle-categories",
  "plate-colors",
  "policy-types",
  "insurance-companies",
  "sthaniya",
] as const;

export type ReferenceKind = (typeof REFERENCE_KINDS)[number];

const KIND_TO_PATH: Record<ReferenceKind, string> = {
  divisions: "public/administrative-divisions",
  units: "vehicle/units",
  "vehicle-types": "vehicle/vehicle-types",
  "vehicle-categories": "vehicle/vehicle-categories",
  "plate-colors": "vehicle/plate-colors",
  "policy-types": "vehicle/policy-types",
  "insurance-companies": "vehicle/insurance-company",
  sthaniya: "vehicle/sthaniya",
};

export function referenceTagFor(kind: ReferenceKind): string {
  return `ref:${kind}`;
}

export async function getCachedReferenceData(kind: ReferenceKind): Promise<unknown> {
  "use cache";
  cacheLife("hours");
  cacheTag("ref:all", referenceTagFor(kind));

  const adapter = getRestAdapter();
  const path = KIND_TO_PATH[kind];
  const response = await adapter.request<undefined, unknown>("GET", path);
  if (!response.success) {
    return [];
  }
  return response.data ?? [];
}
