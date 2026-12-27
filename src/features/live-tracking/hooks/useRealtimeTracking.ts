"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getRealtimeClient,
  type RealtimeConnectionStatus,
} from "@/core/adapters/realtime/realtimeClient";
import type { VehicleLocationPoint } from "@/core/contracts/domain";
import type { WsInfoPayload } from "@/core/contracts/realtime";
import { useAppStore } from "@/core/store/useAppStore";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";

export type TrackingConnectionState = RealtimeConnectionStatus;

export interface UseRealtimeTrackingOptions {
  initialVehicles?: VehicleLocationPoint[];
  autoFetchSnapshot?: boolean;
}

export function useRealtimeTracking(options: UseRealtimeTrackingOptions = {}) {
  const { initialVehicles, autoFetchSnapshot = true } = options;

  const liveVehiclesMap = useAppStore((s) => s.liveVehicles);
  const setLiveVehiclesList = useAppStore((s) => s.setLiveVehiclesList);
  const upsertLiveVehicle = useAppStore((s) => s.upsertLiveVehicle);
  const selectedVehicleId = useAppStore((s) => s.selectedVehicleId);
  const setSelectedVehicleId = useAppStore((s) => s.setSelectedVehicleId);
  const runtimeConfig = useAppStore((s) => s.runtimeConfig);

  const [connectionState, setConnectionState] = useState<TrackingConnectionState>("idle");
  const [loadingSnapshot, setLoadingSnapshot] = useState<boolean>(false);
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);
  const [driverName, setDriverName] = useState<string>(runtimeConfig.backendDriver);

  const refreshSnapshot = useCallback(async () => {
    setLoadingSnapshot(true);
    try {
      const res = await bffProxy<VehicleLocationPoint[]>("vehicle/vehicle-locations");
      if (res.success && Array.isArray(res.data)) {
        setLiveVehiclesList(res.data);
      }
    } finally {
      setLoadingSnapshot(false);
    }
  }, [setLiveVehiclesList]);

  useEffect(() => {
    let active = true;
    if (initialVehicles && initialVehicles.length > 0) {
      queueMicrotask(() => {
        if (active) setLiveVehiclesList(initialVehicles);
      });
    } else if (autoFetchSnapshot) {
      (async () => {
        const res = await bffProxy<VehicleLocationPoint[]>("vehicle/vehicle-locations");
        if (active && res.success && Array.isArray(res.data)) {
          setLiveVehiclesList(res.data);
        }
      })();
    }
    return () => {
      active = false;
    };
  }, [initialVehicles, autoFetchSnapshot, setLiveVehiclesList]);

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
    loadingSnapshot,
    lastEventAt,
    backendDriver: driverName,
    tileUrl: runtimeConfig.tileUrl,
    refreshSnapshot,
  };
}
