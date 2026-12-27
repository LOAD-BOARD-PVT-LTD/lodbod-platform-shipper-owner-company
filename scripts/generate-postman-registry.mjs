import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const collectionPath = path.join(root, "Lodbod_Rust_API.postman_collection.json");
const outRegistryPath = path.join(root, "src", "core", "contracts", "postmanRegistry.ts");
const outRoutesPath = path.join(root, "src", "core", "contracts", "postmanRoutes.ts");

const col = JSON.parse(fs.readFileSync(collectionPath, "utf8"));
const baseUrlVar =
  (col.variable || []).find((v) => v.key === "baseUrl")?.value || "http://127.0.0.1:3100";

const seen = new Set();
const endpoints = [];

function normalizeSegment(seg) {
  if (seg.includes("{*") || seg === "*") return "*";
  if ((seg.startsWith("{{") && seg.endsWith("}}")) || seg.startsWith(":")) {
    return ":param";
  }
  return seg;
}

function extractQueryParams(urlObj) {
  if (!urlObj || typeof urlObj !== "object") return [];
  if (Array.isArray(urlObj.query)) {
    return [...new Set(urlObj.query.map((q) => String(q.key || "").trim()).filter(Boolean))];
  }
  if (typeof urlObj.raw === "string" && urlObj.raw.includes("?")) {
    const qs = urlObj.raw.split("?")[1] || "";
    const params = new URLSearchParams(qs);
    return [...new Set([...params.keys()].filter(Boolean))];
  }
  return [];
}

function extractPathParams(rawPathArr) {
  const params = [];
  for (const rawSeg of rawPathArr) {
    const s = String(rawSeg);
    if (s.startsWith("{{") && s.endsWith("}}")) {
      params.push(s.slice(2, -2).trim());
    } else if (s.startsWith(":")) {
      params.push(s.slice(1).trim());
    } else if (s.includes("{*")) {
      params.push("path");
    }
  }
  return params;
}

function toConstKey(method, pattern) {
  const cleaned = pattern
    .replace(/:param/g, "by_param")
    .replace(/\*/g, "wildcard")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
  return `${method}_${cleaned}`;
}

function walk(items, folderParts = []) {
  for (const item of items || []) {
    if (Array.isArray(item.item)) {
      walk(item.item, [...folderParts, item.name]);
      continue;
    }
    if (!item.request) continue;
    const method = String(item.request.method || "GET").toUpperCase();
    const rawPathArr =
      typeof item.request.url === "object" && Array.isArray(item.request.url.path)
        ? item.request.url.path
        : [];
    const normSegs = [];
    for (const rawSeg of rawPathArr) {
      const norm = normalizeSegment(String(rawSeg));
      normSegs.push(norm);
      if (norm === "*") break;
    }
    const patternRaw = normSegs.join("/");
    const pattern = patternRaw === "media/files/:param" ? "media/files/*" : patternRaw;
    const folder = folderParts.join(" / ");
    const isWebhook = pattern.startsWith("_webhooks/") || pattern === "_webhooks";
    const auth = item.request.auth?.type === "noauth" ? "noauth" : "bearer";
    const queryParams = extractQueryParams(item.request.url);
    const pathParams = extractPathParams(rawPathArr);
    const name = String(item.name || `${method} /${pattern}`);

    const key = `${method} ${pattern}`;
    if (seen.has(key)) continue;
    seen.add(key);
    endpoints.push({
      method,
      pattern,
      folder,
      isWebhook,
      auth,
      queryParams,
      pathParams,
      name,
    });
  }
}

walk(col.item);
endpoints.sort((a, b) => a.pattern.localeCompare(b.pattern) || a.method.localeCompare(b.method));

const topLevelSegments = [
  ...new Set(
    endpoints
      .filter((e) => !e.isWebhook)
      .map((e) => e.pattern.split("/")[0])
      .filter(Boolean)
  ),
].sort();

const registryLines = [
  "// AUTO-GENERATED from Lodbod_Rust_API.postman_collection.json.",
  "// Do not hand-edit — run `node scripts/generate-postman-registry.mjs` to regenerate.",
  "",
  'import type { HttpMethod } from "./api";',
  "",
  `export const POSTMAN_BASE_URL = ${JSON.stringify(baseUrlVar)};`,
  "",
  'export type PostmanAuthMode = "noauth" | "bearer";',
  "",
  "export interface PostmanEndpointEntry {",
  "  readonly method: HttpMethod;",
  "  readonly pattern: string;",
  "  readonly folder: string;",
  "  readonly isWebhook: boolean;",
  "  readonly auth: PostmanAuthMode;",
  "  readonly queryParams: readonly string[];",
  "}",
  "",
  `export const POSTMAN_TOP_LEVEL_SEGMENTS: readonly string[] = ${JSON.stringify(topLevelSegments)};`,
  "",
  `export const POSTMAN_ENDPOINTS: readonly PostmanEndpointEntry[] = [`,
  ...endpoints.map(
    (e) =>
      `  { method: ${JSON.stringify(e.method)}, pattern: ${JSON.stringify(e.pattern)}, folder: ${JSON.stringify(e.folder)}, isWebhook: ${e.isWebhook}, auth: ${JSON.stringify(e.auth)}, queryParams: ${JSON.stringify(e.queryParams)} },`
  ),
  "];",
  "",
  "const NON_WEBHOOK_BY_METHOD = new Map<string, string[][]>();",
  "const WEBHOOK_BY_METHOD = new Map<string, string[][]>();",
  "const PUBLIC_BY_METHOD = new Map<string, string[][]>();",
  "",
  "for (const entry of POSTMAN_ENDPOINTS) {",
  "  const target = entry.isWebhook ? WEBHOOK_BY_METHOD : NON_WEBHOOK_BY_METHOD;",
  "  let list = target.get(entry.method);",
  "  if (!list) {",
  "    list = [];",
  "    target.set(entry.method, list);",
  "  }",
  '  const segs = entry.pattern.split("/").filter(Boolean);',
  "  list.push(segs);",
  '  if (!entry.isWebhook && entry.auth === "noauth") {',
  "    let pubList = PUBLIC_BY_METHOD.get(entry.method);",
  "    if (!pubList) {",
  "      pubList = [];",
  "      PUBLIC_BY_METHOD.set(entry.method, pubList);",
  "    }",
  "    pubList.push(segs);",
  "  }",
  "}",
  "",
  "function matchesPattern(patternSegs: string[], pathSegs: string[]): boolean {",
  "  const last = patternSegs[patternSegs.length - 1];",
  '  if (last === "*") {',
  "    const prefixLen = patternSegs.length - 1;",
  "    if (pathSegs.length < prefixLen) return false;",
  "    for (let i = 0; i < prefixLen; i += 1) {",
  '      if (patternSegs[i] !== ":param" && patternSegs[i] !== pathSegs[i]) return false;',
  "    }",
  "    return true;",
  "  }",
  "  if (patternSegs.length !== pathSegs.length) return false;",
  "  for (let i = 0; i < patternSegs.length; i += 1) {",
  '    if (patternSegs[i] !== ":param" && patternSegs[i] !== pathSegs[i]) return false;',
  "  }",
  "  return true;",
  "}",
  "",
  "export function isAllowedPostmanEndpoint(",
  "  method: string,",
  "  rawPath: string,",
  "  options?: { allowWebhooks?: boolean }",
  "): boolean {",
  "  const upperMethod = method.toUpperCase();",
  "  const cleanPath = rawPath",
  '    .replace(/\\?.*$/, "")',
  '    .replace(/^\\/+/, "")',
  '    .replace(/\\/+$/, "");',
  "  if (!cleanPath) return false;",
  '  const pathSegs = cleanPath.split("/").filter(Boolean);',
  "  const regular = NON_WEBHOOK_BY_METHOD.get(upperMethod);",
  "  if (regular && regular.some((p) => matchesPattern(p, pathSegs))) return true;",
  "  if (options?.allowWebhooks) {",
  "    const webhooks = WEBHOOK_BY_METHOD.get(upperMethod);",
  "    if (webhooks && webhooks.some((p) => matchesPattern(p, pathSegs))) return true;",
  "  }",
  "  return false;",
  "}",
  "",
  "export function isPublicPostmanEndpoint(method: string, rawPath: string): boolean {",
  "  const upperMethod = method.toUpperCase();",
  "  const cleanPath = rawPath",
  '    .replace(/\\?.*$/, "")',
  '    .replace(/^\\/+/, "")',
  '    .replace(/\\/+$/, "");',
  "  if (!cleanPath) return false;",
  '  const pathSegs = cleanPath.split("/").filter(Boolean);',
  "  const pubList = PUBLIC_BY_METHOD.get(upperMethod);",
  "  return Boolean(pubList && pubList.some((p) => matchesPattern(p, pathSegs)));",
  "}",
  "",
];

fs.mkdirSync(path.dirname(outRegistryPath), { recursive: true });
fs.writeFileSync(outRegistryPath, registryLines.join("\n"), "utf8");

// Group into domain route catalogs matching Postman folders
const FOLDER_TO_EXPORT = [
  { prefix: "00 - ", exportName: "SYSTEM_ROUTES" },
  { prefix: "01 - ", exportName: "AUTH_ROUTES" },
  { prefix: "02 - ", exportName: "USER_ROLE_ROUTES" },
  { prefix: "03 - ", exportName: "ANALYTICS_ROUTES" },
  { prefix: "04 - ", exportName: "FLEET_VEHICLE_ROUTES" },
  { prefix: "05 - ", exportName: "FLEET_TRIP_ROUTES" },
  { prefix: "06 - ", exportName: "ORDER_ROUTES" },
  { prefix: "07 - ", exportName: "PAYMENT_RULE_PROMO_ROUTES" },
  { prefix: "08 - ", exportName: "NOTIFICATION_ROUTES" },
  { prefix: "09 - ", exportName: "ADMIN_CRON_ROUTES" },
  { prefix: "10 - ", exportName: "WEBHOOK_ROUTES" },
];

const grouped = new Map(FOLDER_TO_EXPORT.map((f) => [f.exportName, []]));
for (const e of endpoints) {
  const match = FOLDER_TO_EXPORT.find((f) => e.folder.startsWith(f.prefix));
  if (match) {
    grouped.get(match.exportName).push(e);
  }
}

const routeLines = [
  "// AUTO-GENERATED from Lodbod_Rust_API.postman_collection.json.",
  "// Do not hand-edit — run `node scripts/generate-postman-registry.mjs` to regenerate.",
  "",
  'import type { ApiEnvelope, HttpMethod } from "./api";',
  'import type { PostmanAuthMode } from "./postmanRegistry";',
  'import { bffProxy } from "@/features/shared/utils/bffClient";',
  "",
  "export interface PostmanRouteDescriptor {",
  "  readonly key: string;",
  "  readonly name: string;",
  "  readonly method: HttpMethod;",
  "  readonly pattern: string;",
  "  readonly folder: string;",
  "  readonly auth: PostmanAuthMode;",
  "  readonly isWebhook: boolean;",
  "  readonly pathParams: readonly string[];",
  "  readonly queryParams: readonly string[];",
  "}",
  "",
];

for (const { exportName } of FOLDER_TO_EXPORT) {
  const list = grouped.get(exportName) || [];
  const usedKeys = new Set();
  routeLines.push(`export const ${exportName}: readonly PostmanRouteDescriptor[] = [`);
  for (const e of list) {
    let key = toConstKey(e.method, e.pattern);
    if (usedKeys.has(key)) {
      let i = 2;
      while (usedKeys.has(`${key}_${i}`)) i += 1;
      key = `${key}_${i}`;
    }
    usedKeys.add(key);
    routeLines.push(
      `  { key: ${JSON.stringify(key)}, name: ${JSON.stringify(e.name)}, method: ${JSON.stringify(e.method)}, pattern: ${JSON.stringify(e.pattern)}, folder: ${JSON.stringify(e.folder)}, auth: ${JSON.stringify(e.auth)}, isWebhook: ${e.isWebhook}, pathParams: ${JSON.stringify(e.pathParams)}, queryParams: ${JSON.stringify(e.queryParams)} },`
    );
  }
  routeLines.push("];", "");
}

routeLines.push(
  "export const ALL_POSTMAN_ROUTES: readonly PostmanRouteDescriptor[] = [",
  ...FOLDER_TO_EXPORT.map((f) => `  ...${f.exportName},`),
  "];",
  "",
  "export function buildPostmanPath(",
  "  pattern: string,",
  "  params?: readonly (string | number)[] | Record<string, string | number>",
  "): string {",
  '  const segs = pattern.split("/").filter(Boolean);',
  "  let positionalIdx = 0;",
  "  const resolved = segs.map((seg) => {",
  '    if (seg === ":param") {',
  "      if (Array.isArray(params)) {",
  "        const val = params[positionalIdx];",
  "        positionalIdx += 1;",
  "        if (val === undefined) {",
  "          throw new Error(`Missing positional path param #${positionalIdx} for pattern ${pattern}`);",
  "        }",
  "        return encodeURIComponent(String(val));",
  "      }",
  '      if (params && !Array.isArray(params) && typeof params === "object") {',
  "        const named = params as Record<string, string | number>;",
  "        const keys = Object.keys(named);",
  "        const val = named[keys[positionalIdx]];",
  "        positionalIdx += 1;",
  "        if (val === undefined) {",
  "          throw new Error(`Missing named path param #${positionalIdx} for pattern ${pattern}`);",
  "        }",
  "        return encodeURIComponent(String(val));",
  "      }",
  "      throw new Error(`Missing path params for pattern ${pattern}`);",
  "    }",
  '    if (seg === "*") {',
  "      if (Array.isArray(params)) {",
  "        const rest = params.slice(positionalIdx).map((v) => String(v).replace(/^\\/+|\\/+$/g, \"\"));",
  '        return rest.join("/");',
  "      }",
  '      if (params && !Array.isArray(params) && typeof params === "object" && "path" in params) {',
  '        return String((params as Record<string, string | number>).path).replace(/^\\/+|\\/+$/g, "");',
  "      }",
  '      return "";',
  "    }",
  "    return seg;",
  "  });",
  '  return resolved.filter(Boolean).join("/");',
  "}",
  "",
  "export function invokePostmanRoute<TRes = unknown, TReq = unknown>(",
  "  route: Pick<PostmanRouteDescriptor, \"method\" | \"pattern\" | \"isWebhook\">,",
  "  options?: {",
  "    params?: readonly (string | number)[] | Record<string, string | number>;",
  "    query?: Record<string, string | number | boolean | undefined>;",
  "    body?: TReq;",
  "    signal?: AbortSignal;",
  "  }",
  "): Promise<ApiEnvelope<TRes>> {",
  "  if (route.isWebhook) {",
  "    throw new Error(`Webhook route ${route.method} /${route.pattern} cannot be invoked from the browser BFF proxy.`);",
  "  }",
  "  const resolvedPath = buildPostmanPath(route.pattern, options?.params);",
  "  return bffProxy<TRes, TReq>(resolvedPath, {",
  "    method: route.method,",
  "    query: options?.query,",
  "    body: options?.body,",
  "    signal: options?.signal,",
  "  });",
  "}",
  ""
);

fs.writeFileSync(outRoutesPath, routeLines.join("\n"), "utf8");
console.log(
  `Generated ${outRegistryPath} and ${outRoutesPath} with ${endpoints.length} unique Postman endpoints (baseUrl=${baseUrlVar}, topLevel=${topLevelSegments.length})`
);
