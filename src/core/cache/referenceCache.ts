import { getActiveBackendDriver, getRestAdapter } from "@/core/adapters/factory";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";

export const REFERENCE_KINDS = [
  "administrative-divisions",
  "divisions",
  "vehicle-categories",
  "vehicle-types",
  "units",
  "plate-colors",
  "insurance-companies",
  "policy-types",
  "sthaniya",
  "shippers",
] as const;

export type ReferenceKind = (typeof REFERENCE_KINDS)[number];

const KIND_TO_PATH: Record<ReferenceKind, string> = {
  "administrative-divisions": "public/administrative-divisions",
  divisions: "public/administrative-divisions",
  "vehicle-categories": "vehicle/vehicle-categories",
  "vehicle-types": "vehicle/vehicle-types",
  units: "vehicle/units",
  "plate-colors": "vehicle/plate-colors",
  "insurance-companies": "vehicle/insurance-company",
  "policy-types": "vehicle/policy-types",
  sthaniya: "vehicle/sthaniya",
  shippers: "users/shipper/list",
};

function unwrapShipperArray(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    for (const key of ["shippers", "items", "rows", "data", "list", "results"]) {
      if (Array.isArray(obj[key])) return obj[key] as unknown[];
    }
    if (obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)) {
      const inner = obj.data as Record<string, unknown>;
      for (const key of ["shippers", "items", "rows", "data", "list", "results"]) {
        if (Array.isArray(inner[key])) return inner[key] as unknown[];
      }
    }
  }
  return [];
}

const AUTH_REQUIRED_KINDS = new Set<ReferenceKind>(["shippers"]);

const REF_TTL_MS = 5 * 60 * 1000;
const DIVISIONS_TTL_MS = 60 * 60 * 1000;
const MAX_REF_CACHE_ENTRIES = 64;

const globalForRefCache = globalThis as unknown as {
  __lodbodRefCache?: Map<string, { data: unknown; expiresAt: number }>;
};

function getRefMemoryCache(): Map<string, { data: unknown; expiresAt: number }> {
  if (!globalForRefCache.__lodbodRefCache) {
    globalForRefCache.__lodbodRefCache = new Map();
  }
  return globalForRefCache.__lodbodRefCache;
}

export function referenceTagFor(kind: ReferenceKind): string {
  return `ref:${kind}`;
}

export function isAuthRequiredReferenceKind(kind: ReferenceKind): boolean {
  return AUTH_REQUIRED_KINDS.has(kind);
}

async function getPublicDivisionsCached(
  kind: "divisions" | "administrative-divisions"
): Promise<unknown> {
  const driver = getActiveBackendDriver();
  const cache = getRefMemoryCache();
  const cacheKey = `${driver}:${kind}`;
  const hit = cache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }

  const adapter = getRestAdapter();
  const response = await adapter.request<undefined, unknown>(
    "GET",
    KIND_TO_PATH[kind]
  );
  if (!response.success || !response.data) {
    throw new Error(response.error?.message || "Failed to load administrative divisions");
  }

  if (cache.size >= MAX_REF_CACHE_ENTRIES) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  cache.set(cacheKey, {
    data: response.data,
    expiresAt: Date.now() + DIVISIONS_TTL_MS,
  });
  return response.data;
}

export async function getCachedReferenceData(
  kind: ReferenceKind,
  accessToken?: string
): Promise<unknown> {
  if (kind === "divisions" || kind === "administrative-divisions") {
    try {
      return await getPublicDivisionsCached(kind);
    } catch {
      return [];
    }
  }

  let token = accessToken;
  if (!token) {
    try {
      const ctx = await getAuthenticatedBffContext();
      token = ctx?.accessToken;
    } catch {
      token = undefined;
    }
  }

  const driver = getActiveBackendDriver();
  if (driver !== "mock" && !token) {
    return [];
  }

  const cache = getRefMemoryCache();
  // Scope shippers cache per-token if needed, or globally for shared vehicle refs
  const cacheKey =
    kind === "shippers"
      ? `${driver}:${kind}:${token ? token.slice(-12) : "anon"}`
      : `${driver}:${kind}`;

  const hit = cache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }

  const adapter = getRestAdapter();

  if (kind === "shippers") {
    const primary = await adapter.request<undefined, unknown>(
      "GET",
      KIND_TO_PATH.shippers,
      {
        query: { page: 1, limit: 200 },
        ...(token ? { ctx: { accessToken: token } } : {}),
      }
    );
    let shippers = primary.success ? unwrapShipperArray(primary.data) : [];

    if (!primary.success || shippers.length === 0) {
      const fallback = await adapter.request<undefined, unknown>(
        "GET",
        "auth/shippers",
        {
          ...(token ? { ctx: { accessToken: token } } : {}),
        }
      );
      if (fallback.success) {
        const fallbackList = unwrapShipperArray(fallback.data);
        if (fallbackList.length > 0) {
          shippers = fallbackList;
        }
      }
    }

    // Do not cache empty results so transient failures or newly created shippers recover immediately.
    if (shippers.length === 0) {
      return [];
    }

    if (cache.size >= MAX_REF_CACHE_ENTRIES) {
      const firstKey = cache.keys().next().value;
      if (firstKey !== undefined) cache.delete(firstKey);
    }
    cache.set(cacheKey, { data: shippers, expiresAt: Date.now() + REF_TTL_MS });
    return shippers;
  }

  const path = KIND_TO_PATH[kind];
  const response = await adapter.request<undefined, unknown>("GET", path, {
    ...(token ? { ctx: { accessToken: token } } : {}),
  });

  if (!response.success) {
    return [];
  }

  const payload = response.data ?? [];
  if (cache.size >= MAX_REF_CACHE_ENTRIES) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  cache.set(cacheKey, { data: payload, expiresAt: Date.now() + REF_TTL_MS });
  return payload;
}
