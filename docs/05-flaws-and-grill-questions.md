# 05 — System Flaws, Resolutions & Architectural Decision ("/grill") Guide

This document catalogs every concrete defect found in LODBOD (both resolved defects in `lodbod-web-nextjs` and remaining architectural trade-offs) followed by sharp **"/grill" architectural decision questions** that engineering leadership should settle before scaling the Rust backend in production.

---

## Part A: Concrete LODBOD Flaws & Resolutions

| # | Flaw / Risk | Legacy Root Cause | Resolution in `lodbod-web-nextjs` | Remaining Production Hardening |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Refresh stampede on every API call** | `isTokenExpired()` compared JWT `exp` (seconds) to `Date.now()` (ms); `FetchInterceptor` never awaited `isRefreshing` | Fixed `payload.exp * 1000 - 30_000 < Date.now()` in `src/core/auth/tokenRefresh.ts`; added bounded `refreshPromiseMap` single-flight | Move `refresh_lock:<sid>` to Redis when running >1 Next.js replica |
| **2** | **Fail-open RBAC** | `hasPermission()` returned `true` when `permissions` array was empty/undefined | Fixed in `src/core/auth/rbac.ts` to fail closed (`false`) on null user or empty permissions; enforced cookie check in `src/proxy.ts` | Enforce identical RBAC policy checks on every Rust Axum handler (UI checks are UX only) |
| **3** | **XSS-exposed `localStorage` tokens & >4 KB cookie risk** | `AuthStorage` wrote all JWTs to `localStorage`; 20+ components read it directly | Replaced with compact signed `sid` `HttpOnly` cookie (`<200 B`) + server-side `BoundedSessionStore` (`MAX_SESSIONS = 10_000`) | Back `SessionStore` with Redis before horizontal scaling |
| **4** | **20–60 HTTP requests & N+1 geo waterfall on dashboard mount** | 4x `auth/profile`, 2x `dashboard/shipper`, 20 sequential `reverse-geocode` calls, zero ref-data caching | Server `loadBootstrapData()` + `loadDashboardData()` + `reverseGeocodeBatch()` (`5-decimal` LRU) + `"use cache"` for 8 reference kinds | Pre-resolve pickup/delivery labels in Rust at order/trip write time |
| **5** | **Silent API error swallowing** | 60+ `catch (error) { Promise.reject(error); }` blocks missing `return` | Replaced with `ApiEnvelope<T>` (`okEnvelope` / `errEnvelope`) in `MockRestAdapter`, `LegacyRestAdapter`, `RustRestAdapter` | Standardize Rust error codes (`UNAUTHORIZED`, `VALIDATION_ERROR`, `ACCOUNT_BLOCKED`, etc.) |
| **6** | **Fragile `location.state` routes & duplicate route/menu keys** | `/register`, `/orders/history/:id`, `/edit/*-vehicle-contract` crashed on direct URL reload; duplicate `/vehicle-Checklist-report` & Sidebar keys `"16","25","31","46"` | Replaced with explicit searchParams (`?userType=`, `?bidRequestId=`, `?id=`) + fallback lookups + unique keys in `AppShell.tsx` | Keep URL-driven state for all deep-linkable workflows |
| **7** | **5 independent unauthenticated Socket.IO clients** | `LiveTracking`, `ShipmentTracking`, `AcceptedOrder`, `Vehicles/list`, `PointPurchaseModal` each opened raw sockets | Unified behind `UnifiedRealtimeClient` + `/api/bff/ws-info` issuing 120s signed `HS256` WS tickets | Validate WS tickets & room authorization in Rust Axum `/ws` |
| **8** | **Unbounded client Excel / CSS / dependency bloat** | 9 date libs, 4 map libs, unused `@redux-saga`, `inversify-sugar`, `lodash`, 21 global CSS files | Pruned dependencies; lazy client `import("xlsx")` with `<= 5 MB` / `<= 5,000` row guard; Tailwind v4 + CSS Modules + `ThemeRegistry.tsx` | Add server-side CSV/XLSX streaming export in Rust for >5,000-row admin reports |

---

## Part B: Actionable "/grill" Architectural Decision Questions

Use these questions in architecture reviews to lock down irreversible production choices before building or scaling the Rust backend.

### 1. BFF Pass-Through vs. Direct Browser-to-Rust API
- **Current Choice:** Next.js BFF (`/api/bff/*`) holds upstream JWTs inside `SessionStore` and proxies REST + multipart uploads (`/api/bff/proxy/[...path]`).
- **Grill Question:** *At >1,000 RPS or large concurrent media uploads (`/vehicle/upload/v2`), do we keep Next.js BFF in the data path for all requests, or offload large file uploads (direct presigned S3/MinIO URLs) and high-frequency read endpoints directly to the Rust/Envoy gateway while keeping Next.js strictly for SSR + auth cookie exchange?*
- **Decision Criteria:** Presigned S3/R2 uploads eliminate double-hop buffering in Node.js (`512 MB` RAM limit) while preserving `HttpOnly` session security.

### 2. In-Memory `BoundedSessionStore` vs. Redis Session Store
- **Current Choice:** Single-node `BoundedSessionStore` (`MAX_SESSIONS = 10_000`, sliding 7-day TTL) in `src/core/auth/session.ts`.
- **Grill Question:** *Are we deploying 1 Next.js container initially, or multiple replicas behind a load balancer? If multiple replicas (or rolling zero-downtime deploys) are required on day one, can we afford `sid` invalidation on container restart?*
- **Decision Criteria:** Any multi-replica or zero-downtime rolling deploy **requires** moving `SessionStore`, `refreshPromiseMap`, and `geoCache` to Redis immediately.

### 3. Real-Time Transport: Native WebSocket vs. SSE vs. Socket.IO
- **Current Choice:** `UnifiedRealtimeClient` supports `socket.io-client` for `legacy` and native `WebSocket` for `rust`, with mock fallback polling `vehicle/vehicle-locations` when `WS_URL` is unset.
- **Grill Question:** *Which client streams truly need bidirectional WebSockets (`device.location` telemetry), and which are unidirectional server-to-browser notifications (`payment.status`, `notification.created`) better served by HTTP/2 Server-Sent Events (SSE) or WS room multiplexing?*
- **Decision Criteria:** Keeping 1 multiplexed native WebSocket per tab in Rust Axum (with room subscriptions `fleet:all`, `trip:<id>`, `user:<id>`) minimizes connection overhead; SSE is a simpler fallback if corporate firewalls block WebSocket upgrades.

### 4. Bid Acceptance & Point Deduction Concurrency Locking
- **Context:** Shippers accept bids (`order/accept-bid/v2/:bidId`), Vehicle Owners purchase/spend points and vehicle subscriptions, and vehicles can be shifted mid-trip.
- **Grill Question:** *How will the Rust backend prevent race conditions when (a) two staff users click "Accept Bid" simultaneously, (b) a Vehicle Owner cancels/re-bids while payment callback arrives, or (c) a vehicle is double-booked across two concurrent bids?*
- **Decision Criteria:** Use PostgreSQL `SELECT ... FOR UPDATE` + explicit state-machine `WHERE status = 'PENDING'` guards + `UNIQUE` partial indexes on active vehicle trip assignments.

### 5. Self-Hosted Geo (`osm.lodbod.com` / Nominatim / OSRM) vs. Commercial Geo APIs
- **Context:** `OSM_REVERSE_GEOCODE_URL` defaults to `https://osm.lodbod.com/reverse`, with fallback `approximateNepalLocation()` in `src/core/cache/geoCache.ts` and `MAP_TILE_URL` defaulting to public OSM tiles.
- **Grill Question:** *Can `osm.lodbod.com` sustain 100+ RPS bursts and Nepal-wide autocomplete (`/device/auto-complete`, `/device/place`), and are we compliant with OpenStreetMap tile usage policies in commercial production?*
- **Decision Criteria:** Public `tile.openstreetmap.org` prohibits heavy commercial scraping/usage; budget either a self-hosted Protomaps/TileServer-GL + Nominatim/Photon/Valhalla cluster for Nepal or a commercial tile/geocoding SLA, backed by Redis `geoCache`.

### 6. Payment Webhook Idempotency & Reconciliation (ConnectIPS / NepalPay)
- **Context:** Browser return pages (`/point/payment-completed`, `/transaction-payment/payment-completed`, `/vehicle/subscription-plan/payment-completed`) verify `?TXNID=` / `?validationTraceId=` while `payment.status` WS events can arrive asynchronously.
- **Grill Question:** *What is the source of truth if the user closes the browser before the callback completes, or if both the browser return URL and server webhook call `payment/creditor/validation` concurrently?*
- **Decision Criteria:** Enforce `Idempotency-Key` / unique `validation_trace_id` in PostgreSQL, process ConnectIPS/NepalPay validation server-side in a transactional outbox, and run a 60-second reconciliation cron for `PENDING` payments.

### 7. Next.js 16 `cacheComponents` vs. Standard Dynamic SSR
- **Context:** `next.config.ts` enables `cacheComponents: true` and `partialPrefetching: true`, requiring `<Suspense>` around `PortalSessionBoundary` (`await connection()`) and `"use cache"` + `revalidateTag(tag, "max")` for reference data.
- **Grill Question:** *Do we keep `cacheComponents: true` for fast cached reference shells across 142 pages, or disable it if third-party Ant Design / dynamic route patterns introduce unexpected prerender bailouts during rapid feature iteration?*
- **Decision Criteria:** Verified passing cleanly on all 156 built routes in M6; keep enabled, and enforce `"use cache"` strictly on non-user-specific reference loaders (`referenceCache.ts`).

### 8. High-Frequency GPS Telemetry Storage & Retention
- **Context:** Continuous truck GPS pings (`POST vehicle/coords`, `device/location`) populate live tracking and `/GPS-report` / `/trip-report`.
- **Grill Question:** *At 500–5,000 active vehicles pinging every 5–10 seconds (~100–1,000 writes/sec, 8.6M–86M rows/day), how long must raw coordinates remain hot in PostgreSQL before downsampling or archiving?*
- **Decision Criteria:** Separate hot latest state (Redis `GEO` / `vehicle_last_location` table updated via upsert) from append-only history (TimescaleDB hypertable or monthly partitioned `vehicle_telemetry` with 30-day compression + 180-day S3 Parquet archive).
