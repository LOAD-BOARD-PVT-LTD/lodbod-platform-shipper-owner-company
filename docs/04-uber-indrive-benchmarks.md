# 04 — LODBOD vs. Uber & inDrive: Architectural Benchmarks

LODBOD operates a **B2B/B2C freight bidding marketplace** (similar in marketplace mechanics to **inDrive**'s bid/counter-offer model, combined with **Uber Freight**-style fleet tracking, geofenced checkpoints, and enterprise contract dispatch). This document benchmarks LODBOD's legacy state and Next.js/Rust target architecture against industry patterns used by **Uber** and **inDrive**.

---

## 1. Executive Comparison Matrix

| Dimension | Legacy LODBOD (`Lodbod_web-prod`) | Target LODBOD (`lodbod-web-nextjs` + Rust) | inDrive Pattern | Uber Pattern |
| :--- | :--- | :--- | :--- | :--- |
| **Auth & Session** | `localStorage` JWTs; `exp < Date.now()` bug triggers `GET auth/refresh` before every request; fail-open `hasPermission()` | Compact `HttpOnly` signed `sid` cookie (`<200 B`) + bounded `SessionStore` + single-flight refresh (`exp * 1000`) + fail-closed RBAC | Short-lived OAuth/JWT + gateway token introspection + risk/device fingerprinting | Edge API gateway auth + short-lived access tokens + asymmetric mTLS/JWT between microservices |
| **Marketplace / Dispatch** | Client-side REST polling for orders & bids; multi-step wizard coupled to Redux slices; fragile `location.state` | Typed BFF + Rust transactional `SELECT FOR UPDATE` bid acceptance + native WS bid/order notifications | Real-time bid-offer stream (driver bids, shipper/rider accepts or counters) with optimistic UI + atomic lock on accept | Centralized algorithmic matching over H3 hexagonal cells + pre-computed ETAs + surge/dispatch state machine |
| **Real-Time Tracking & WS** | 5 independent unauthenticated Socket.IO connections across pages; copy-pasted clustering in 4 files | Single shared `UnifiedRealtimeClient` (`mock` / `legacy` / `rust` native `/ws` w/ 120s signed HS256 ticket) + shared `MapCanvas` clustering | Lightweight WebSocket/gRPC push scoped to active order/bid room | Hierarchical H3 spatial indexing + Redis/Kafka location ingestion + viewport/trip-scoped fan-out |
| **Caching & Geo Batching** | Zero cache headers; re-fetches divisions/vehicle types on every form; N+1 `POST device/reverse-geocode` & direct `osm.lodbod.com` calls | `"use cache"` + `cacheTag`/`revalidateTag` for 8 reference kinds; server-side `/api/bff/geo/reverse-batch` with `BoundedGeoCache` (`5-decimal`, 5k LRU, 24h TTL) | Edge-cached city/zone polygons + server-side POI/address resolution | Distributed Redis/Memcached geo-tile cache + internal Pelias/OSRM/TomTom routing & geocoding clusters |
| **BFF & Aggregation** | 20–60 HTTP requests on single dashboard mount (4x `auth/profile`, 2x `dashboard/shipper`, per-request `auth/refresh`) | 1 `/api/bff/bootstrap` + 1 `/api/bff/dashboard` (or RSC server hydration) with `Promise.all` & pre-resolved trip labels | Mobile/Web BFF per client surface aggregating feed + unread + active offer state | Domain GraphQL / BFF gateways (Edge -> Product BFF -> Domain gRPC) |
| **Bundle & Rendering** | CRA CSR SPA; 9 date libs (`moment` + `dayjs` + `date-fns` + 4 Nepali libs); 4 map libs; `inversify-sugar` + unused `@redux-saga`; 21 global CSS files | Next.js 16 App Router (`cacheComponents`, `partialPrefetching`, `standalone`); 2 date libs (`dayjs` + `nepali-date-converter`); dynamic `ssr:false` Leaflet/Chart.js/Quill; 177 chunks = `5,789.6 KB` raw (`402.0 KB` max chunk) | Lean native/React bundles + strict payload budgets + server-driven UI flags | Micro-frontends (Fusion.js/Next) + aggressive tree-shaking + CDN edge caching + Web Vitals SLOs |

---

## 2. Deep-Dive Comparisons

### 2.1 Auth, Token Hygiene & Edge Guards
- **Legacy LODBOD Failure Mode:** Storing JWTs in `localStorage` exposed credentials to any XSS vector, while comparing Unix-second `exp` against millisecond `Date.now()` triggered a `GET auth/refresh` stampede before every API call.
- **Uber / inDrive Standard:** Browsers never hold raw refresh tokens or long-lived bearer secrets directly when avoidable; edge gateways reject unauthenticated requests before hitting application code (`O(1)` HMAC/JWT verification).
- **LODBOD Target Alignment:** `src/proxy.ts` enforces session presence before `(portal)` rendering, `/api/bff/*` keeps upstream JWTs inside `BoundedSessionStore` (or Redis for multi-replica), `isTokenExpired` converts `exp * 1000`, and `refreshSessionTokensSingleFlight` coalesces parallel refreshes.

### 2.2 Dispatch & Real-Time Mechanics: inDrive Bid Stream vs. Uber H3 Geofencing
- **Why inDrive Is Closer for Freight Bidding:** Unlike Uber's fixed/algorithmic fare assignment, LODBOD Shippers post `OrderVehicleSpecificationDto` loads with an `offerPrice`, and Vehicle Owners submit competing `BidItemDto` quotes against `BidRequestDto` slots (`/orders`, `/orders/bid-requests/[id]`).
  - **Key Lesson from inDrive:** Bid acceptance (`order/accept-bid/v2/:bidId`) and vehicle-to-trip assignment must use **pessimistic row locking or optimistic version CAS** in the database so two concurrent clicks or double-taps cannot assign two vehicles to the same bid specification or double-charge commission/points.
- **Why Uber's Geo Architecture Applies to Fleet & Virtual Checkpoints:** LODBOD tracks active trucks across Nepal's highway corridors (Birgunj Dry Port, Narayanghat, Kalanki, Pokhara, Biratnagar) and evaluates virtual checkpoints (`/virtual-checkpoint`, `locationReach`).
  - **Key Lesson from Uber:** Broadcasting every vehicle coordinate to every connected admin/shipper does not scale past ~500 active trucks. In the Rust WS gateway, partition subscriptions by **viewport bounding box / H3 resolution-6 cell** (for Platform Admin) and **trip/order channel** (`trip:<id>`, `owner:<id>`) for Shippers and Vehicle Owners.

### 2.3 Caching & Geo Batching
- **Legacy LODBOD Failure Mode:** `OngoingTrips` and `TripDetailsList` fired N+1 `POST device/reverse-geocode` requests on mount, and 3 components hit `https://osm.lodbod.com/reverse` directly from the browser.
- **Target Fix Already Implemented:** `loadDashboardData()` (`src/core/auth/loadDashboard.ts`) and `POST /api/bff/geo/reverse-batch` (`src/core/cache/geoCache.ts`) deduplicate coordinates rounded to **5 decimal places** (`~1.1 m` resolution) and serve cache hits from a bounded `5,000`-entry, 24-hour LRU cache — turning 20 client waterfall requests into 0–1 batched server call.
- **Next Step in Rust:** Move `BoundedGeoCache` to Redis + PostGIS nearest-locality lookup / self-hosted Nominatim so highway coordinate labels resolve in `<5 ms` inside the VPC without public internet latency.

### 2.4 BFF & Payload Aggregation
- **Measured Improvement (M6 Playwright Baseline):**
  - Legacy dashboard mount: **20–60 HTTP requests** (including 4 duplicate `auth/profile` calls and per-request `auth/refresh`).
  - Target `lodbod-web-nextjs` login + dashboard render: **192.1 ms** (Shipper), **220.3 ms** (Vehicle Owner), **196.5 ms** (Platform Admin) with **0 `auth/refresh`** calls and **0 client `auth/profile`** calls (`PortalLayout` hydrates `loadBootstrapData()` server-side).

### 2.5 Bundle & Runtime Performance
- **Dependency Pruning:** Eliminated 7 redundant date libraries, 2 unused Google Maps packages, `inversify-sugar`, `@redux-saga/*`, `lodash`, `antd-style`, `react-icons`, `react-toastify`, `jszip`, `file-saver`, `i18n-js`, and hardcoded `firebase` client coupling.
- **Verified Production Build (`npm run build`):** 156/156 routes built (`cacheComponents: true`, `partialPrefetching: true`, `output: "standalone"`), 177 `.next/static/chunks/*.js` files totaling **5,789.6 KB raw** with largest single chunk **402.0 KB** (heavy `Leaflet`, `Chart.js`, `react-quill-new`, and `xlsx` chunks are isolated behind dynamic imports).
