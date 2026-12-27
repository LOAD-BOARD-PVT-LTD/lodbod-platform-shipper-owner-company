# 03 — Rust Backend Transformation Guide

This guide documents how `lodbod-web-nextjs` decouples the frontend from the legacy backend and provides the exact contracts, runtime switching, and strangler-fig migration steps to connect a production **Rust** backend.

---

## 1. Existing Frontend Abstraction Layer

All backend communication in `lodbod-web-nextjs` passes through two typed interfaces in `src/core/contracts/` and runtime driver selection in `src/core/adapters/factory.ts`.

### 1.1 `BackendRestAdapter` & `ApiEnvelope<T>` (`src/core/contracts/api.ts`)
```ts
export type BackendDriver = "mock" | "legacy" | "rust";

export interface ApiMeta {
  page?: number;
  limit?: number;
  total?: number;
  hasNextPage?: boolean;
  requestId?: string;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  fieldErrors?: Record<string, string>;
  retryAfterSeconds?: number;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T | null;
  error: ApiErrorPayload | null;
  meta?: ApiMeta;
}

export interface BackendRestAdapter {
  readonly driver: BackendDriver;
  request<TReq = unknown, TRes = unknown>(
    method: HttpMethod,
    path: string,
    options?: {
      query?: Record<string, string | number | boolean | undefined>;
      body?: TReq;
      ctx?: RequestContext;
      headers?: Record<string, string>;
      rawBody?: BodyInit;
    }
  ): Promise<ApiEnvelope<TRes>>;
}
```
- **`MockRestAdapter` (`src/core/adapters/mock/mockRestAdapter.ts`):** Deterministic in-memory dataset for local dev, Playwright E2E, Vitest, and BFF/SSR k6 benchmarking.
- **`LegacyRestAdapter` (`src/core/adapters/legacy/legacyRestAdapter.ts`):** Translates legacy `{ success, data, error, meta }` JSON responses into `ApiEnvelope<T>` (15s timeout).
- **`RustRestAdapter` (`src/core/adapters/rust/rustRestAdapter.ts`):** Sends JSON/query/Bearer/request-id headers directly to `RUST_API_BASE_URL` (default `http://lodbod-rust-api:8080/api/v1`) with a 10s `AbortSignal.timeout(10_000)` and expects `ApiEnvelope<T>` 1:1.

### 1.2 `RealtimeAdapter` (`src/core/contracts/realtime.ts` & `src/core/adapters/realtime/realtimeClient.ts`)
`UnifiedRealtimeClient` provides a single shared WebSocket client per browser tab:
- `driver === "mock"`: runs an internal 3.5s coordinate simulator (`startMockSimulator`).
- `driver === "legacy"`: dynamically imports `socket.io-client` and adapts `device_event` and `payment_status_update-<validationTraceId>` into typed events.
- `driver === "rust"`: opens a **native browser `WebSocket`** to `${RUST_WS_BASE_URL}?ticket=${encodeURIComponent(ticket)}` (issued by `GET /api/bff/ws-info` using HS256 `SESSION_COOKIE_SECRET` with 120s TTL) with automatic 3s reconnect on `onclose`.

Expected Rust WebSocket JSON frame format:
```json
{
  "event": "device.location" | "payment.status" | "notification.created",
  "payload": { ... }
}
```
Typed event payloads (`RealtimeEventMap`):
- `device.location`: `{ vehicleId, vehicleNumber, driverName?, latitude, longitude, speed, heading, tripId?, tripStatus?, locationReach?, timestamp }`
- `payment.status`: `{ validationTraceId, status: "PARSED" | "COMPLETED" | "FAILED" | "PENDING", message? }`
- `notification.created`: `{ notificationId, title, body, type: "order" | "trip" | "driver" | "vehicle" | "other", createdAt }`

### 1.3 Runtime Switching (`BACKEND_DRIVER=mock|legacy|rust`)
`getActiveBackendDriver()` in `src/core/adapters/factory.ts` reads `process.env.BACKEND_DRIVER` at request time:
```bash
# Mock mode (no external dependencies)
BACKEND_DRIVER=mock

# Legacy Node/Express + Socket.IO upstream
BACKEND_DRIVER=legacy
LEGACY_API_BASE_URL=https://api.example.lodbod.com
LEGACY_WS_BASE_URL=wss://api.example.lodbod.com

# Rust Axum + native WebSocket upstream
BACKEND_DRIVER=rust
RUST_API_BASE_URL=http://lodbod-rust-api:8080/api/v1
RUST_WS_BASE_URL=ws://lodbod-rust-api:8080/ws
```

---

## 2. Recommended Rust Production Stack

| Layer | Recommended Crate / Tech | Rationale |
| :--- | :--- | :--- |
| **HTTP + WS Framework** | `axum` (`0.7+`) + `tokio` + `tower` / `tower-http` | Ergonomic extractors, native WebSocket upgrade (`axum::extract::ws`), `TraceLayer`, rate limiting, compression, and zero-copy streaming for media uploads. |
| **Database & Geospatial** | `sqlx` (`postgres`, `rust_decimal`, `chrono`, `uuid`) + **PostgreSQL 16 + PostGIS** | Compile-time checked SQL queries, `NUMERIC` precision for freight/tax/commission math, `GEOGRAPHY(Point, 4326)` + GiST indexes for vehicle proximity & checkpoint geofencing. |
| **Telemetry / Time-Series** | PostgreSQL partitioned `vehicle_telemetry` table or **TimescaleDB** hypertable | High-frequency GPS pings (`POST vehicle/coords`, `device/location`) with automatic 30–90 day chunk retention/compression. |
| **Cache, Sessions & Pub/Sub** | `redis` (`deadpool-redis` / `fred`) | Distributed token revocation, reverse-geocode cache, geospatial `GEOADD` hot vehicle positions, and multi-pod WS pub/sub fan-out. |
| **Serialization & Validation** | `serde`, `serde_json`, `validator` | Exact camelCase JSON mapping matching `src/core/contracts/domain.ts` & `auth.ts`. |
| **Auth & WS Tickets** | `jsonwebtoken` + `argon2` | Verifies short-lived `HS256` WS tickets issued by Next.js `/api/bff/ws-info` (sharing `SESSION_COOKIE_SECRET` or migrating to asymmetric Ed25519) + JWT access/refresh tokens. |
| **Observability** | `tracing`, `tracing-subscriber`, `metrics-exporter-prometheus` | Propagates `X-Request-Id` from `RustRestAdapter` through SQLx spans and exposes `/metrics` for Prometheus + k6 correlation. |

---

## 3. Endpoint Contract Mapping (`lodbod-web-nextjs` -> Rust `/api/v1`)

`RustRestAdapter` prepends `RUST_API_BASE_URL` (e.g. `http://lodbod-rust-api:8080/api/v1`) to every path invoked by BFF routes and `/api/bff/proxy/[...path]`.

| Domain | Next.js BFF / Adapter Path | Rust Axum Route (`/api/v1/...`) | Contract Notes (`src/core/contracts/*`) |
| :--- | :--- | :--- | :--- |
| **Auth** | `POST auth/federate`, `POST auth/login`, `POST auth/verify-code`, `GET auth/refresh`, `GET auth/profile`, `PUT users/log-out` | `/api/v1/auth/*` | Returns `AuthSessionPayload` (`{ tokens: { accessToken, refreshToken, expiresInSeconds }, profile: UserProfile }`). JWT `exp` MUST be Unix **seconds**. |
| **Dashboards** | `GET dashboard/{shipper,vehicle-owner,platform-admin,staff}` | `/api/v1/dashboard/{role}` | Returns `DashboardSummaryDto` (KPIs, chart series, vehicle status breakdown, initial locations, ongoing trips with pre-resolved labels if available, recent orders, announcements). |
| **Reference Data** | `GET public/administrative-divisions`, `GET vehicle/{units,vehicle-types,vehicle-categories,plate-colors,policy-types,insurance-company,sthaniya}` | `/api/v1/public/administrative-divisions`, `/api/v1/vehicle/...` | Cached by Next.js `referenceCache.ts` (`"use cache"`). Rust service can emit `ETag` and trigger webhook `POST /api/bff/revalidate` on admin edits. |
| **Orders & Bids** | `GET/POST/PUT/DELETE order(/:id)`, `POST order/create`, `POST order/upload`, `GET order/bid-request*`, `GET order/bids`, `GET order/accept-bid/v2/:bidId`, `PUT order/cancel/:id`, `POST order/rebid` | `/api/v1/order/*` | Maps to `OrderDto`, `BidRequestDto`, `BidItemDto`, `PaginatedList` (`data: T[]`, `meta: { page, limit, total, hasNextPage }`). |
| **Fleet & TQMS** | `GET/POST/PUT/DELETE vehicle(/:id)`, `GET vehicle/vehicle-locations`, `POST vehicle/vehicle-approval`, `GET vehicle/tqms*`, `GET/POST/PUT trip(/:id)`, `POST trip/status/:id`, `GET/PUT trip/vehicle-change-request(/:id)`, `GET/POST/PUT/DELETE vehicle/virtual-checkpoint(/:id)` | `/api/v1/vehicle/*`, `/api/v1/trip/*` | Maps to `VehicleDto`, `VehicleLocationPoint`, `TripDto`, `VehicleShiftRequestDto`, `VirtualCheckpointDto`. |
| **Users & RBAC** | `GET/POST/PUT/DELETE users(/:id)`, `GET/POST/PUT/DELETE users/driver`, `GET users/shipper/list`, `GET auth/vehicle-owners(/v2\|/v3)`, `GET/POST/DELETE roles(/:id)`, `PUT roles/assign-permissions` | `/api/v1/users/*`, `/api/v1/roles/*` | Maps to `DriverDto`, `ShipperDto`, `VehicleOwnerDto`, `RoleDto`. |
| **Contracts & Billing** | `GET/POST order/{contract,digital-contract}`, `POST payment/{v2,v3,point}`, `GET payment/creditor/validation`, `GET subscription/subscription-plans`, `POST subscription/payment/v2`, `GET/PUT {order,subscription}/refund-request` | `/api/v1/order/contract*`, `/api/v1/payment/*`, `/api/v1/subscription/*` | Maps to `ContractDto`, `DigitalContractDto`, `SubscriptionPlanDto`, `PaymentTransactionDto`, `RefundRequestDto`. |
| **Media & Blobs** | `POST media/upload(/v2)`, `POST vehicle/upload(/v2)`, `POST order/upload-media`, `GET media/images/*`, `GET payment/proforma-invoice/:id` | `/api/v1/media/*`, `/api/v1/payment/proforma-invoice/:id` | Handled by `/api/bff/proxy/[...path]` raw `req.body` streaming (`duplex: "half"`) and binary `ReadableStream` pass-through. |
| **Realtime WS** | `ws://.../ws?ticket=<jwt>` | `/ws` (`axum::extract::ws`) | Verifies HS256 `ticket` (`sub`, `role`, `sid`, `exp`) and streams `{ event, payload }` JSON frames. |

---

## 4. Strangler-Fig Migration Phases

1. **Phase 0 — BFF & Adapter Cutover (Completed in `lodbod-web-nextjs`):** All browser traffic now hits Next.js `/api/bff/*` and `UnifiedRealtimeClient`. Legacy URLs and Socket.IO never appear in browser network traces when `BACKEND_DRIVER=rust`.
2. **Phase 1 — Read-Heavy Telemetry, Geo & Dashboards in Rust:**
   - Stand up Axum + Postgres/PostGIS + Redis ingesting GPS pings (`POST vehicle/coords`, `device/location`), serving `GET vehicle/vehicle-locations`, `GET dashboard/*`, and broadcasting `device.location` over native `/ws`.
   - Route read-heavy paths to Rust behind an internal Nginx/Envoy gateway while writes stay on legacy, or switch `BACKEND_DRIVER=rust` per environment once parity is complete.
3. **Phase 2 — Core Order/Bid Marketplace & Locking in Rust:**
   - Migrate `order/*`, `bid-request/*`, and `accept-bid` into Rust transactional handlers using row-level locking (`SELECT ... FOR UPDATE`) to eliminate double-acceptance race conditions.
4. **Phase 3 — Payments, Subscriptions, TQMS & Auth Cutover:**
   - Migrate ConnectIPS/NepalPay callbacks, point ledger, refund workflows, TQMS sync, and JWT issuance into Rust, then retire the legacy Node/Express API and Socket.IO server.

---

## 5. Idempotency & Outbox Pattern for Payments & Notifications

Nepali payment gateways (**ConnectIPS**, **NepalPay**, **eSewa**, **Khalti**) combine synchronous browser return callbacks (`/point/payment-completed`, `/transaction-payment/payment-completed`, `/vehicle/subscription-plan/payment-completed` with `?TXNID=` or `?validationTraceId=`) and asynchronous server-to-server webhooks or status polling.

To guarantee zero double-credits or lost payment completions in Rust:
1. **Idempotency Keys on Financial Mutations:**
   - Require `Idempotency-Key` (or unique `validation_trace_id` / `txn_id` constraint) on `POST payment/v2`, `POST payment/v3`, `POST payment/point`, `POST subscription/payment/v2`, and `GET/POST payment/creditor/validation`.
   - Store keys in PostgreSQL (`idempotency_keys(key PK, request_hash, response_status, response_body, created_at)`) inside the same DB transaction as the ledger/subscription update.
2. **Transactional Outbox for Realtime & Notifications:**
   - When a payment status transitions to `COMPLETED` or `FAILED`, insert a row into `outbox_events(id, aggregate_type, event_name, payload_json, published_at)` inside the **same ACID transaction** that updates `payments`, `vehicle_subscriptions`, or `user_points`.
   - A background Tokio worker (`SKIP LOCKED` polling or PostgreSQL `LISTEN/NOTIFY`) publishes outbox rows to Redis Pub/Sub -> Axum `/ws` (`payment.status` & `notification.created`) and external push/SMS providers, marking `published_at` only after delivery.
   - This eliminates the legacy failure mode where a payment succeeded in DB but Socket.IO missed the event or a duplicate callback double-credited points.
