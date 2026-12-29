import { cache } from "react";
import { getActiveBackendDriver, getRestAdapter } from "@/core/adapters/factory";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { normalizeUserProfile } from "@/core/auth/normalizeAuth";
import { sessionStore } from "@/core/auth/session";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import type { BootstrapPayload, UserProfile } from "@/core/contracts/auth";
import type { VehicleDto } from "@/core/contracts/domain";

function buildRuntimeConfig(driver: ReturnType<typeof getActiveBackendDriver>) {
  const wsUrl =
    driver === "rust"
      ? process.env.RUST_WS_BASE_URL || "ws://127.0.0.1:3100/ws"
      : driver === "legacy"
      ? process.env.LEGACY_WS_BASE_URL || ""
      : "";

  return {
    backendDriver: driver,
    wsUrl,
    tileUrl:
      process.env.MAP_TILE_URL ||
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    maxUploadFiles: Math.max(1, Number(process.env.MAX_UPLOAD_FILES ?? 10)),
  };
}

export const loadFastBootstrapData = cache(async (): Promise<BootstrapPayload | null> => {
  const ctx = await getAuthenticatedBffContext();
  if (!ctx) return null;

  const driver = getActiveBackendDriver();
  return {
    userProfile: ctx.session.profile,
    unreadNotifications: 0,
    pendingVehicleCount: 0,
    runtimeConfig: buildRuntimeConfig(driver),
  };
});

export const loadBootstrapData = cache(async (): Promise<BootstrapPayload | null> => {
  const ctx = await getAuthenticatedBffContext();
  if (!ctx) return null;

  const adapter = getRestAdapter();
  const driver = getActiveBackendDriver();

  const [profileRes, notifRes, pendingVehRes] = await Promise.all([
    adapter.request<undefined, unknown>("GET", "auth/profile", {
      ctx: { accessToken: ctx.accessToken },
    }),
    adapter.request<undefined, unknown>(
      "GET",
      "notification/v2",
      {
        query: { page: 1, limit: 10 },
        ctx: { accessToken: ctx.accessToken },
      }
    ),
    adapter.request<undefined, unknown>("GET", "vehicle", {
      query: { status: "PENDING", page: 1, limit: 50 },
      ctx: { accessToken: ctx.accessToken },
    }),
  ]);

  const normalizedProfile: UserProfile | null =
    profileRes.success && profileRes.data
      ? normalizeUserProfile(profileRes.data, ctx.session.tokens)
      : null;
  const userProfile = normalizedProfile ?? ctx.session.profile;
  if (normalizedProfile) {
    sessionStore.updateProfile(ctx.session.sid, normalizedProfile);
  }

  let unreadNotifications = 0;
  if (notifRes.success && notifRes.data) {
    const rawNotif = notifRes.data as Record<string, unknown>;
    const list = unwrapList<Record<string, unknown>>(notifRes.data, ["items", "notifications", "data"]);
    const rawUnread = rawNotif.unreadCount ?? rawNotif.unread_count;
    unreadNotifications =
      typeof rawUnread === "number" && Number.isFinite(rawUnread)
        ? rawUnread
        : list.filter((n) => !(n.isRead ?? n.is_read ?? n.seen ?? false)).length;
  }

  const pendingVehicles = pendingVehRes.success ? unwrapList<VehicleDto>(pendingVehRes.data, ["items", "vehicles", "data"]) : [];
  const pendingVehObj =
    pendingVehRes.data && typeof pendingVehRes.data === "object"
      ? (pendingVehRes.data as Record<string, unknown>)
      : null;
  const pendingVehTotal =
    pendingVehRes.meta?.total ??
    (typeof pendingVehObj?.total === "number" ? pendingVehObj.total : undefined) ??
    pendingVehicles.length;
  const pendingVehicleCount = pendingVehRes.success ? pendingVehTotal : 0;

  const wsUrl =
    driver === "rust"
      ? process.env.RUST_WS_BASE_URL || "ws://127.0.0.1:3100/ws"
      : driver === "legacy"
      ? process.env.LEGACY_WS_BASE_URL || ""
      : "";

  return {
    userProfile,
    unreadNotifications,
    pendingVehicleCount,
    runtimeConfig: {
      backendDriver: driver,
      wsUrl,
      tileUrl:
        process.env.MAP_TILE_URL ||
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      maxUploadFiles: Math.max(1, Number(process.env.MAX_UPLOAD_FILES ?? 10)),
    },
  };
});
