import { NextRequest, NextResponse } from "next/server";
import { getActiveBackendDriver, getRestAdapter } from "@/core/adapters/factory";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { hasPermission } from "@/core/auth/rbac";
import { errEnvelope, type ApiEnvelope, type HttpMethod } from "@/core/contracts/api";
import {
  isAllowedPostmanEndpoint,
  isPublicPostmanEndpoint,
  POSTMAN_BASE_URL,
} from "@/core/contracts/postmanRegistry";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_PREFIXES = [
  "auth/",
  "users/",
  "roles/",
  "order/",
  "vehicle/",
  "virtual-checkpoint/",
  "trip/",
  "device/",
  "dashboard/",
  "audit/",
  "notification/",
  "payment/",
  "subscription/",
  "promotion/",
  "content/",
  "rule/",
  "media/",
  "public/",
];

const EXACT_ALLOWED_PATHS = new Set([
  "users",
  "roles",
  "order",
  "vehicle",
  "virtual-checkpoint",
  "trip",
  "content",
  "notification",
  "payment",
  "healthz",
  "readyz",
  "metrics",
  "openapi.json",
]);

const TRANSITIONAL_PUBLIC_PATHS = new Set([
  "auth/agree-terms",
  "auth/user-tc-agree",
]);

function decodeIteratively(segment: string): string | null {
  let current = segment;
  for (let i = 0; i < 5; i += 1) {
    try {
      const next = decodeURIComponent(current);
      if (next === current) return current;
      current = next;
    } catch {
      return null;
    }
  }
  return current;
}

function normalizeAndValidatePath(rawSegments: string[] | undefined): string | null {
  if (!rawSegments || rawSegments.length === 0) return null;

  const decodedSegments: string[] = [];
  for (const rawSeg of rawSegments) {
    const decoded = decodeIteratively(rawSeg);
    if (decoded === null) return null;
    if (
      !decoded ||
      decoded === "." ||
      decoded === ".." ||
      decoded.includes("..") ||
      decoded.includes("/") ||
      decoded.includes("\\") ||
      decoded.includes("?") ||
      decoded.includes("#") ||
      decoded.includes(":") ||
      /[\x00-\x1f\x7f]/.test(decoded)
    ) {
      return null;
    }
    decodedSegments.push(decoded);
  }

  const cleanPath = decodedSegments.join("/").replace(/^\/+/, "").replace(/\/+$/, "");
  if (
    !cleanPath ||
    cleanPath.includes("..") ||
    cleanPath.includes("//") ||
    cleanPath.includes("://")
  ) {
    return null;
  }

  if (EXACT_ALLOWED_PATHS.has(cleanPath)) return cleanPath;
  if (ALLOWED_PREFIXES.some((prefix) => cleanPath.startsWith(prefix))) {
    return cleanPath;
  }
  return null;
}

function getUpstreamBaseUrl(driver: "legacy" | "rust"): string {
  if (driver === "rust") {
    return (process.env.RUST_API_BASE_URL || POSTMAN_BASE_URL).replace(
      /\/+$/,
      ""
    );
  }
  return (process.env.LEGACY_API_BASE_URL || "https://api.example.lodbod.com").replace(
    /\/+$/,
    ""
  );
}

async function readBoundedBytes(
  req: NextRequest,
  maxBytes: number
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false }> {
  const declaredLen = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    return { ok: false };
  }

  if (!req.body) {
    return { ok: true, bytes: new Uint8Array(0) };
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false };
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    combined.set(c, offset);
    offset += c.byteLength;
  }
  return { ok: true, bytes: combined };
}

function httpStatusFromEnvelope(res: ApiEnvelope<unknown>): number {
  if (res.success) return 200;
  const code = res.error?.code ?? "";
  if (code.startsWith("HTTP_")) {
    const parsed = Number(code.slice(5));
    if (Number.isFinite(parsed) && parsed >= 400 && parsed <= 599) {
      return parsed;
    }
  }
  switch (code) {
    case "UNAUTHORIZED":
    case "INVALID_CREDENTIALS":
      return 401;
    case "FORBIDDEN":
    case "FORBIDDEN_PATH":
    case "CONTRACT_VIOLATION":
      return 403;
    case "NOT_FOUND":
    case "USER_NOT_FOUND":
      return 404;
    case "PAYLOAD_TOO_LARGE":
      return 413;
    case "VALIDATION_ERROR":
      return 422;
    case "RATE_LIMITED":
      return 429;
    case "UPSTREAM_UNREACHABLE":
    case "UPSTREAM_ERROR":
      return 502;
    default:
      return 400;
  }
}

async function handleProxy(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const cleanPath = normalizeAndValidatePath(path);

  if (!cleanPath) {
    return NextResponse.json(
      errEnvelope("FORBIDDEN_PATH", "Requested path is not allowlisted for BFF proxy."),
      { status: 403 }
    );
  }

  const method = req.method as HttpMethod;
  if (!isAllowedPostmanEndpoint(method, cleanPath)) {
    return NextResponse.json(
      errEnvelope(
        "CONTRACT_VIOLATION",
        `Endpoint ${method} /${cleanPath} is not defined in Lodbod_Rust_API.postman_collection.json.`
      ),
      { status: 403 }
    );
  }

  const isPublic =
    isPublicPostmanEndpoint(method, cleanPath) ||
    TRANSITIONAL_PUBLIC_PATHS.has(cleanPath);
  const ctx = await getAuthenticatedBffContext();
  if (!isPublic && !ctx) {
    return NextResponse.json(
      errEnvelope("UNAUTHORIZED", "Authentication required"),
      { status: 401 }
    );
  }

  if (ctx) {
    if (cleanPath === "roles" || cleanPath.startsWith("roles/")) {
      const requiredRolePerms =
        method === "GET"
          ? ["role:list_all", "role:detail", "role:update"]
          : method === "POST"
          ? ["role:create"]
          : method === "PUT" || method === "PATCH"
          ? ["role:update", "role:assign_permission"]
          : method === "DELETE"
          ? ["role:delete"]
          : [];
      if (!hasPermission(ctx.session.profile, requiredRolePerms)) {
        return NextResponse.json(
          errEnvelope("FORBIDDEN", "Insufficient permissions to access role management."),
          { status: 403 }
        );
      }
    } else if (
      cleanPath === "users/new-user" ||
      cleanPath.startsWith("users/new-user/") ||
      cleanPath.startsWith("users/platform-admin")
    ) {
      const requiredUserPerms =
        method === "GET"
          ? ["user:list_all", "user:detail"]
          : method === "POST"
          ? ["user:create"]
          : method === "PUT" || method === "PATCH"
          ? ["user:update"]
          : method === "DELETE"
          ? ["user:delete"]
          : [];
      if (!hasPermission(ctx.session.profile, requiredUserPerms)) {
        return NextResponse.json(
          errEnvelope("FORBIDDEN", "Insufficient permissions to access user management."),
          { status: 403 }
        );
      }
    } else if (cleanPath === "audit/report" || cleanPath.startsWith("audit/report/")) {
      if (
        method !== "GET" ||
        !hasPermission(ctx.session.profile, [
          "audit_report:list_all",
          "audit_report:detail",
          "report:list_all",
        ])
      ) {
        return NextResponse.json(
          errEnvelope("FORBIDDEN", "Insufficient permissions to access audit reports."),
          { status: 403 }
        );
      }
    }
  }

  const driver = getActiveBackendDriver();
  const contentType = req.headers.get("content-type") ?? "";
  const isMultipart = contentType.toLowerCase().includes("multipart/form-data");
  const acceptHeader = req.headers.get("accept") ?? "";
  const wantsBinary =
    cleanPath.startsWith("media/images/") ||
    cleanPath.startsWith("media/files/") ||
    cleanPath.includes("proforma-invoice") ||
    acceptHeader.includes("application/pdf") ||
    acceptHeader.includes("application/octet-stream");

  let multipartBytes: Uint8Array | null = null;
  if (isMultipart && method !== "GET") {
    const bounded = await readBoundedBytes(req, MAX_UPLOAD_BYTES);
    if (!bounded.ok) {
      return NextResponse.json(
        errEnvelope("PAYLOAD_TOO_LARGE", "Upload exceeds maximum 5 MB size limit."),
        { status: 413 }
      );
    }
    multipartBytes = bounded.bytes;
  }

  if (driver !== "mock" && (isMultipart || wantsBinary)) {
    const upstreamUrl = new URL(`${getUpstreamBaseUrl(driver)}/${cleanPath}`);
    req.nextUrl.searchParams.forEach((v, k) => upstreamUrl.searchParams.set(k, v));

    const upstreamHeaders = new Headers();
    if (ctx?.accessToken) {
      upstreamHeaders.set("Authorization", `Bearer ${ctx.accessToken}`);
    }
    if (contentType) {
      upstreamHeaders.set("Content-Type", contentType);
    }
    if (acceptHeader) {
      upstreamHeaders.set("Accept", acceptHeader);
    }

    const init: RequestInit = {
      method,
      headers: upstreamHeaders,
      signal: AbortSignal.timeout(30_000),
    };
    if (method !== "GET") {
      if (multipartBytes) {
        init.body = new Blob([Buffer.from(multipartBytes)], { type: contentType });
      } else if (req.body) {
        init.body = req.body;
        (init as RequestInit & { duplex?: "half" }).duplex = "half";
      }
    }

    try {
      const upstreamRes = await fetch(upstreamUrl.toString(), init);
      const responseHeaders = new Headers();
      const upstreamCt = upstreamRes.headers.get("content-type");
      const upstreamCd = upstreamRes.headers.get("content-disposition");
      if (upstreamCt) responseHeaders.set("Content-Type", upstreamCt);
      if (upstreamCd) responseHeaders.set("Content-Disposition", upstreamCd);

      return new NextResponse(upstreamRes.body, {
        status: upstreamRes.status,
        headers: responseHeaders,
      });
    } catch (error) {
      return NextResponse.json(
        errEnvelope(
          "UPSTREAM_UNREACHABLE",
          error instanceof Error ? error.message : "Proxy stream error"
        ),
        { status: 502 }
      );
    }
  }

  const query: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((v, k) => {
    query[k] = v;
  });

  let body: unknown = undefined;
  if (method !== "GET") {
    if (isMultipart && multipartBytes) {
      const syntheticReq = new Request("http://localhost/upload", {
        method: "POST",
        headers: { "content-type": contentType },
        body: new Blob([Buffer.from(multipartBytes)], { type: contentType }),
      });
      const form = await syntheticReq.formData();
      const formObj: Record<string, unknown> = {};
      form.forEach((val, key) => {
        formObj[key] =
          typeof val === "string"
            ? val
            : { name: val.name, size: val.size, type: val.type };
      });
      body = formObj;
    } else if (contentType.toLowerCase().includes("application/json")) {
      body = await req.json().catch(() => undefined);
    }
  }

  const adapter = getRestAdapter();
  const res = await adapter.request(method, cleanPath, {
    query,
    body,
    ctx: ctx ? { accessToken: ctx.accessToken } : undefined,
  });

  return NextResponse.json(res, { status: httpStatusFromEnvelope(res) });
}

export const GET = handleProxy;
export const POST = handleProxy;
export const PUT = handleProxy;
export const PATCH = handleProxy;
export const DELETE = handleProxy;
