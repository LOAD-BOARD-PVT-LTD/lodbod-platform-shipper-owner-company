import {
  errEnvelope,
  okEnvelope,
  type ApiEnvelope,
  type BackendRestAdapter,
  type HttpMethod,
  type RequestContext,
} from "@/core/contracts/api";
import { isAllowedPostmanEndpoint, POSTMAN_BASE_URL } from "@/core/contracts/postmanRegistry";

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

export class RustRestAdapter implements BackendRestAdapter {
  readonly driver = "rust" as const;

  private getBaseUrl(): string {
    return (process.env.RUST_API_BASE_URL || POSTMAN_BASE_URL).replace(/\/+$/, "");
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
    if (!isAllowedPostmanEndpoint(method, path)) {
      return errEnvelope(
        "CONTRACT_VIOLATION",
        `Endpoint ${method} /${path.replace(/^\/+/, "")} is not defined in Lodbod_Rust_API.postman_collection.json`
      );
    }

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

    if (options?.ctx?.accessToken && !headers.Authorization && !headers.authorization) {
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
        signal: options?.ctx?.signal ?? AbortSignal.timeout(10_000),
      });

      const rawText = await res.text();
      if (res.status === 204 || rawText.trim() === "") {
        return res.ok
          ? okEnvelope(null as unknown as TRes)
          : errEnvelope(`HTTP_${res.status}`, res.statusText || "Rust API error");
      }

      const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
      const isJsonLike =
        contentType.includes("application/json") ||
        contentType.includes("application/problem+json") ||
        contentType.includes("+json");

      if (!isJsonLike) {
        if (!res.ok) {
          const trimmed = rawText.trim();
          const isHtml = contentType.includes("text/html") || trimmed.startsWith("<");
          const msg =
            !isHtml && trimmed
              ? trimmed.slice(0, 300)
              : `Rust API error (${res.status}): ${res.statusText || "Non-JSON response"}`;
          return errEnvelope(`HTTP_${res.status}`, msg);
        }
        return okEnvelope(rawText as unknown as TRes);
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return res.ok
          ? okEnvelope(rawText as unknown as TRes)
          : errEnvelope(`HTTP_${res.status}`, "Malformed JSON error response from Rust API");
      }

      if (parsed === null || typeof parsed !== "object") {
        return res.ok
          ? okEnvelope(parsed as TRes)
          : errEnvelope(`HTTP_${res.status}`, res.statusText || "Rust API error");
      }

      const maybeEnv = parsed as Partial<Omit<ApiEnvelope<TRes>, "error">> & {
        error?: unknown;
        message?: string;
        detail?: string;
        title?: string;
      };

      if (typeof maybeEnv.success === "boolean" && "data" in maybeEnv) {
        if (maybeEnv.success === false || !res.ok) {
          const rawErr = maybeEnv.error;
          let code = res.status >= 400 ? `HTTP_${res.status}` : "RUST_ERROR";
          let fieldErrors: Record<string, string> | undefined;
          let errMessage: string | undefined;

          if (typeof rawErr === "string" && rawErr.trim()) {
            errMessage = rawErr;
          } else if (Array.isArray(rawErr)) {
            const joined = rawErr
              .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
              .join(", ");
            if (joined) errMessage = joined;
          } else if (rawErr && typeof rawErr === "object" && !Array.isArray(rawErr)) {
            const errObj = rawErr as Record<string, unknown>;
            if (res.status < 400 && typeof errObj.code === "string" && errObj.code.trim()) {
              code = errObj.code;
            }
            if (typeof errObj.message === "string" && errObj.message.trim()) {
              errMessage = errObj.message;
            }
            if (
              errObj.fieldErrors &&
              typeof errObj.fieldErrors === "object" &&
              !Array.isArray(errObj.fieldErrors)
            ) {
              const fe: Record<string, string> = {};
              for (const [k, v] of Object.entries(errObj.fieldErrors as Record<string, unknown>)) {
                if (typeof v === "string" || typeof v === "number") {
                  fe[k] = String(v);
                }
              }
              if (Object.keys(fe).length > 0) fieldErrors = fe;
            } else if (!("code" in errObj) && !("message" in errObj)) {
              const fe: Record<string, string> = {};
              for (const [k, v] of Object.entries(errObj)) {
                if (typeof v === "string" || typeof v === "number") {
                  fe[k] = String(v);
                }
              }
              if (Object.keys(fe).length > 0) {
                fieldErrors = fe;
                errMessage =
                  fe.username ||
                  fe.password ||
                  Object.values(fe).find((val) => val.trim().length > 0 && !/^\d+$/.test(val));
              }
            }
          }

          const finalMessage =
            errMessage ||
            maybeEnv.message ||
            maybeEnv.detail ||
            maybeEnv.title ||
            res.statusText ||
            "Rust API error";

          const retryAfterSeconds =
            rawErr &&
            typeof rawErr === "object" &&
            !Array.isArray(rawErr) &&
            typeof (rawErr as Record<string, unknown>).retryAfterSeconds === "number"
              ? ((rawErr as Record<string, unknown>).retryAfterSeconds as number)
              : undefined;

          return {
            success: false,
            data: null,
            error: {
              code,
              message: finalMessage,
              ...(fieldErrors ? { fieldErrors } : {}),
              ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
            },
            meta: maybeEnv.meta,
          };
        }
        return maybeEnv as ApiEnvelope<TRes>;
      }

      if (!res.ok) {
        return errEnvelope(
          `HTTP_${res.status}`,
          maybeEnv.detail || maybeEnv.message || maybeEnv.title || res.statusText || "Rust API error"
        );
      }

      if (
        "statusCode" in maybeEnv &&
        "data" in maybeEnv &&
        typeof (maybeEnv as { statusCode?: unknown }).statusCode === "number"
      ) {
        return okEnvelope((maybeEnv as { data: TRes }).data, maybeEnv.meta);
      }

      return okEnvelope(parsed as TRes);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Network error reaching Rust API";
      return errEnvelope("UPSTREAM_UNREACHABLE", message);
    }
  }
}
