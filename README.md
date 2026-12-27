# LODBOD Web (`lodbod-web-nextjs`)

Next.js 16 App Router rewrite of the LODBOD freight, fleet, bidding, contract, and live-tracking platform — preserving full route and Ant Design visual parity while introducing a secure BFF session layer, zero-waterfall server hydration, and a `BACKEND_DRIVER=mock|legacy|rust` adapter architecture.

---

## Architecture Highlights

- **Framework & Runtime:** Next.js `^16.5.3` (`output: "standalone"`, `cacheComponents: true`, `partialPrefetching: true`), React `^19.2.0`, Ant Design `^5.29.3` (`@ant-design/nextjs-registry` + `@ant-design/v5-patch-for-react-19`), Tailwind CSS v4, Zustand `^5.0.0`.
- **156 App Router Routes:** 142 domain `page.tsx` routes (covering all 141 unique legacy non-wildcard paths plus `/login`) across 14 cohesive modules under `src/features/*`, plus 14 BFF/health Route Handlers under `src/app/api/*`, with `src/proxy.ts` handling auth rewrites/redirects.
- **Session & RBAC Security:** Compact HMAC-signed `HttpOnly` cookie (`lodbod_session`), bounded LRU `SessionStore` (`10,000` entries), single-flight JWT refresh (`exp * 1000`), and fail-closed `hasPermission()` in `src/core/auth/rbac.ts`.
- **Zero-Waterfall BFF:** `/api/bff/bootstrap` and `/api/bff/dashboard` aggregate startup data; `/api/bff/geo/reverse-batch` batches & caches coordinates (`5-decimal` LRU); `/api/bff/reference/[kind]` uses Next.js `"use cache"` + `revalidateTag(tag, "max")`; `/api/bff/proxy/[...path]` enforces an SSRF allowlist and streams multipart/binary payloads.
- **Rust-Ready Backend Abstraction:** Switch between `mock`, `legacy` (REST + Socket.IO), and `rust` (Axum REST `/api/v1` + native `/ws`) at runtime via `BACKEND_DRIVER`.

---

## Quick Start (Local Development)

1. **Configure environment:**
   ```bash
   cp .env.example .env
   ```
   Defaults run with `BACKEND_DRIVER=mock` so the full portal works locally with zero external dependencies.

2. **Install & run dev server:**
   ```bash
   npm install
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

### Demo Credentials (`BACKEND_DRIVER=mock`)
- **Platform Admin:** `admin@lodbod.test` / `Password123!`
- **Shipper:** `shipper@lodbod.test` / `Password123!`
- **Vehicle Owner:** `owner@lodbod.test` / `Password123!`

---

## Switching `BACKEND_DRIVER` (`mock` | `legacy` | `rust`)

`BACKEND_DRIVER` is evaluated at **runtime** on the server (`src/core/adapters/factory.ts`), so a single Docker build works across all environments:

| Mode | Required Env Vars | Transport |
| :--- | :--- | :--- |
| `mock` | `BACKEND_DRIVER=mock` | In-memory realistic LODBOD dataset + simulated telemetry |
| `legacy` | `BACKEND_DRIVER=legacy`, `LEGACY_API_BASE_URL`, `LEGACY_WS_BASE_URL` | `LegacyRestAdapter` + `socket.io-client` |
| `rust` | `BACKEND_DRIVER=rust`, `RUST_API_BASE_URL`, `RUST_WS_BASE_URL` | `RustRestAdapter` (`/api/v1/*`) + native `WebSocket` (`/ws?ticket=...`) |

---

## Scripts

| Script | Command | Purpose |
| :--- | :--- | :--- |
| `dev` | `npm run dev` | Start Next.js Turbopack dev server |
| `build` | `npm run build` | Production build (`output: "standalone"`) |
| `start` | `npm run start` | Start production Node server |
| `lint` | `npm run lint` | Run ESLint (`0` errors / `0` warnings) |
| `typecheck` | `npm run typecheck` | Run `tsc --noEmit` (`strict: true`) |
| `test:unit` | `npm run test:unit` | Run Vitest unit & contract suite (`tests/unit/*`) |
| `test:e2e` | `npm run test:e2e` | Run Playwright E2E, RBAC & timing checks (`tests/e2e/*`) |

### k6 Load Testing
```bash
# HTTP baseline (smoke, 100 RPS steady, 200 RPS spike)
k6 run -e BASE_URL=http://127.0.0.1:3000 tests/perf/k6-baseline.js

# WebSocket tracking baseline
k6 run -e BASE_URL=http://127.0.0.1:3000 tests/perf/k6-ws-tracking.js
```
See [`docs/06-k6-playwright-baseline-plan.md`](docs/06-k6-playwright-baseline-plan.md) for container/DB metric collectors (`tests/perf/collect-metrics.ps1` and `collect-metrics.sh`).

---

## Docker Quickstart

```bash
# Build and start lodbod-web on :3000 (defaults to BACKEND_DRIVER=mock)
docker compose up -d --build

# Healthcheck
curl http://127.0.0.1:3000/api/health
```
The multi-stage `Dockerfile` builds `.next/standalone` on `node:22-alpine`, runs as non-root `nextjs:nodejs`, and enforces a `512M` / `1.0` CPU envelope in `docker-compose.yml`.

---

## Documentation

1. [`docs/01-legacy-audit.md`](docs/01-legacy-audit.md) — Complete read-only audit of `Lodbod_web-prod` (routes, auth/RBAC bugs, bundle bloat, API/WS inventory, waterfalls).
2. [`docs/02-target-architecture.md`](docs/02-target-architecture.md) — Next.js 16 App Router, `src/proxy.ts`, Cache Components, BFF endpoints, compact `sid` sessions, Docker & multi-replica Redis scaling.
3. [`docs/03-rust-backend-guide.md`](docs/03-rust-backend-guide.md) — `BackendRestAdapter`, `ApiEnvelope<T>`, `RealtimeAdapter`, recommended Axum + PostGIS + Redis stack, strangler-fig migration, idempotency & outbox patterns.
4. [`docs/04-uber-indrive-benchmarks.md`](docs/04-uber-indrive-benchmarks.md) — Architectural benchmark comparing LODBOD against Uber and inDrive.
5. [`docs/05-flaws-and-grill-questions.md`](docs/05-flaws-and-grill-questions.md) — Concrete flaw resolutions and "/grill" architectural decision questions.
6. [`docs/06-k6-playwright-baseline-plan.md`](docs/06-k6-playwright-baseline-plan.md) — k6 & Playwright thresholds, measured M6 baselines, and execution runbooks.
