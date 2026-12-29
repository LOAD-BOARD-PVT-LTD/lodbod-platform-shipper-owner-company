"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getRealtimeClient,
  type RealtimeConnectionStatus,
} from "@/core/adapters/realtime/realtimeClient";
import type { GeoCoordinate, VehicleLocationPoint } from "@/core/contracts/domain";
import type { WsInfoPayload } from "@/core/contracts/realtime";
import { useAppStore } from "@/core/store/useAppStore";
import { normalizeVehicleLocation } from "@/features/fleet/api/fleetNormalizers";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";

export type TrackingConnectionState = RealtimeConnectionStatus;

export interface UseRealtimeTrackingOptions {
  initialVehicles?: VehicleLocationPoint[];
  autoFetchSnapshot?: boolean;
  pollIntervalMs?: number;
}

export function normalizeRouteCoords(payload: unknown): GeoCoordinate[] {
  const list = unwrapList<unknown>(payload, ["items", "coords", "points", "data"]);
  const coords: GeoCoordinate[] = [];

  for (const item of list) {
    if (Array.isArray(item) && item.length >= 2) {
      const first = Number(item[0]);
      const second = Number(item[1]);
      // Legacy/Rust trip/coords often returns [lng, lat] pairs; Nepal lat is ~26-31, lng is ~80-89
      if (Number.isFinite(first) && Number.isFinite(second)) {
        if (first > 60 && second < 45) {
          coords.push({ lat: second, lng: first });
        } else {
          coords.push({ lat: first, lng: second });
        }
      }
    } else if (item && typeof item === "object") {
      const obj = item as Record<string, unknown>;
      const lat = Number(obj.lat ?? obj.latitude);
      const lng = Number(obj.lng ?? obj.lon ?? obj.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        coords.push({ lat, lng });
      }
    }
  }

  return coords;
}

export function useRealtimeTracking(options: UseRealtimeTrackingOptions = {}) {
  const {
    initialVehicles,
    autoFetchSnapshot = true,
    pollIntervalMs = 15_000,
  } = options;

  const liveVehiclesMap = useAppStore((s) => s.liveVehicles);
  const setLiveVehiclesList = useAppStore((s) => s.setLiveVehiclesList);
  const upsertLiveVehicle = useAppStore((s) => s.upsertLiveVehicle);
  const selectedVehicleId = useAppStore((s) => s.selectedVehicleId);
  const setSelectedVehicleId = useAppStore((s) => s.setSelectedVehicleId);
  const runtimeConfig = useAppStore((s) => s.runtimeConfig);

  const [connectionState, setConnectionState] = useState<TrackingConnectionState>("idle");
  const [loadingSnapshot, setLoadingSnapshot] = useState<boolean>(false);
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);
  const [lastPolledAt, setLastPolledAt] = useState<string | null>(null);
  const [driverName, setDriverName] = useState<string>(runtimeConfig.backendDriver);

  const fetchLocationsSnapshot = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingSnapshot(true);
      try {
        const res = await bffProxy<unknown>("vehicle/vehicle-locations");
        if (res.success && res.data) {
          setLiveVehiclesList(
            unwrapList<unknown>(res.data, ["items", "locations", "vehicles", "data"]).map(
              normalizeVehicleLocation
            )
          );
          setLastPolledAt(new Date().toISOString());
        }
      } finally {
        if (!silent) setLoadingSnapshot(false);
      }
    },
    [setLiveVehiclesList]
  );

  const refreshSnapshot = useCallback(async () => {
    await fetchLocationsSnapshot(false);
  }, [fetchLocationsSnapshot]);

  useEffect(() => {
    let active = true;
    if (initialVehicles && initialVehicles.length > 0) {
      queueMicrotask(() => {
        if (active) setLiveVehiclesList(initialVehicles);
      });
    } else if (autoFetchSnapshot) {
      (async () => {
        const res = await bffProxy<unknown>("vehicle/vehicle-locations");
        if (active && res.success && res.data) {
          setLiveVehiclesList(
            unwrapList<unknown>(res.data, ["items", "locations", "vehicles", "data"]).map(
              normalizeVehicleLocation
            )
          );
          setLastPolledAt(new Date().toISOString());
        }
      })();
    }
    return () => {
      active = false;
    };
  }, [initialVehicles, autoFetchSnapshot, setLiveVehiclesList, fetchLocationsSnapshot]);

  useEffect(() => {
    let mounted = true;
    let unsubscribeLocation: (() => void) | null = null;
    let unsubscribeStatus: (() => void) | null = null;
    let releaseConnection: (() => void) | null = null;

    const initRealtime = async () => {
      try {
        const wsRes = await bffFetch<WsInfoPayload>("ws-info");
        if (!mounted) return;

        if (!wsRes.success || !wsRes.data) {
          setConnectionState("error");
          return;
        }

        const wsInfo = wsRes.data;
        const activeDriver = wsInfo.backendDriver ?? runtimeConfig.backendDriver;
        setDriverName(activeDriver);

        const client = getRealtimeClient(activeDriver);
        setConnectionState(client.getStatus());

        unsubscribeStatus = client.subscribeStatus((nextStatus) => {
          if (mounted) setConnectionState(nextStatus);
        });

        unsubscribeLocation = client.subscribe("device.location", (payload) => {
          upsertLiveVehicle({
            vehicleId: payload.vehicleId,
            vehicleNumber: payload.vehicleNumber,
            driverName: payload.driverName,
            latitude: payload.latitude,
            longitude: payload.longitude,
            speed: payload.speed,
            heading: payload.heading,
            tripId: payload.tripId,
            tripStatus: payload.tripStatus,
            locationReach: payload.locationReach,
            status:
              payload.tripStatus === "en_route"
                ? "EN_ROUTE"
                : payload.tripStatus === "journey_started"
                ? "JOURNEY_STARTED"
                : payload.speed > 0
                ? "EN_ROUTE"
                : "PARK",
            lastUpdated: payload.timestamp,
          });
          setLastEventAt(payload.timestamp);
        });

        releaseConnection = client.acquire(
          wsInfo.wsUrl || runtimeConfig.wsUrl,
          wsInfo.ticket || ""
        );
      } catch {
        if (mounted) setConnectionState("error");
      }
    };

    void initRealtime();

    return () => {
      mounted = false;
      unsubscribeLocation?.();
      unsubscribeStatus?.();
      releaseConnection?.();
    };
  }, [runtimeConfig.backendDriver, runtimeConfig.wsUrl, upsertLiveVehicle]);

  // Polling fallback when WebSocket is disconnected or in error state
  const isPollingFallback =
    connectionState === "disconnected" || connectionState === "error";

  useEffect(() => {
    if (!isPollingFallback || pollIntervalMs <= 0) return;

    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      void fetchLocationsSnapshot(true);
    }, pollIntervalMs);

    return () => clearInterval(timer);
  }, [isPollingFallback, pollIntervalMs, fetchLocationsSnapshot]);

  const vehicles = Object.values(liveVehiclesMap);
  const selectedVehicle =
    selectedVehicleId !== null ? liveVehiclesMap[selectedVehicleId] ?? null : null;

  return {
    vehicles,
    vehiclesById: liveVehiclesMap,
    selectedVehicle,
    selectedVehicleId,
    setSelectedVehicleId,
    connectionState,
    isPollingFallback,
    loadingSnapshot,
    lastEventAt,
    lastPolledAt,
    backendDriver: driverName,
    tileUrl: runtimeConfig.tileUrl,
    refreshSnapshot,
  };
}
