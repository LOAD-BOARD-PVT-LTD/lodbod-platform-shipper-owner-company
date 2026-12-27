# 02 — Target Architecture (`lodbod-web-nextjs`)

**Target Workspace:** `c:\Users\Asus\Desktop\Lodbod Web\lodbod-web-nextjs`  
**Runtime:** Self-hosted Node.js 22 (`node:22-alpine`), Next.js `^16.5.3` App Router (`output: "standalone"`), React `^19.2.0`, Ant Design `^5.29.3`, Tailwind CSS v4.

---

## 1. Architectural Goals

1. **100% Route & Visual Parity:** Preserve all legacy LODBOD routes (including exact mixed-case paths such as `/GPS-report`, `/vehicle-Checklist-report`, `/verifyEmail`) and exact Ant Design brand tokens (`#EA5A29` primary, `#f75d2d` secondary, `#1a9c46` success, `#dd283d` danger, `#f7f8f9` layout background, Inter font).
2. **Eliminate Client Waterfalls & Auth Bugs:** Move token storage to server-side sessions backed by a compact signed `HttpOnly` cookie, aggregate startup calls via BFF endpoints, batch and cache reverse-geocoding, and cache static reference lookups using Next.js 16 Cache Components.
3. **Domain-Cohesive Modularity:** Replace the legacy `src/user/` god-module and `inversify-sugar`/Redux boilerplate with 14 domain modules under `src/features/*`, Zustand state (`src/core/store/useAppStore.ts`), and typed REST/Realtime adapters (`src/core/contracts/*`, `src/core/adapters/*`).
4. **Zero-Rebuild Backend Switching:** Switch cleanly between `mock`, `legacy`, and `rust` backends via runtime container environment (`BACKEND_DRIVER=mock|legacy|rust`) without `NEXT_PUBLIC_*` build-time baking.

---

## 2. Directory Structure & Domain Boundaries

```text
lodbod-web-nextjs/
├── public/                         # Brand assets + Order_Template.csv + Order_Template_By_Admin.csv
├── src/
│   ├── proxy.ts                    # Next.js 16 request proxy (auth rewrite / redirect guard)
│   ├── app/
│   │   ├── layout.tsx              # Root layout (Inter font + ThemeRegistry)
│   │   ├── not-found.tsx           # Global 404
│   │   ├── error.tsx               # Global error boundary
│   │   ├── (public)/               # Unauthenticated routes (login, register, verify*, forgot/reset/setPassword, privacy-policy)
│   │   ├── (portal)/               # Authenticated layout (Suspense -> PortalSessionBoundary -> AppShell)
│   │   └── api/
│   │       ├── health/route.ts     # Docker healthcheck + active BACKEND_DRIVER
│   │       └── bff/                # BFF Route Handlers (auth, bootstrap, dashboard, geo, reference, proxy, ws-info)
│   ├── core/
│   │   ├── contracts/              # api.ts, auth.ts, domain.ts, realtime.ts
│   │   ├── adapters/               # factory.ts, mock/, legacy/, rust/, realtime/realtimeClient.ts
│   │   ├── auth/                   # session.ts, tokenRefresh.ts, rbac.ts, bffSessionHelper.ts, loadBootstrap.ts, loadDashboard.ts
│   │   ├── cache/                  # geoCache.ts, referenceCache.ts
│   │   ├── store/                  # useAppStore.ts (Zustand)
│   │   ├── theme/                  # ThemeRegistry.tsx (@ant-design/v5-patch-for-react-19), tokens.ts
│   │   └── i18n/                   # en.ts, t.ts
│   └── features/                   # 14 domain feature modules
│       ├── shared/                 # AppShell, PortalGateContext, DataTable, FilterDrawer, MapCanvas, NepaliDateInput, PrivacyPolicyView
│       ├── auth/                   # Login, Register (?userType=), OTP, Password setup/reset
│       ├── dashboard/              # PlatformAdmin, Shipper, VehicleOwner, Staff dashboards & charts
│       ├── orders/                 # 3-step Order Wizard, CSV/Table bulk upload, Bids, Order lists/details
│       ├── fleet/                  # Vehicles, Categories, Types, Trips, Shift Requests, Checkpoints, TQMS
│       ├── live-tracking/          # Fleet Live Tracking & Shipment Tracking (shared UnifiedRealtimeClient)
│       ├── contracts/              # Contracts, Digital Contracts (react-quill-new ssr:false), Fixed/Variable Vehicle Contracts
│       ├── billing-refunds/        # Subscriptions, PaymentCompleted, Points, Refunds, Commissions, Payment Reports
│       ├── promotions/             # Promo codes + Tutorial/Promotional Content
│       ├── notifications/          # Notifications Drawer + Custom Notification Composers
│       ├── users-roles/            # Platform Users/Staff, Roles & Permissions, Drivers, Shippers, Vehicle Owners
│       ├── reports/                # 16 Admin, Vehicle Owner, Shipper & Sync Reports + lazy client XLSX export
│       ├── profile/                # Profile, Profile Information, Onboarding Wizards
│       └── settings/               # Tabbed Settings Hub (Rules, Tax, Speed, Matching, Policies, FAQ, Support)
├── tests/                          # unit/ (Vitest), e2e/ (Playwright), perf/ (k6 + Docker/PG metric collectors)
├── docs/                           # Architecture, Audit, Rust Guide, Benchmarks, Decisions, Baseline Plan
├── Dockerfile
├── docker-compose.yml
└── next.config.ts
```

Across the App Router tree, `lodbod-web-nextjs` compiles **156 total routes** (**142 `page.tsx` routes** — covering all **141 unique legacy non-wildcard paths** plus `/login` — alongside **14 API/BFF Route Handlers**).

---

## 3. Request Routing (`src/proxy.ts`) & Next.js 16 Caching

### 3.1 `src/proxy.ts` Auth & Rewrite Proxy
Next.js 16 replaces legacy `middleware.ts` conventions with `src/proxy.ts` (`export function proxy(request: NextRequest)`):
- **Public Prefix Bypass:** `/_next/`, `/api/`, `/images/`, and static extensions (`.png`, `.csv`, `.json`, etc.) pass through immediately.
- **Root `/` Switch:**
  - Unauthenticated `GET /` -> `NextResponse.rewrite(new URL("/login", request.url))` (renders `(public)/login/page.tsx` while keeping browser URL at `/`).
  - Authenticated `GET /` -> renders `(portal)/page.tsx` (Role Dashboard).
- **Auth Page Guard:** Authenticated requests to `/login` or `/register` redirect (`307`) to `/`.
- **Portal Guard:** Unauthenticated requests to any non-public route redirect to `/login?next=<encodedPathnameAndSearch>`, preserving deep links across mixed-case paths like `/GPS-report` or `/orders?status=NEW`.

### 3.2 Cache Components, `partialPrefetching` & `"use cache"`
`next.config.ts` enables:
```ts
const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  reactStrictMode: true,
  images: { unoptimized: true },
  poweredByHeader: false,
};
```
- **Portal `<Suspense>` Boundary (`src/app/(portal)/layout.tsx`):** Because `cacheComponents: true` separates static shells from dynamic request-time data, `PortalLayout` wraps `PortalSessionBoundary` (which calls `await connection()` and `loadBootstrapData()`) inside `<Suspense fallback={<PortalLoading />}>`.
- **Reference Data Caching (`src/core/cache/referenceCache.ts`):** `getCachedReferenceData(kind)` marks reference lookups (`divisions`, `units`, `vehicle-types`, `vehicle-categories`, `plate-colors`, `policy-types`, `insurance-companies`, `sthaniya`) with `"use cache"`, `cacheLife("hours")`, and `cacheTag("ref:all", referenceTagFor(kind))`.
- **Tag Invalidation (`src/app/api/bff/revalidate/route.ts`):** Admin reference mutations invalidate tags via Next.js 16's two-argument `revalidateTag(parsed.data.tag, "max")`.

### 3.3 `AppShell` & `PortalGateContext` Extension Slots
`src/features/shared/components/PortalGateContext.tsx` decouples shared shell layout from domain-specific gates (`cancellationBanner`, `digitalContractBanner`, `blockedAccountGate`, `approvalPendingGate`, `digitalContractModal`, `hideSidebar`) so `features/auth`, `features/profile`, and `features/contracts` register gates dynamically without circular dependencies into `features/shared`.

---

## 4. BFF Endpoints & Session Security

### 4.1 Compact `sid` HttpOnly Cookie + Bounded `SessionStore`
In `src/core/auth/session.ts`:
- Full `UserProfile`, `permissions[]`, and upstream JWTs are **never** serialized into browser cookies (preventing both XSS token theft and `>4 KB` cookie truncation).
- The `lodbod_session` cookie stores only `<24-byte-base64url-sid>.<HMAC-SHA256-signature>` (verified with `timingSafeEqual`, ~78–110 bytes total, well under 200 bytes).
- Server-side `BoundedSessionStore` stores `{ sid, userId, roleCode, tokens, profile, createdAt, lastAccessedAt, expiresAt }` with `MAX_SESSIONS = 10_000`, sliding 7-day TTL, and LRU eviction.
- `getAuthenticatedBffContext()` (`src/core/auth/bffSessionHelper.ts`) checks `isTokenExpired(accessToken)` using `payload.exp * 1000 - 30_000 < Date.now()` and deduplicates concurrent upstream refreshes via `refreshSessionTokensSingleFlight` (`MAX_INFLIGHT_REFRESHES = 10_000`, cleaned in `finally`).
- `hasPermission()` (`src/core/auth/rbac.ts`) fails closed (`false`) whenever `userProfile`, `userProfile.user`, or `permissions` is null/empty.

### 4.2 BFF Route Surface (`src/app/api/bff/*`)

| Endpoint | Responsibility | Key Optimization / Security Control |
| :--- | :--- | :--- |
| `POST /api/bff/auth/federate` | Resolves login method (`PASSWORD` vs `OTP`) & cancellation/block status | Zod validation + driver-agnostic adapter call. |
| `POST /api/bff/auth/login` | Exchanges credentials for tokens + profile, creates `sid` session | Sets `HttpOnly; SameSite=Lax` compact cookie; returns profile only. |
| `POST /api/bff/auth/verify-otp` | Verifies OTP and creates `sid` session | Same compact cookie contract as password login. |
| `POST /api/bff/auth/refresh` | Explicit single-flight token refresh | Protected by `refreshPromiseMap` deduplication. |
| `GET /api/bff/auth/session` | Returns current authenticated user summary | Returns `401` if cookie/session missing or expired. |
| `POST /api/bff/auth/logout` | Clears `SessionStore` entry & deletes cookie | Prevents stale session reuse. |
| `GET /api/bff/bootstrap` | Aggregates `auth/profile` + `notification/v2` + pending vehicle count + `runtimeConfig` | Replaces 4–5 duplicate client calls with 1 server `Promise.all` call. |
| `GET /api/bff/dashboard` | Aggregates role dashboard + batch reverse-geocoded ongoing trips | Replaces 10–30 client requests + N+1 geo calls with 1 aggregated response. |
| `POST /api/bff/geo/reverse-batch` | Batch reverse-geocoding (max 100 coords) | Deduplicates by `5-decimal` key (`~1.1 m` precision) against `BoundedGeoCache` (`maxSize: 5_000`, 24h TTL). |
| `GET /api/bff/reference/[kind]` | Cached reference data (`divisions`, `units`, `vehicle-types`, etc.) | Backed by `"use cache"` + `cacheLife("hours")` + `cacheTag`. |
| `POST /api/bff/revalidate` | Invalidates reference cache tag | Authenticated + `revalidateTag(tag, "max")`. |
| `GET /api/bff/ws-info` | Issues 120s HMAC-HS256 signed WS ticket + `wsUrl` + `backendDriver` | Keeps upstream WS secrets & topology off the client bundle. |
| `/api/bff/proxy/[...path]` | Authenticated REST, multipart upload & binary blob proxy | Strict prefix/exact path allowlist (`ALLOWED_PREFIXES` + `PUBLIC_ALLOWLIST`), blocks `..` and `://` SSRF, streams `multipart/form-data` & PDF/image blobs directly when `driver !== "mock"`. |

---

## 5. Self-Hosted Docker & Multi-Replica Scaling Path

### 5.1 Current Single-Container Deployment (`Dockerfile` + `docker-compose.yml`)
- **Multi-Stage `Dockerfile` (`node:22-alpine`):**
  1. `deps`: `npm ci --no-audit --no-fund`
  2. `builder`: `npm run build` (`NEXT_TELEMETRY_DISABLED=1`) producing `.next/standalone`
  3. `runner`: runs as non-root `nextjs:nodejs` (`uid/gid 1001`) exposing port `3000`, copying `public/`, `.next/standalone/`, and `.next/static/`, with `HEALTHCHECK` against `http://127.0.0.1:3000/api/health`.
- **`docker-compose.yml` Resource Envelope:**
  - `cpus: "1.0"`, `memory: 512M`
  - Runtime `BACKEND_DRIVER`, `RUST_API_BASE_URL`, `RUST_WS_BASE_URL`, `LEGACY_API_BASE_URL`, `OSM_REVERSE_GEOCODE_URL`, `MAP_TILE_URL`, `SESSION_COOKIE_SECRET` injected via container environment.

### 5.2 Multi-Replica Horizontal Scaling Path (Redis-Backed)
Currently, `BoundedSessionStore`, `refreshPromiseMap`, `BoundedGeoCache`, and Next.js default incremental cache live inside the Node.js worker process (`globalThis`). When scaling `lodbod-web` beyond 1 replica behind Nginx/HAProxy/ALB:
1. **Shared Session Store:** Swap `BoundedSessionStore` in `src/core/auth/session.ts` for a Redis-backed adapter (`SET sid <json> EX 604800`) so any replica validates any `lodbod_session` cookie without sticky sessions.
2. **Distributed Refresh Lock:** Coordinate token refresh across replicas via Redis `SETNX` / short lock key (`refresh_lock:<sid>`, TTL 10s) so concurrent requests hitting different pods do not double-refresh rotating refresh tokens.
3. **Shared Geo & Reference Cache:** Back `geoCache` with Redis (`HSET` / `SETEX 86400`) and replace in-memory Next.js cache handler with a shared Redis cache handler (`cacheHandler`) so `revalidateTag(tag, "max")` propagates across all pods.
4. **Stateless WS Fan-Out:** Keep WebSocket connections terminated at the Rust Axum gateway (not Next.js), backed by Redis Pub/Sub or NATS for multi-pod location/payment broadcast.
