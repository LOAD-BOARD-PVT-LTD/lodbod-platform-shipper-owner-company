import { errEnvelope, type ApiEnvelope, type HttpMethod } from "@/core/contracts/api";

let unauthorizedHandler: ((nextPath: string) => void) | null = null;

export function registerUnauthorizedHandler(
  handler: ((nextPath: string) => void) | null
): void {
  unauthorizedHandler = handler;
}

export async function bffFetch<TRes = unknown, TReq = unknown>(
  path: string,
  options?: {
    method?: HttpMethod;
    query?: Record<string, string | number | boolean | undefined>;
    body?: TReq;
    signal?: AbortSignal;
  }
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

  const method = options?.method ?? "GET";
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

  const res = await fetch(url.pathname + url.search, {
    method,
    headers,
    body: bodyInit,
    signal: options?.signal,
    credentials: "same-origin",
  });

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

export function bffProxy<TRes = unknown, TReq = unknown>(
  domainPath: string,
  options?: {
    method?: HttpMethod;
    query?: Record<string, string | number | boolean | undefined>;
    body?: TReq;
    signal?: AbortSignal;
  }
): Promise<ApiEnvelope<TRes>> {
  const clean = domainPath.replace(/^\/+/, "");
  return bffFetch<TRes, TReq>(`/api/bff/proxy/${clean}`, options);
}
