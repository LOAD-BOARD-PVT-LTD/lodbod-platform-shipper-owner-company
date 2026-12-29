"use client";

import { create } from "zustand";
import type { BootstrapPayload, UserProfile } from "@/core/contracts/auth";
import type { NotificationDto, VehicleLocationPoint } from "@/core/contracts/domain";
import type { SupportedLocale } from "@/core/i18n/formatters";
import { clearBffCache } from "@/features/shared/utils/bffQueryCache";

export interface AppRuntimeConfig {
  backendDriver: "mock" | "legacy" | "rust";
  wsUrl: string;
  tileUrl: string;
  maxUploadFiles: number;
}

interface AppStoreState {
  userProfile: UserProfile | null;
  unreadNotifications: number;
  notifications: NotificationDto[];
  pendingVehicleCount: number;
  runtimeConfig: AppRuntimeConfig;
  sidebarCollapsed: boolean;
  notificationsOpen: boolean;
  liveVehicles: Record<number, VehicleLocationPoint>;
  selectedVehicleId: number | null;
  bootstrapped: boolean;
  locale: SupportedLocale;

  hydrateBootstrap: (payload: BootstrapPayload) => void;
  setLocale: (locale: SupportedLocale) => void;
  setUserProfile: (profile: UserProfile | null) => void;
  setNotifications: (items: NotificationDto[], unread?: number) => void;
  markNotificationRead: (notificationId: number) => void;
  markAllNotificationsRead: () => void;
  pushLiveNotification: (item: NotificationDto) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setNotificationsOpen: (open: boolean) => void;
  setLiveVehiclesList: (vehicles: VehicleLocationPoint[]) => void;
  upsertLiveVehicle: (patch: Partial<VehicleLocationPoint> & { vehicleId: number }) => void;
  setSelectedVehicleId: (vehicleId: number | null) => void;
  resetSessionState: () => void;
}

const DEFAULT_RUNTIME_CONFIG: AppRuntimeConfig = {
  backendDriver: "mock",
  wsUrl: "",
  tileUrl: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  maxUploadFiles: 10,
};

export const useAppStore = create<AppStoreState>((set) => ({
  userProfile: null,
  unreadNotifications: 0,
  notifications: [],
  pendingVehicleCount: 0,
  runtimeConfig: DEFAULT_RUNTIME_CONFIG,
  sidebarCollapsed: false,
  notificationsOpen: false,
  liveVehicles: {},
  selectedVehicleId: null,
  bootstrapped: false,
  locale: "en",

  setLocale: (locale) => set({ locale }),

  hydrateBootstrap: (payload) =>
    set({
      userProfile: payload.userProfile,
      unreadNotifications: payload.unreadNotifications,
      pendingVehicleCount: payload.pendingVehicleCount,
      runtimeConfig: payload.runtimeConfig,
      bootstrapped: true,
    }),

  setUserProfile: (userProfile) => set({ userProfile }),

  setNotifications: (notifications, unread) =>
    set((state) => ({
      notifications,
      unreadNotifications:
        typeof unread === "number"
          ? unread
          : state.unreadNotifications,
    })),

  markNotificationRead: (notificationId) =>
    set((state) => {
      const target = state.notifications.find((n) => n.notificationId === notificationId);
      const decrement = target && !target.isRead ? 1 : 0;
      return {
        notifications: state.notifications.map((n) =>
          n.notificationId === notificationId ? { ...n, isRead: true } : n
        ),
        unreadNotifications: Math.max(0, state.unreadNotifications - decrement),
      };
    }),

  markAllNotificationsRead: () =>
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, isRead: true })),
      unreadNotifications: 0,
    })),

  pushLiveNotification: (item) =>
    set((state) => ({
      notifications: [item, ...state.notifications].slice(0, 50),
      unreadNotifications: state.unreadNotifications + (item.isRead ? 0 : 1),
    })),

  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),

  setNotificationsOpen: (notificationsOpen) => set({ notificationsOpen }),

  setLiveVehiclesList: (vehicles) =>
    set(() => {
      const map: Record<number, VehicleLocationPoint> = {};
      for (const v of vehicles) {
        map[v.vehicleId] = v;
      }
      return { liveVehicles: map };
    }),

  upsertLiveVehicle: (patch) =>
    set((state) => {
      const prev = state.liveVehicles[patch.vehicleId];
      const merged: VehicleLocationPoint = {
        vehicleId: patch.vehicleId,
        vehicleNumber: patch.vehicleNumber ?? prev?.vehicleNumber ?? `VEH-${patch.vehicleId}`,
        vehicleTypeName: patch.vehicleTypeName ?? prev?.vehicleTypeName,
        driverId: patch.driverId ?? prev?.driverId,
        driverName: patch.driverName ?? prev?.driverName,
        driverContact: patch.driverContact ?? prev?.driverContact,
        vehicleOwnerName: patch.vehicleOwnerName ?? prev?.vehicleOwnerName,
        latitude: patch.latitude ?? prev?.latitude ?? 27.7172,
        longitude: patch.longitude ?? prev?.longitude ?? 85.324,
        speed: patch.speed ?? prev?.speed ?? 0,
        heading: patch.heading ?? prev?.heading ?? 0,
        status: patch.status ?? prev?.status ?? "EN_ROUTE",
        tripId: patch.tripId ?? prev?.tripId,
        tripStatus: patch.tripStatus ?? prev?.tripStatus,
        locationReach: patch.locationReach ?? prev?.locationReach,
        lastUpdated: patch.lastUpdated ?? new Date().toISOString(),
      };
      return {
        liveVehicles: {
          ...state.liveVehicles,
          [patch.vehicleId]: merged,
        },
      };
    }),

  setSelectedVehicleId: (selectedVehicleId) => set({ selectedVehicleId }),

  resetSessionState: () => {
    clearBffCache();
    set({
      userProfile: null,
      unreadNotifications: 0,
      notifications: [],
      pendingVehicleCount: 0,
      liveVehicles: {},
      selectedVehicleId: null,
      bootstrapped: false,
    });
  },
}));
