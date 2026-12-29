import { errEnvelope, type ApiEnvelope, type HttpMethod } from "@/core/contracts/api";

const DEFAULT_TIMEOUT_MS = 15_000;
const RETRY_BACKOFF_MS = 250;
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

let unauthorizedHandler: ((nextPath: string) => void) | null = null;
let cacheInvalidator: ((prefix: string) => void) | null = null;

export function registerUnauthorizedHandler(
  handler: ((nextPath: string) => void) | null
): void {
  unauthorizedHandler = handler;
}

export function registerCacheInvalidator(
  handler: ((prefix: string) => void) | null
): void {
  cacheInvalidator = handler;
}

export interface BffRequestOptions<TReq = unknown> {
  method?: HttpMethod;
  query?: Record<string, string | number | boolean | undefined>;
  body?: TReq;
  signal?: AbortSignal;
  timeoutMs?: number;
  retries?: number;
}

function waitMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function createTimedSignal(
  callerSignal?: AbortSignal,
  timeoutMs = DEFAULT_TIMEOUT_MS
): { signal: AbortSignal; cleanup: () => void; wasTimeout: () => boolean } {
  const controller = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => {
    controller.abort(callerSignal?.reason);
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort(callerSignal.reason);
    } else {
      callerSignal.addEventListener("abort", onCallerAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error("Request timed out"));
  }, timeoutMs);

  return {
    signal: controller.signal,
    wasTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      callerSignal?.removeEventListener("abort", onCallerAbort);
    },
  };
}

export async function bffFetch<TRes = unknown, TReq = unknown>(
  path: string,
  options?: BffRequestOptions<TReq>
): Promise<ApiEnvelope<TRes>> {
  const normalized = path.startsWith("/api/bff/")
    ? path
    : `/api/bff/${path.replace(/^\/+/, "")}`;

  const url = new URL(
    normalized,
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000"
  );
  if (options?.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== null && v !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const method = (options?.method ?? "GET").toUpperCase() as HttpMethod;
  const maxRetries =
    options?.retries !== undefined
      ? Math.max(0, options.retries)
      : method === "GET"
      ? 1
      : 0;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  let bodyInit: BodyInit | undefined;
  if (options?.body !== undefined && method !== "GET") {
    if (typeof FormData !== "undefined" && options.body instanceof FormData) {
      bodyInit = options.body;
    } else {
      headers["Content-Type"] = "application/json";
      bodyInit = JSON.stringify(options.body);
    }
  }

  const targetUrl = url.pathname + url.search;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const timed = createTimedSignal(options?.signal, timeoutMs);
    let res: Response;
    try {
      res = await fetch(targetUrl, {
        method,
        headers,
        body: bodyInit,
        signal: timed.signal,
        credentials: "same-origin",
      });
    } catch (error) {
      const wasTimeout = timed.wasTimeout();
      const callerAborted = Boolean(options?.signal?.aborted);
      timed.cleanup();

      if (callerAborted) {
        return errEnvelope("ABORTED", "Request cancelled.");
      }
      if (wasTimeout) {
        if (attempt < maxRetries) {
          await waitMs(RETRY_BACKOFF_MS * (attempt + 1), options?.signal);
          continue;
        }
        return errEnvelope("TIMEOUT", "The request timed out. Please try again.");
      }
      if (attempt < maxRetries) {
        await waitMs(RETRY_BACKOFF_MS * (attempt + 1), options?.signal);
        continue;
      }
      return errEnvelope(
        "NETWORK_ERROR",
        error instanceof Error && error.message
          ? error.message
          : "Network request failed. Please check your connection."
      );
    }
    timed.cleanup();

    if (!res) {
      return errEnvelope("NETWORK_ERROR", "No response received from server.");
    }

    if (RETRYABLE_STATUSES.has(res.status) && attempt < maxRetries && !options?.signal?.aborted) {
      await waitMs(RETRY_BACKOFF_MS * (attempt + 1), options?.signal);
      continue;
    }

    if (res.status === 401 && typeof window !== "undefined") {
      const currentPath = window.location.pathname;
      if (currentPath !== "/login") {
        unauthorizedHandler?.(currentPath);
      }
    }

    const rawText = await res.text();
    if (!rawText.trim()) {
      return res.ok
        ? { success: true, data: null, error: null }
        : errEnvelope(`HTTP_${res.status}`, res.statusText || "Request failed");
    }

    try {
      const parsed = JSON.parse(rawText) as ApiEnvelope<TRes>;
      if (parsed && typeof parsed === "object" && "success" in parsed) {
        return parsed;
      }
      return res.ok
        ? { success: true, data: parsed as unknown as TRes, error: null }
        : errEnvelope(`HTTP_${res.status}`, res.statusText || "Request failed");
    } catch {
      return errEnvelope(
        `HTTP_${res.status}`,
        rawText.slice(0, 200) || res.statusText || "Invalid response from server"
      );
    }
  }

  return errEnvelope("NETWORK_ERROR", "Request failed after retries.");
}

export async function bffProxy<TRes = unknown, TReq = unknown>(
  domainPath: string,
  options?: BffRequestOptions<TReq>
): Promise<ApiEnvelope<TRes>> {
  const clean = domainPath.replace(/^\/+/, "");
  const method = (options?.method ?? "GET").toUpperCase() as HttpMethod;
  const result = await bffFetch<TRes, TReq>(`/api/bff/proxy/${clean}`, options);
  if (result.success && method !== "GET") {
    const prefix = clean.split("/")[0];
    if (prefix) {
      cacheInvalidator?.(prefix);
    }
  }
  return result;
}
