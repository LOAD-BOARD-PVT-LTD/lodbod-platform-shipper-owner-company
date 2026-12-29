// AUTO-GENERATED from Lodbod_Rust_API.postman_collection.json.
// Do not hand-edit — run `node scripts/generate-postman-registry.mjs` to regenerate.

import type { HttpMethod } from "./api";

export const POSTMAN_BASE_URL = "http://127.0.0.1:3100";

export type PostmanAuthMode = "noauth" | "bearer";

export interface PostmanEndpointEntry {
  readonly method: HttpMethod;
  readonly pattern: string;
  readonly folder: string;
  readonly isWebhook: boolean;
  readonly auth: PostmanAuthMode;
  readonly queryParams: readonly string[];
}

export const POSTMAN_TOP_LEVEL_SEGMENTS: readonly string[] = ["audit","auth","content","dashboard","device","healthz","media","metrics","notification","openapi.json","order","payment","promotion","public","readyz","roles","rule","subscription","trip","users","vehicle","virtual-checkpoint"];

export const POSTMAN_ENDPOINTS: readonly PostmanEndpointEntry[] = [
  { method: "POST", pattern: "_webhooks/lodbod/fleet/assigned-vehicle", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "_webhooks/lodbod/fleet/check-point", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "_webhooks/lodbod/fleet/checkpoint", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "_webhooks/lodbod/fleet/checkpoint-vehicle", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "_webhooks/lodbod/fleet/checkpoint-vehicle/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "_webhooks/lodbod/fleet/checkpoint/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "_webhooks/lodbod/fleet/complete-queue", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "_webhooks/lodbod/fleet/insurance-company", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "_webhooks/lodbod/fleet/insurance-company/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "_webhooks/lodbod/fleet/insurance-policy-type", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "_webhooks/lodbod/fleet/insurance-policy-type/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "_webhooks/lodbod/fleet/save-queue", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "_webhooks/lodbod/fleet/trip", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "_webhooks/lodbod/fleet/trip/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "_webhooks/lodbod/fleet/type-card", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "_webhooks/lodbod/fleet/type-card/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "_webhooks/lodbod/fleet/vehicle", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "_webhooks/lodbod/fleet/vehicle", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "_webhooks/lodbod/fleet/vehicle-approval-rejection", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "_webhooks/lodbod/fleet/vehicle-category", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "_webhooks/lodbod/fleet/vehicle-category", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "_webhooks/lodbod/fleet/vehicle-category/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "_webhooks/lodbod/fleet/vehicle-category/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "_webhooks/lodbod/fleet/vehicle-status/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "_webhooks/lodbod/fleet/vehicle-type", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "_webhooks/lodbod/fleet/vehicle-type", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "_webhooks/lodbod/fleet/vehicle-type/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "_webhooks/lodbod/fleet/vehicle-type/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "_webhooks/lodbod/fleet/vehicle/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "_webhooks/lodbod/fleet/vehicle/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "_webhooks/lodbod/user/create", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "_webhooks/lodbod/user/driver/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "_webhooks/lodbod/user/drivers", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: ["startDate","endDate"] },
  { method: "POST", pattern: "_webhooks/lodbod/user/vehicle-owner", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "_webhooks/lodbod/user/vehicle-owner", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "_webhooks/lodbod/user/vehicle-owner/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "_webhooks/lodbod/user/vehicle-owners", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: ["startDate","endDate"] },
  { method: "GET", pattern: "_webhooks/lodbod/user/vehicle-owners/updated", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: ["startDate","endDate"] },
  { method: "GET", pattern: "_webhooks/order/locations/:param", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "_webhooks/order/open", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "_webhooks/order/shipment", folder: "10 - Webhooks (TQMS & Website)", isWebhook: true, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "audit/report", folder: "03 - Analytics & Audit", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "audit/report/:param", folder: "03 - Analytics & Audit", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "auth/agree-terms", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "auth/currentTQMSToken", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "auth/currentWebsiteToken", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "auth/federate", folder: "01 - Auth & Public", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "auth/hash", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "auth/login", folder: "01 - Auth & Public", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "PUT", pattern: "auth/login-method", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "auth/logout", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "auth/password", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "auth/password", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "auth/profile", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "auth/refresh", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "auth/reset-password", folder: "01 - Auth & Public", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "POST", pattern: "auth/send-code", folder: "01 - Auth & Public", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "POST", pattern: "auth/shipper-signup", folder: "01 - Auth & Public", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "auth/shippers", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "auth/shippers", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "auth/user-password", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "auth/user-tc-agree", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "auth/vehicle-owner", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "auth/vehicle-owner-signup", folder: "01 - Auth & Public", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "auth/vehicle-owners", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "auth/vehicle-owners", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "auth/vehicle-owners/list", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "auth/vehicle-owners/v2", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "auth/vehicle-owners/v3", folder: "01 - Auth & Public", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "auth/verify-code", folder: "01 - Auth & Public", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "POST", pattern: "auth/verify-email", folder: "01 - Auth & Public", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "POST", pattern: "auth/verify-reset-password", folder: "01 - Auth & Public", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "content", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "content", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "content/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "content/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "content/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "dashboard/driver", folder: "03 - Analytics & Audit", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "dashboard/platform-admin", folder: "03 - Analytics & Audit", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "dashboard/shipper", folder: "03 - Analytics & Audit", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "dashboard/staff", folder: "03 - Analytics & Audit", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "dashboard/vehicle-owner", folder: "03 - Analytics & Audit", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "device/administrative-divisions", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "device/all-devices", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "device/auto-complete", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "noauth", queryParams: ["input"] },
  { method: "POST", pattern: "device/device-location", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "device/deviceLocation/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "device/drivers", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "device/drivers/location", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "device/location", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "device/place", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["placeId"] },
  { method: "POST", pattern: "device/reverse-geocode", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "device/vehicle-owner", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "healthz", folder: "00 - System & Health", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "media/files/*", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "media/images/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "POST", pattern: "media/upload", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "media/upload/v2", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "metrics", folder: "00 - System & Health", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "notification", folder: "08 - Notifications", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "notification/message", folder: "08 - Notifications", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "notification/mobile-version", folder: "08 - Notifications", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "notification/remaining-sms", folder: "08 - Notifications", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "notification/seen/:param", folder: "08 - Notifications", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "notification/seen/all", folder: "08 - Notifications", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "notification/send", folder: "08 - Notifications", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "notification/tags", folder: "08 - Notifications", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "notification/v2", folder: "08 - Notifications", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "openapi.json", folder: "00 - System & Health", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "order", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "order", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "order/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "order/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "order/:param/specification", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/accept-bid/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "order/accept-bid/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/accept-bid/v2/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "order/accept-bid/v2/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/administrative-divisions", folder: "06 - Orders & Bidding", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "PUT", pattern: "order/allow-bid", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/applicable-policy/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/apply-estimated-fare", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "order/apply-estimated-fare", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/assign-vehicle/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/bid-history", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "order/bid-request", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/bid-request/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/bid-request/accepted", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "order/bid-request/cancel", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/bid-request/new", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/bid-request/rejected", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/bid-vehicles/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/bid-vehicles/v2/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/bidRequest/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/bidRequestDetails/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/bids", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "order/cancel/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/contract", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "order/contract", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "order/contract-acknowledge/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "order/contract-acknowledge/v2/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/contract/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "order/create", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/digital-contract", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "order/digital-contract", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/digital-contract/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/estimate-price", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "order/estimate-price", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "order/extend-expiry-time/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "order/identify-vehicle/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/location/delivery", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/location/pickup", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/matching-criteria", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "order/matching-criteria/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/media/images/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/paid-bid/cancel", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "order/paid-bid/cancel", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/paid-bid/cancel/v2", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "order/pendingAcknowledge/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "order/policy-history", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "order/rebid", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/refund-request", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "order/refund-request", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "order/refunds/review", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "order/region-distance", folder: "06 - Orders & Bidding", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "order/request/accepted", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/request/new", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/requestandorder", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: ["status","page","limit"] },
  { method: "POST", pattern: "order/reverse-geocode", folder: "06 - Orders & Bidding", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "order/shipper/calendar-report/v2", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/shipper/dispatch-report/v2", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/shipper/report/v2", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/shipper/user", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: ["orderNumber"] },
  { method: "PUT", pattern: "order/specification/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "order/specification/:param/approval-pending", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/transaction-policy", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "order/transaction-policy/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/units", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "order/upload", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "order/upload-media", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/vehicle-requests/v2/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/vehicle-specification/:param", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "order/vehicle-types", folder: "06 - Orders & Bidding", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "payment", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "payment/commission-report", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "payment/creditor/validation", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: ["TXNID","validationTraceId"] },
  { method: "POST", pattern: "payment/initiate-payment", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "payment/invoice-format", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "payment/payment-log", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "payment/payment-partner/:param", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "payment/payment-partner/status/:param", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "payment/payment-partners", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "payment/point", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "payment/point-refund-request", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "payment/point-refund-request/:param", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "payment/point-transaction", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "payment/point/:param", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "payment/proforma-invoice/:param", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "payment/refund-request", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "payment/refund-request/v2", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "payment/refundable-point", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "payment/refundable-point/v2", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "payment/subscription-plan-invoice", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "payment/tax-rate", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "payment/tax-rate", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "payment/temporary-upgrade-invoice", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "payment/transaction-detail/:param", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "payment/transaction-payment", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "payment/v2", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "payment/v3", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "promotion/applicable-promo-codes", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "promotion/applied-promo-codes", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "promotion/promo-code", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "promotion/promo-code", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "promotion/promo-code/:param", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "promotion/promo-code/:param", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "promotion/promo-detail", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "promotion/send-promo-code/:param", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "promotion/validate-promo-code", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "public/administrative-divisions", folder: "01 - Auth & Public", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "readyz", folder: "00 - System & Health", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "roles", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "roles", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "roles/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "roles/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "roles/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "roles/assign-permissions", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "roles/created", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "roles/permissions", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "rule/active", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "rule/distance-based", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "rule/distance-based", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "rule/distance-based", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "rule/distance-based", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "rule/distance-based/:param", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "rule/incremental-based", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "rule/incremental-based", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "rule/percentage-based", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "rule/percentage-based", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "rule/status", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "rule/status", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "rule/vehicle-type", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "rule/vehicle-type", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "rule/vehicle-type/:param", folder: "07 - Payments, Rules & Promotions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/applicable-policy/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/auto-downgrade-plan", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "subscription/cancel", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "subscription/cancel-subscription/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/downgrade-schedule-plan", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/downgrade-temporary-plan", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/expiry-reminder", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "subscription/expiry-reminder/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/notify-vehicle-owner", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/notify-vehicle-owner-grace", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "subscription/payment", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "subscription/payment-status", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "subscription/payment/v2", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "subscription/plan-feature/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/plan-features", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/plan-price", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "subscription/plan-price/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/plan-prices/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/plan/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "subscription/plan/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/policy-history", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "subscription/refund-request", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "subscription/refund-request", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/refund-request/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "subscription/refund/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/schedule-plan-update/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/subscription-plans", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/subscription-policy", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "subscription/subscription-policy/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "subscription/temporary-upgrade/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "subscription/temporary-upgrade/v2/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "subscription/vehicle-trend/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "trip", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "trip", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "trip/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "trip/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "trip/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "trip/:param/challan", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "trip/:param/status", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "trip/all", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "trip/bidRequest/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "trip/check-point", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "trip/completed-trip", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "trip/coords/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "trip/list", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "trip/material-checklist/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "trip/request/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "trip/shipment-track", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "trip/status/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "trip/trip-bid-request/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "trip/trip-route/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "trip/update-challan-document/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "trip/v2", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "trip/validate-route-generation", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "trip/vehicle-change-request", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "trip/vehicle-change-request/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "trip/vehicle-change-request/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "trip/vehicle-change/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "trip/vehicle-shift/:param", folder: "05 - Fleet: Trips & Subscriptions", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "users", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "users/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "users/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/account-approval", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "users/account-approval/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "users/additional-information/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "users/agree-terms", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/company-vehicle-owner-tqms", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/contract-history/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "users/contract-owner/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "users/contract-shipper/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "users/contract-shipper/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "users/contract/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/cooling-period", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "users/cooling-period/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/delete-requested", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "users/driver", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "users/driver/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/driver/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "users/driver/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/drivers", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/expire-contract-shipper", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/expire-contract-vehicle-owner", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "users/find-by-contact-numbers", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/findbytqmsid/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/get-platform-admin-ids", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/get-user/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/getAllPlatformAdmins", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/getVehicleOwner/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/hash", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/individual-vehicle-owner-tqms", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/license-expiration-notification", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "users/log-out", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "users/login-method", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/new-user", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "users/new-user", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "users/new-user/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "users/new-user/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "users/password", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "users/password", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "users/platform-admin", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "users/platform-admin/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/platform-admin/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "users/platform-admin/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/platform-admins", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/profile", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "users/profile", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/promotion-code", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: ["promotionFor"] },
  { method: "POST", pattern: "users/reject-deletion/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/reset-cooling-period/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "users/reset-cooling-period/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "users/reset-password", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/role/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "users/shipper-permission", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "users/shipper-signup", folder: "01 - Auth & Public", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "PUT", pattern: "users/shipper/:param/flags", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/shipper/list", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/shippers", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "users/shippers", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/skip-additional-info", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "users/tqms-hash", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/tqms-user", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "users/tqms-user", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "users/tqms/:param/review", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "users/trip-access", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "users/unique-contact-number", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "users/unique-email", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "users/validate-contact", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/vehicle-owner", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/vehicle-owner-contact-number", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/vehicle-owner-detail/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "users/vehicle-owner-signup", folder: "01 - Auth & Public", isWebhook: false, auth: "noauth", queryParams: [] },
  { method: "GET", pattern: "users/vehicle-owner-tqms-id/:param", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/vehicle-owners", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "users/vehicle-owners", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "users/vehicle-owners/list", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/vehicle-owners/v2", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "users/vehicle-owners/v3", folder: "02 - Users, Roles, Media & Content", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "vehicle", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "vehicle", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "vehicle/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "vehicle/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/:param/approval", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "vehicle/:param/documents", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/:param/driver", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/assign-driver", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/check-point-tqms", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/connect-ips-payment", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/contract-history/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "vehicle/contract-vehicle/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "vehicle/contract/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/coords", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/count-vehicle", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/document-expiry-day", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/document-expiry-day", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/driver/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/eligible-vehicle-status", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "vehicle/eligible-vehicle-status/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/expire-contract-vehicle", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/filter", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/get-driver/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/get-vehicle", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["vehicleId"] },
  { method: "GET", pattern: "vehicle/get-vehicle/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/insurance-company", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/insurance-company-tqms", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/insurance-policy-tqms", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/matching/status/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/media/images/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/owner-contact", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/owner-type", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/partial-search", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/plate-colors", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/policy-types", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/rejected-data", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "vehicle/send-document-expiration", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/shift-owner/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/shift-to-driver", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/speed-limit", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/speed-limit", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/sthaniya", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/tqms", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "vehicle/tqms-cron-vehicle", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "vehicle/tqms-delete/:param", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/tqms-fleet", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "vehicle/tqms-fleet/edit/:param", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/tqms-sthaniya", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "vehicle/tqms-update/:param", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/tqms-vehicle/:param", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/tqms/vehicle-lists", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "vehicle/tqms/vehicle/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "vehicle/transfer-ownership", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/type-card-tqms", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/unassign-driver", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "vehicle/unassign-vehicle", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "vehicle/unique-vehicle-number", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/unit", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/units", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/upload", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/upload/v2", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/vehicle-action/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/vehicle-approval", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "vehicle/vehicle-approval", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/vehicle-categories", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/vehicle-categories", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/vehicle-category-tqms", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "vehicle/vehicle-category/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/vehicle-category/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "vehicle/vehicle-category/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/vehicle-checklist-report", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "vehicle/vehicle-locations", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "vehicle/vehicle-log-history", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "GET", pattern: "vehicle/vehicle-log-history/v2", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "PUT", pattern: "vehicle/vehicle-status/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/vehicle-tqms", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/vehicle-type-tqms", folder: "09 - Admin & Cron Triggers", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "vehicle/vehicle-type/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/vehicle-type/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/vehicle-types", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: ["page","limit"] },
  { method: "POST", pattern: "vehicle/vehicle-types", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/vehicle-types/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "vehicle/vehicle-types/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/vehicleDetail/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "GET", pattern: "vehicle/virtual-checkpoint", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "vehicle/virtual-checkpoint", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "DELETE", pattern: "vehicle/virtual-checkpoint/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "PUT", pattern: "vehicle/virtual-checkpoint/:param", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
  { method: "POST", pattern: "virtual-checkpoint", folder: "04 - Fleet: Vehicles & Devices", isWebhook: false, auth: "bearer", queryParams: [] },
];

type SegBuckets = Map<string, string[][]>;

let indexed = false;
const NON_WEBHOOK_BUCKETS = new Map<string, SegBuckets>();
const WEBHOOK_BUCKETS = new Map<string, SegBuckets>();
const PUBLIC_BUCKETS = new Map<string, SegBuckets>();
const WILDCARD_KEY = "*";

function pushToBucket(root: Map<string, SegBuckets>, method: string, segs: string[]): void {
  let methodMap = root.get(method);
  if (!methodMap) {
    methodMap = new Map();
    root.set(method, methodMap);
  }
  const first = segs[0] ?? "";
  const bucketKey = first === ":param" || first === "*" ? WILDCARD_KEY : first;
  let list = methodMap.get(bucketKey);
  if (!list) {
    list = [];
    methodMap.set(bucketKey, list);
  }
  list.push(segs);
}

function ensureIndexes(): void {
  if (indexed) return;
  indexed = true;
  for (const entry of POSTMAN_ENDPOINTS) {
    const segs = entry.pattern.split("/").filter(Boolean);
    const target = entry.isWebhook ? WEBHOOK_BUCKETS : NON_WEBHOOK_BUCKETS;
    pushToBucket(target, entry.method, segs);
    if (!entry.isWebhook && entry.auth === "noauth") {
      pushToBucket(PUBLIC_BUCKETS, entry.method, segs);
    }
  }
}

function matchesInBuckets(
  root: Map<string, SegBuckets>,
  method: string,
  pathSegs: string[]
): boolean {
  const methodMap = root.get(method);
  if (!methodMap) return false;
  const first = pathSegs[0] ?? "";
  const exact = methodMap.get(first);
  if (exact && exact.some((p) => matchesPattern(p, pathSegs))) return true;
  const wild = methodMap.get(WILDCARD_KEY);
  return Boolean(wild && wild.some((p) => matchesPattern(p, pathSegs)));
}

function matchesPattern(patternSegs: string[], pathSegs: string[]): boolean {
  const last = patternSegs[patternSegs.length - 1];
  if (last === "*") {
    const prefixLen = patternSegs.length - 1;
    if (pathSegs.length < prefixLen) return false;
    for (let i = 0; i < prefixLen; i += 1) {
      if (patternSegs[i] !== ":param" && patternSegs[i] !== pathSegs[i]) return false;
    }
    return true;
  }
  if (patternSegs.length !== pathSegs.length) return false;
  for (let i = 0; i < patternSegs.length; i += 1) {
    if (patternSegs[i] !== ":param" && patternSegs[i] !== pathSegs[i]) return false;
  }
  return true;
}

export function isAllowedPostmanEndpoint(
  method: string,
  rawPath: string,
  options?: { allowWebhooks?: boolean }
): boolean {
  ensureIndexes();
  const upperMethod = method.toUpperCase();
  const cleanPath = rawPath
    .replace(/\?.*$/, "")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
  if (!cleanPath) return false;
  const pathSegs = cleanPath.split("/").filter(Boolean);
  if (matchesInBuckets(NON_WEBHOOK_BUCKETS, upperMethod, pathSegs)) return true;
  if (options?.allowWebhooks && matchesInBuckets(WEBHOOK_BUCKETS, upperMethod, pathSegs)) {
    return true;
  }
  return false;
}

export function isPublicPostmanEndpoint(method: string, rawPath: string): boolean {
  ensureIndexes();
  const upperMethod = method.toUpperCase();
  const cleanPath = rawPath
    .replace(/\?.*$/, "")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
  if (!cleanPath) return false;
  const pathSegs = cleanPath.split("/").filter(Boolean);
  return matchesInBuckets(PUBLIC_BUCKETS, upperMethod, pathSegs);
}
