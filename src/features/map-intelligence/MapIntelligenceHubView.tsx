"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AimOutlined,
  BarChartOutlined,
  EnvironmentOutlined,
  NodeIndexOutlined,
  ShopOutlined,
  SwapOutlined,
} from "@ant-design/icons";
import { Badge, Tabs } from "antd";
import type { MarketplaceLoad, MarketplaceTruck } from "@/core/geo/types";
import { useRealtimeTracking } from "@/features/live-tracking/hooks/useRealtimeTracking";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { BackhaulMatchingTab } from "./tabs/BackhaulMatchingTab";
import { FreightMarketplaceTab } from "./tabs/FreightMarketplaceTab";
import { GeofenceTelemetryTab } from "./tabs/GeofenceTelemetryTab";
import { LocationAnalyticsTab } from "./tabs/LocationAnalyticsTab";
import { NearbyServicesTab } from "./tabs/NearbyServicesTab";
import { RoutePlannerTab } from "./tabs/RoutePlannerTab";

function parseCoordPair(
  raw: Record<string, unknown>,
  latKeys: string[],
  lngKeys: string[]
): { lat: number; lng: number } | null {
  for (const lk of latKeys) {
    for (const gk of lngKeys) {
      const lat = Number(raw[lk]);
      const lng = Number(raw[gk]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) > 0 && Math.abs(lng) > 0) {
        return { lat, lng };
      }
    }
  }
  return null;
}

function normalizeOrdersToLoads(rawData: unknown): MarketplaceLoad[] {
  const list = unwrapList<Record<string, unknown>>(rawData, ["items", "orders", "data"]);
  const out: MarketplaceLoad[] = [];
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    const pickupObj = (r.pickup ?? r.pickupLocation ?? {}) as Record<string, unknown>;
    const deliveryObj = (r.delivery ?? r.deliveryLocation ?? {}) as Record<string, unknown>;
    const pickup = parseCoordPair(
      { ...r, ...pickupObj },
      ["lat", "latitude", "pickupLat", "pickup_lat"],
      ["lng", "longitude", "pickupLng", "pickup_lng"]
    );
    const delivery = parseCoordPair(
      { ...r, ...deliveryObj },
      ["lat", "latitude", "deliveryLat", "delivery_lat"],
      ["lng", "longitude", "deliveryLng", "delivery_lng"]
    );
    if (!pickup || !delivery) continue;

    const id = Number(r.orderId ?? r.id ?? r.requestId ?? 0);
    if (!Number.isFinite(id) || id <= 0) continue;

    out.push({
      id,
      code: String(r.orderCode ?? r.needNumber ?? r.requestNumber ?? `ORD-${id}`),
      pickup,
      pickupLabel: String(
        pickupObj.locationName ?? r.pickupLocationName ?? r.pickupAddress ?? "—"
      ),
      delivery,
      deliveryLabel: String(
        deliveryObj.locationName ?? r.deliveryLocationName ?? r.deliveryAddress ?? "—"
      ),
      weightTons: Math.max(0, Number(r.weight ?? r.totalWeight ?? 0)),
      vehicleTypeName: String(r.vehicleTypeName ?? r.vehicleType ?? "—"),
      cargoType: String(
        Array.isArray(r.materials) && r.materials[0]
          ? r.materials[0]
          : r.cargoType ?? "—"
      ),
      offerPriceNpr: Math.max(0, Number(r.offerPrice ?? r.bestBidPrice ?? r.estimatedFare ?? 0)),
      status: String(r.status ?? "CREATED"),
    });
  }
  return out;
}

export function MapIntelligenceHubView() {
  const { vehicles, connectionState } = useRealtimeTracking({ autoFetchSnapshot: true });
  const [loads, setLoads] = useState<MarketplaceLoad[]>([]);
  const [loadingLoads, setLoadingLoads] = useState(true);

  useEffect(() => {
    let active = true;
    bffProxy<unknown>("order/requestandorder", {
      query: { page: 1, limit: 50, status: "created,bidding_in_progress" },
    })
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) {
          setLoads(normalizeOrdersToLoads(res.data));
        } else {
          setLoads([]);
        }
      })
      .catch(() => {
        if (active) setLoads([]);
      })
      .finally(() => {
        if (active) setLoadingLoads(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const trucks = useMemo<MarketplaceTruck[]>(
    () =>
      vehicles.map((v) => ({
        vehicleId: v.vehicleId,
        vehicleNumber: v.vehicleNumber,
        driverName: v.driverName ?? undefined,
        lat: v.latitude,
        lng: v.longitude,
        capacityTons: 0,
        vehicleTypeName: v.vehicleTypeName ?? "—",
        status: v.status,
        heading: v.heading ?? 0,
        speedKmh: v.speed,
        lastUpdated: v.lastUpdated,
      })),
    [vehicles]
  );

  return (
    <div>
      <PageHeader
        title="Map & Location Intelligence"
        subtitle="OpenStreetMap freight marketplace, multi-stop OSRM routing, backhaul matching, POIs, geofencing, and corridor analytics"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Map Intelligence" },
        ]}
        extra={
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <Badge
              status={connectionState === "connected" ? "success" : "warning"}
              text={
                loadingLoads
                  ? "Loading Live Loads..."
                  : connectionState === "connected"
                  ? "Live GPS Connected"
                  : "Snapshot Mode"
              }
            />
          </div>
        }
      />

      <Tabs
        defaultActiveKey="marketplace"
        destroyOnHidden
        items={[
          {
            key: "marketplace",
            label: (
              <span>
                <ShopOutlined /> Freight Marketplace
              </span>
            ),
            children: (
              <FreightMarketplaceTab loads={loads} trucks={trucks} vehicles={vehicles} />
            ),
          },
          {
            key: "route-planner",
            label: (
              <span>
                <NodeIndexOutlined /> Route &amp; Road Intel
              </span>
            ),
            children: <RoutePlannerTab />,
          },
          {
            key: "backhaul",
            label: (
              <span>
                <SwapOutlined /> Backhaul Matching
              </span>
            ),
            children: <BackhaulMatchingTab loads={loads} />,
          },
          {
            key: "pois",
            label: (
              <span>
                <EnvironmentOutlined /> Nearby Services
              </span>
            ),
            children: <NearbyServicesTab />,
          },
          {
            key: "geofence",
            label: (
              <span>
                <AimOutlined /> Geofence &amp; Telemetry
              </span>
            ),
            children: <GeofenceTelemetryTab vehicles={vehicles} />,
          },
          {
            key: "analytics",
            label: (
              <span>
                <BarChartOutlined /> Location Analytics
              </span>
            ),
            children: <LocationAnalyticsTab loads={loads} trucks={trucks} />,
          },
        ]}
      />
    </div>
  );
}

export default MapIntelligenceHubView;
