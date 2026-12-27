import { cache } from "react";
import { getActiveBackendDriver, getRestAdapter } from "@/core/adapters/factory";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { normalizeUserProfile } from "@/core/auth/normalizeAuth";
import { sessionStore } from "@/core/auth/session";
import type { BootstrapPayload, UserProfile } from "@/core/contracts/auth";
import type { NotificationDto, VehicleDto } from "@/core/contracts/domain";

export const loadBootstrapData = cache(async (): Promise<BootstrapPayload | null> => {
  const ctx = await getAuthenticatedBffContext();
  if (!ctx) return null;

  const adapter = getRestAdapter();
  const driver = getActiveBackendDriver();

  const [profileRes, notifRes, pendingVehRes] = await Promise.all([
    adapter.request<undefined, unknown>("GET", "auth/profile", {
      ctx: { accessToken: ctx.accessToken },
    }),
    adapter.request<undefined, { items?: NotificationDto[]; unreadCount?: number } | NotificationDto[]>(
      "GET",
      "notification/v2",
      {
        query: { page: 1, limit: 10 },
        ctx: { accessToken: ctx.accessToken },
      }
    ),
    adapter.request<undefined, VehicleDto[]>("GET", "vehicle", {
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
    if (Array.isArray(notifRes.data)) {
      unreadNotifications = notifRes.data.filter((n) => !n.isRead).length;
    } else {
      unreadNotifications =
        notifRes.data.unreadCount ??
        (notifRes.data.items?.filter((n) => !n.isRead).length ?? 0);
    }
  }

  const pendingVehicleCount =
    pendingVehRes.success && Array.isArray(pendingVehRes.data)
      ? pendingVehRes.meta?.total ?? pendingVehRes.data.length
      : 0;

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
