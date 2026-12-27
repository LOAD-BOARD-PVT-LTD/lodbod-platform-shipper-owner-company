import {
  errEnvelope,
  okEnvelope,
  type ApiEnvelope,
  type BackendRestAdapter,
  type HttpMethod,
  type RequestContext,
} from "@/core/contracts/api";

function buildSafeUpstreamUrl(
  baseUrl: string,
  rawPath: string,
  query?: Record<string, string | number | boolean | undefined>
): URL {
  const cleanSegments = rawPath
    .replace(/^\/+/, "")
    .replace(/\/+$/, "")
    .split("/")
    .filter(Boolean);

  for (const seg of cleanSegments) {
    let decoded = seg;
    try {
      decoded = decodeURIComponent(seg);
    } catch {
      throw new Error(`Invalid path segment encoding: ${seg}`);
    }
    if (
      decoded === "." ||
      decoded === ".." ||
      decoded.includes("..") ||
      decoded.includes("?") ||
      decoded.includes("#") ||
      decoded.includes("\\") ||
      /[\x00-\x1f\x7f]/.test(decoded)
    ) {
      throw new Error(`Rejected unsafe path segment: ${seg}`);
    }
  }

  const url = new URL(`${baseUrl}/${cleanSegments.join("/")}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null) {
        url.searchParams.set(k, String(v));
      }
    }
  }
  return url;
}

export class LegacyRestAdapter implements BackendRestAdapter {
  readonly driver = "legacy" as const;

  private getBaseUrl(): string {
    return (process.env.LEGACY_API_BASE_URL || "https://api.example.lodbod.com").replace(/\/+$/, "");
  }

  async request<TReq = unknown, TRes = unknown>(
    method: HttpMethod,
    path: string,
    options?: {
      query?: Record<string, string | number | boolean | undefined>;
      body?: TReq;
      ctx?: RequestContext;
      headers?: Record<string, string>;
      rawBody?: BodyInit;
    }
  ): Promise<ApiEnvelope<TRes>> {
    let url: URL;
    try {
      url = buildSafeUpstreamUrl(this.getBaseUrl(), path, options?.query);
    } catch (error) {
      return errEnvelope(
        "VALIDATION_ERROR",
        error instanceof Error ? error.message : "Invalid request path"
      );
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
      ...options?.headers,
    };

    if (options?.ctx?.accessToken) {
      headers.Authorization = `Bearer ${options.ctx.accessToken}`;
    }
    if (options?.ctx?.requestId) {
      headers["X-Request-Id"] = options.ctx.requestId;
    }

    let bodyInit: BodyInit | undefined = options?.rawBody;
    if (!bodyInit && options?.body !== undefined && method !== "GET") {
      headers["Content-Type"] = "application/json";
      bodyInit = JSON.stringify(options.body);
    }

    try {
      const res = await fetch(url.toString(), {
        method,
        headers,
        body: bodyInit,
        signal: options?.ctx?.signal ?? AbortSignal.timeout(15_000),
      });

      const rawText = await res.text();
      if (res.status === 204 || rawText.trim() === "") {
        return res.ok
          ? okEnvelope(null as unknown as TRes)
          : errEnvelope(`HTTP_${res.status}`, res.statusText || "Upstream request failed");
      }

      const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
      const isJsonLike =
        contentType.includes("application/json") ||
        contentType.includes("application/problem+json") ||
        contentType.includes("+json");

      if (!isJsonLike) {
        if (!res.ok) {
          return errEnvelope(
            `HTTP_${res.status}`,
            `Upstream error (${res.status}): ${res.statusText || "Non-JSON response"}`
          );
        }
        return okEnvelope(rawText as unknown as TRes);
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return res.ok
          ? okEnvelope(rawText as unknown as TRes)
          : errEnvelope(`HTTP_${res.status}`, "Malformed JSON error response from legacy API");
      }

      if (parsed === null || typeof parsed !== "object") {
        return res.ok
          ? okEnvelope(parsed as TRes)
          : errEnvelope(`HTTP_${res.status}`, res.statusText || "Legacy backend error");
      }

      const json = parsed as {
        success?: boolean;
        data?: TRes;
        message?: string;
        detail?: string;
        title?: string;
        error?: { code?: string; message?: string } | Record<string, string> | string;
        meta?: ApiEnvelope<TRes>["meta"];
      };

      if (!res.ok || json.success === false) {
        const message =
          typeof json.error === "string"
            ? json.error
            : (json.error as { message?: string } | undefined)?.message ||
              json.detail ||
              json.message ||
              json.title ||
              res.statusText ||
              "Legacy backend returned an error";
        const fieldErrors =
          json.error && typeof json.error === "object" && !("message" in json.error)
            ? (json.error as Record<string, string>)
            : undefined;
        return errEnvelope(`HTTP_${res.status}`, message, fieldErrors);
      }

      const payload = json.data !== undefined ? json.data : (parsed as TRes);
      return okEnvelope(payload, json.meta);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Network error reaching legacy API";
      return errEnvelope("UPSTREAM_UNREACHABLE", message);
    }
  }
}
