import type { GeoCoordinate } from "@/core/contracts/domain";
import type { RoadRouteResult } from "@/core/geo/types";
import { bffFetch } from "@/features/shared/utils/bffClient";

const MAX_ENTRIES = 50;
const TTL_MS = 5 * 60 * 1000;

interface CachedRouteEntry {
  route: RoadRouteResult;
  expiresAt: number;
}

const routeCache = new Map<string, CachedRouteEntry>();
const inflightRequests = new Map<string, Promise<RoadRouteResult | null>>();

export function makeClientRouteKey(
  waypoints: GeoCoordinate[],
  alternatives = false,
  steps = false,
  weightTons = 10
): string {
  const coords = waypoints
    .map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`)
    .join(";");
  const roundedWeight = Math.round(Number.isFinite(weightTons) ? weightTons : 10);
  return `${coords}|alt=${Boolean(alternatives)}|steps=${Boolean(steps)}|w=${roundedWeight}`;
}

function getFreshCachedRoute(key: string): RoadRouteResult | null {
  const entry = routeCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    routeCache.delete(key);
    return null;
  }
  // Refresh LRU order
  routeCache.delete(key);
  routeCache.set(key, entry);
  return entry.route;
}

function setCachedRoute(key: string, route: RoadRouteResult): void {
  if (routeCache.has(key)) {
    routeCache.delete(key);
  }
  routeCache.set(key, { route, expiresAt: Date.now() + TTL_MS });
  while (routeCache.size > MAX_ENTRIES) {
    const oldestKey = routeCache.keys().next().value;
    if (oldestKey === undefined) break;
    routeCache.delete(oldestKey);
  }
}

export function clearClientGeoRouteCache(): void {
  routeCache.clear();
  inflightRequests.clear();
}

export interface FetchCachedRoadRouteParams {
  waypoints: GeoCoordinate[];
  alternatives?: boolean;
  steps?: boolean;
  vehicleProfile?: { weightTons?: number };
  signal?: AbortSignal;
}

/**
 * Shared client-side road route fetcher with bounded LRU TTL caching and in-flight
 * promise deduplication. Aborting an individual consumer's `signal` only cancels that
 * caller's wait while letting the shared request populate the cache for siblings.
 */
export async function fetchCachedRoadRoute({
  waypoints,
  alternatives = false,
  steps = false,
  vehicleProfile,
  signal,
}: FetchCachedRoadRouteParams): Promise<RoadRouteResult | null> {
  if (waypoints.length < 2) return null;
  if (signal?.aborted) return null;

  const weightTons = vehicleProfile?.weightTons ?? 10;
  const key = makeClientRouteKey(waypoints, alternatives, steps, weightTons);

  const cached = getFreshCachedRoute(key);
  if (cached) return cached;

  let sharedPromise = inflightRequests.get(key);
  if (!sharedPromise) {
    sharedPromise = bffFetch<RoadRouteResult>("geo/route", {
      method: "POST",
      body: {
        waypoints,
        alternatives,
        steps,
        ...(vehicleProfile ? { vehicleProfile } : {}),
      },
    })
      .then((res) => {
        const route =
          res.success && res.data && Array.isArray(res.data.geometry) && res.data.geometry.length >= 2
            ? res.data
            : null;
        if (route) {
          setCachedRoute(key, route);
        }
        return route;
      })
      .catch(() => null)
      .finally(() => {
        inflightRequests.delete(key);
      });
    inflightRequests.set(key, sharedPromise);
  }

  if (!signal) {
    return sharedPromise;
  }

  return new Promise<RoadRouteResult | null>((resolve) => {
    const onAbort = () => resolve(null);
    signal.addEventListener("abort", onAbort, { once: true });
    sharedPromise.then((result) => {
      signal.removeEventListener("abort", onAbort);
      resolve(signal.aborted ? null : result);
    });
  });
}
