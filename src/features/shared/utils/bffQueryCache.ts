"use client";

import { useCallback, useEffect, useState } from "react";
import type { ApiEnvelope } from "@/core/contracts/api";
import {
  bffProxy,
  registerCacheInvalidator,
  type BffRequestOptions,
} from "./bffClient";

const MAX_CACHE_ENTRIES = 128;
const DEFAULT_STALE_TIME_MS = 30_000;

interface CacheEntry {
  envelope: ApiEnvelope<unknown>;
  expiresAt: number;
}

const queryCache = new Map<string, CacheEntry>();
const inflightMap = new Map<string, Promise<ApiEnvelope<unknown>>>();

function buildCacheKey(
  domainPath: string,
  query?: Record<string, string | number | boolean | undefined>
): string {
  const clean = domainPath.replace(/^\/+/, "");
  if (!query) return clean;
  const pairs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return pairs.length > 0 ? `${clean}?${pairs.join("&")}` : clean;
}

function setCacheEntry(key: string, envelope: ApiEnvelope<unknown>, staleTimeMs: number): void {
  if (queryCache.has(key)) {
    queryCache.delete(key);
  } else if (queryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = queryCache.keys().next().value;
    if (oldestKey !== undefined) {
      queryCache.delete(oldestKey);
    }
  }
  queryCache.set(key, {
    envelope,
    expiresAt: Date.now() + staleTimeMs,
  });
}

export function invalidateBffCache(prefix?: string): void {
  if (!prefix) {
    queryCache.clear();
    return;
  }
  const clean = prefix.replace(/^\/+/, "");
  for (const key of Array.from(queryCache.keys())) {
    if (key === clean || key.startsWith(`${clean}/`) || key.startsWith(`${clean}?`)) {
      queryCache.delete(key);
    }
  }
}

export function clearBffCache(): void {
  queryCache.clear();
  inflightMap.clear();
}

export function getBffCacheSize(): number {
  return queryCache.size;
}

registerCacheInvalidator((prefix) => invalidateBffCache(prefix));

export async function cachedBffProxy<TRes = unknown>(
  domainPath: string,
  options?: Omit<BffRequestOptions<never>, "method" | "body"> & {
    staleTimeMs?: number;
    force?: boolean;
  }
): Promise<ApiEnvelope<TRes>> {
  const key = buildCacheKey(domainPath, options?.query);
  const staleTimeMs = options?.staleTimeMs ?? DEFAULT_STALE_TIME_MS;

  if (!options?.force) {
    const hit = queryCache.get(key);
    if (hit && hit.expiresAt > Date.now()) {
      // Refresh LRU ordering
      queryCache.delete(key);
      queryCache.set(key, hit);
      return hit.envelope as ApiEnvelope<TRes>;
    }
    const pending = inflightMap.get(key);
    if (pending) {
      return pending as Promise<ApiEnvelope<TRes>>;
    }
  }

  const reqPromise = bffProxy<TRes>(domainPath, {
    method: "GET",
    query: options?.query,
    signal: options?.signal,
    timeoutMs: options?.timeoutMs,
    retries: options?.retries,
  })
    .then((envelope) => {
      if (envelope.success && staleTimeMs > 0) {
        setCacheEntry(key, envelope, staleTimeMs);
      }
      return envelope;
    })
    .finally(() => {
      inflightMap.delete(key);
    });

  inflightMap.set(key, reqPromise as Promise<ApiEnvelope<unknown>>);
  return reqPromise;
}

export function useBffQuery<TRes = unknown>(
  domainPath: string | null,
  options?: {
    query?: Record<string, string | number | boolean | undefined>;
    staleTimeMs?: number;
    enabled?: boolean;
  }
): {
  data: TRes | null;
  error: string | null;
  loading: boolean;
  refetch: () => void;
} {
  const enabled = Boolean(domainPath) && (options?.enabled ?? true);
  const queryKey = domainPath ? buildCacheKey(domainPath, options?.query) : "";
  const [refreshTick, setRefreshTick] = useState(0);
  const [state, setState] = useState<{
    key: string;
    data: TRes | null;
    error: string | null;
    loading: boolean;
  }>({
    key: "",
    data: null,
    error: null,
    loading: enabled,
  });

  useEffect(() => {
    if (!enabled || !domainPath) {
      return;
    }
    const controller = new AbortController();
    let active = true;

    void cachedBffProxy<TRes>(domainPath, {
      query: options?.query,
      staleTimeMs: options?.staleTimeMs,
      signal: controller.signal,
      force: refreshTick > 0,
    }).then((res) => {
      if (!active || controller.signal.aborted) return;
      setState({
        key: queryKey,
        data: res.success ? res.data : null,
        error: res.success ? null : res.error?.message || "Failed to load data",
        loading: false,
      });
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [enabled, domainPath, queryKey, options?.staleTimeMs, refreshTick, options?.query]);

  const refetch = useCallback(() => {
    setRefreshTick((n) => n + 1);
  }, []);

  if (!enabled) {
    return { data: null, error: null, loading: false, refetch };
  }

  return {
    data: state.key === queryKey ? state.data : null,
    error: state.key === queryKey ? state.error : null,
    loading: state.key !== queryKey || state.loading,
    refetch,
  };
}
