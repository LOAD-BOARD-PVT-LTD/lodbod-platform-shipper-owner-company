# 06 — k6 & Playwright Performance Baseline Plan

This document defines the verification methodology, pass/fail thresholds, **currently measured M6 baselines** (against `next start` with `BACKEND_DRIVER=mock`), and runbooks for executing `tests/e2e/*` and `tests/perf/*` under both `mock` and `rust` backend modes.

---

## 1. Pass / Fail Baseline Thresholds

| Metric / Gate | Pass Threshold | Scope / Mode | Measurement Source |
| :--- | :--- | :--- | :--- |
| **TypeScript & Lint** | `0` errors (`strict: true`), `0` lint warnings | Static | `npx tsc --noEmit`, `npm run lint` |
| **Production Build** | All routes built cleanly (`output: "standalone"`) | Build | `npm run build` |
| **Unit & Contract Suite** | 100% pass rate | `mock` + stubbed `legacy`/`rust` | `npx vitest run` |
| **E2E Functional & RBAC** | 0 `pageerror`, 0 `console.error`, 0 HTTP 5xx | `mock` (`next start` on `:3100`) | `npx playwright test` |
| **Login Latency (UI -> Dashboard)** | `< 2,000 ms` (p95) | Browser E2E + k6 `login_duration` | `tests/e2e/auth-rbac.spec.ts`, `tests/perf/k6-baseline.js` |
| **Page Load Latency** | `< 3,000 ms` (p95) | Browser E2E + k6 `page_load_duration` | `tests/e2e/routes-and-flows.spec.ts`, `tests/perf/k6-baseline.js` |
| **Steady Throughput** | `100 RPS` sustained (`constant-arrival-rate`) | Next.js BFF/SSR (`mock` or `rust`) | `tests/perf/k6-baseline.js` (`steady_100rps`) |
| **API Latency & Error Rate** | `http_req_duration p(95) < 500 ms`, `http_req_failed < 1%` | BFF + upstream | `tests/perf/k6-baseline.js` |
| **WebSocket Latency** | `ws_connecting p(95) < 500 ms`, `ws_frame_latency p(95) < 250 ms` | `rust` WS (or fallback snapshot in `mock`) | `tests/perf/k6-ws-tracking.js` |
| **Container CPU / RAM** | Peak CPU `< 70%`, Peak RAM `< 512 MB` | Docker `lodbod-web` | `tests/perf/collect-metrics.ps1` / `.sh` |
| **PostgreSQL Saturation & Query p95** | Pool saturation `< 75%`, query `p(95) < 50 ms` | `BACKEND_DRIVER=rust` | `collect-metrics.ps1 -Driver rust` (`pg_stat_activity`, `pg_stat_statements`) |

---

## 2. Currently Measured M6 Baselines (`BACKEND_DRIVER=mock`)

All static, build, unit, and Playwright checks below were executed and verified in Milestone M6 against the production Next.js server (`next start`):

### 2.1 Static, Build & Unit Results
- **TypeScript (`npx.cmd tsc --noEmit`):** **0 errors** (`strict: true`).
- **ESLint (`npm.cmd run lint`):** **0 errors, 0 warnings**.
- **Next.js Production Build (`npm.cmd run build`):**
  - **156 / 156** routes built (`142` App Router `page.tsx` routes + `14` API/BFF Route Handlers)
  - `cacheComponents: true`, `partialPrefetching: true`, `output: "standalone"`
  - **177** `.next/static/chunks/*.js` files totaling **5,789.6 KB raw** (largest single chunk: **402.0 KB**).
- **Vitest (`npx.cmd vitest run`):** **6 / 6** test files, **41 / 41** tests passed in **6.88 s**:
  - `tests/unit/adapters.test.ts` (`MockRestAdapter`, `LegacyRestAdapter`, `RustRestAdapter`, `UnifiedRealtimeClient`, `BoundedSessionStore`)
  - `tests/unit/tokenRefresh.test.ts` (`isTokenExpired` seconds-vs-ms boundary, 20-way single-flight refresh deduplication)
  - `tests/unit/rbac.test.ts` (fail-closed `hasPermission` & role helpers)
  - `tests/unit/geoCache.test.ts` (5-decimal key rounding, batch deduplication, 5,000-entry LRU eviction)
  - `tests/unit/nepaliDate.test.ts` (BS <-> AD round-trip conversion)
  - `tests/unit/proxyAndRouting.test.ts` (`src/proxy.ts` rewrite/redirect rules & `/api/bff/proxy/[...path]` SSRF allowlist)

### 2.2 Playwright E2E & Measured Latency (`npx.cmd playwright test`)
- **Result:** **11 / 11** tests passed in **19.0 s** (`0 pageerror`, `0 console.error`, `0` 5xx responses).
- **Measured Role Login + Dashboard Render Times (all well under `< 2,000 ms`, with `0 auth/refresh` and `0` client `auth/profile` calls, and `lodbod_session` cookie `< 200 bytes`):**
  - **Shipper** (`shipper@lodbod.test`): **192.1 ms**
  - **Vehicle Owner** (`owner@lodbod.test`): **220.3 ms**
  - **Platform Admin** (`admin@lodbod.test`): **196.5 ms**
- **Measured Route Crawl Load Times (`26 ms – 217 ms`, all well under `< 3,000 ms`):**
  - **3 Public routes** (`/verifyEmail`, `/register`, `/privacy-policy`)
  - **21 Representative Portal routes** (including mixed-case `/GPS-report`, `/vehicle-Checklist-report`, `/orders`, `/orders/create`, `/orders/create/csv`, `/order`, `/contract`, `/digital-contract`, `/edit/fixed-vehicle-contract`, `/vehicle`, `/trip`, `/live-tracking`, `/shipment-tracking`, `/tqms-pending-vehicle-all`, `/users`, `/roles`, `/subscriptions`, `/point-report`, `/promotions`, `/customized-notifications-shipper`, `/settings`)
- **Interactive E2E Flows Verified:**
  - `/register` Shipper <-> Vehicle Owner tab switching (`?userType=`)
  - `/orders/create` 3-step wizard progression (Materials -> Pickup & Delivery -> Vehicle Specifications)
  - `/live-tracking` Leaflet map canvas + Live Telemetry Panel

### 2.3 k6 Baseline Status
- The `k6` CLI is **not installed** in the current build environment, so live k6 load runs were not executed during M6.
- `tests/perf/k6-baseline.js`, `tests/perf/k6-ws-tracking.js`, `tests/perf/collect-metrics.ps1`, and `tests/perf/collect-metrics.sh` are fully implemented and lint-clean, ready for immediate execution in any environment with `k6` and Docker installed.

---

## 3. k6 Scenarios & Workload Distribution (`tests/perf/*`)

### 3.1 `tests/perf/k6-baseline.js`
Runs 3 sequential scenarios (`SCENARIO=all` or select individually via `-e SCENARIO=steady_100rps`):
1. `smoke`: `5 VUs` for `30s`
2. `steady_100rps`: `100 req/s` (`constant-arrival-rate`, `30–120 VUs`) for `2m`
3. `spike_200rps`: `200 req/s` (`constant-arrival-rate`, `60–250 VUs`) for `1m`

Traffic mix inside `mixedWorkload`:
- **5%** `POST /api/bff/auth/federate` + `POST /api/bff/auth/login` (`login_duration`)
- **15%** SSR HTML loads across `/`, `/orders`, `/live-tracking`, `/GPS-report`, `/vehicle` (`page_load_duration`)
- **15%** `GET /api/bff/bootstrap`
- **17%** `GET /api/bff/dashboard`
- **15%** `GET /api/bff/reference/vehicle-types`
- **18%** `GET /api/bff/proxy/order?page=1&limit=10`
- **15%** `POST /api/bff/geo/reverse-batch`

### 3.2 `tests/perf/k6-ws-tracking.js`
- Ramps to `50` concurrent VUs (`WS_VUS=50`), fetches a short-lived signed ticket from `GET /api/bff/ws-info`, and either connects to `WS_URL` (for `rust` native `/ws` `device.location` streams) or exercises `GET /api/bff/proxy/vehicle/vehicle-locations` in `mock` mode.

---

## 4. Execution Runbooks

### 4.1 Run Full Local Verification (Vitest + Production Build + Playwright)
```powershell
# 1. Typecheck, lint, unit tests, production build
npx.cmd tsc --noEmit
npm.cmd run lint
npx.cmd vitest run
npm.cmd run build

# 2. Playwright E2E + latency checks (starts next start on :3100 with BACKEND_DRIVER=mock)
npx.cmd playwright test
```

### 4.2 Run k6 + Docker / PostgreSQL Metrics Baseline (`mock` or `rust`)
```powershell
# Start self-hosted container (mock mode, or set BACKEND_DRIVER=rust in .env)
docker compose up -d --build

# Terminal 1: Collect Docker CPU/RAM (+ PostgreSQL pool & query p95 when -Driver rust)
./tests/perf/collect-metrics.ps1 -Driver mock -ContainerName lodbod-web -Samples 42 -IntervalSeconds 5

# Terminal 2: Run k6 HTTP baseline (100 RPS steady + 200 RPS spike)
k6 run -e BASE_URL=http://127.0.0.1:3000 tests/perf/k6-baseline.js

# Optional: Run k6 WebSocket tracking load test against Rust WS
k6 run -e BASE_URL=http://127.0.0.1:3000 -e WS_URL=ws://127.0.0.1:8080/ws tests/perf/k6-ws-tracking.js
```
On Linux/macOS CI runners, replace `collect-metrics.ps1` with:
```bash
./tests/perf/collect-metrics.sh --driver rust --container lodbod-web --pg-container lodbod-postgres --samples 42 --interval 5
```
