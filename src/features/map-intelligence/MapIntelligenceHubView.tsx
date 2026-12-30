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
import { Badge, Tabs, Tag } from "antd";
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

const FALLBACK_DEMO_LOADS: MarketplaceLoad[] = [
  {
    id: 9001,
    code: "LD-BRG-KTM-01",
    pickup: { lat: 27.0104, lng: 84.8777 },
    pickupLabel: "Birgunj Dry Port",
    delivery: { lat: 27.6939, lng: 85.2818 },
    deliveryLabel: "Kalanki, Kathmandu",
    weightTons: 18,
    vehicleTypeName: "10-Wheeler",
    cargoType: "Construction Materials",
    offerPriceNpr: 68000,
    status: "CREATED",
  },
  {
    id: 9002,
    code: "LD-KTM-BRG-02",
    pickup: { lat: 27.6881, lng: 85.2529 },
    pickupLabel: "Satungal, Kathmandu",
    delivery: { lat: 27.0112, lng: 84.8788 },
    deliveryLabel: "Birgunj ICD",
    weightTons: 14,
    vehicleTypeName: "10-Wheeler",
    cargoType: "Consumer Goods",
    offerPriceNpr: 42000,
    status: "BIDDING_IN_PROGRESS",
  },
  {
    id: 9003,
    code: "LD-HTD-KTM-03",
    pickup: { lat: 27.4284, lng: 85.0322 },
    pickupLabel: "Hetauda Industrial Area",
    delivery: { lat: 27.671, lng: 85.3074 },
    deliveryLabel: "Lalitpur, Bagmati",
    weightTons: 12,
    vehicleTypeName: "Container Truck",
    cargoType: "Industrial Cement",
    offerPriceNpr: 39000,
    status: "CREATED",
  },
  {
    id: 9004,
    code: "LD-NRG-PKR-04",
    pickup: { lat: 27.7024, lng: 84.4272 },
    pickupLabel: "Narayanghat, Chitwan",
    delivery: { lat: 28.2096, lng: 83.9856 },
    deliveryLabel: "Pokhara Industrial Estate",
    weightTons: 10,
    vehicleTypeName: "10-Wheeler",
    cargoType: "Food & Beverage",
    offerPriceNpr: 46000,
    status: "CREATED",
  },
];

function parseCoordPair(
  raw: Record<string, unknown>,
  latKeys: string[],
  lngKeys: string[],
  fallback: { lat: number; lng: number }
): { lat: number; lng: number } {
  for (const lk of latKeys) {
    for (const gk of lngKeys) {
      const lat = Number(raw[lk]);
      const lng = Number(raw[gk]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) > 0 && Math.abs(lng) > 0) {
        return { lat, lng };
      }
    }
  }
  return fallback;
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
      ["lng", "longitude", "pickupLng", "pickup_lng"],
      { lat: 27.0104 + (i % 4) * 0.14, lng: 84.8777 + (i % 3) * 0.12 }
    );
    const delivery = parseCoordPair(
      { ...r, ...deliveryObj },
      ["lat", "latitude", "deliveryLat", "delivery_lat"],
      ["lng", "longitude", "deliveryLng", "delivery_lng"],
      { lat: 27.6939 - (i % 3) * 0.08, lng: 85.2818 - (i % 4) * 0.09 }
    );
    const id = Number(r.orderId ?? r.id ?? r.requestId ?? i + 1);
    out.push({
      id: Number.isFinite(id) ? id : i + 1,
      code: String(r.orderCode ?? r.needNumber ?? r.requestNumber ?? `ORD-${id}`),
      pickup,
      pickupLabel: String(
        pickupObj.locationName ?? r.pickupLocationName ?? r.pickupAddress ?? "Birgunj Hub"
      ),
      delivery,
      deliveryLabel: String(
        deliveryObj.locationName ?? r.deliveryLocationName ?? r.deliveryAddress ?? "Kathmandu Hub"
      ),
      weightTons: Math.max(1, Number(r.weight ?? r.totalWeight ?? 12)),
      vehicleTypeName: String(r.vehicleTypeName ?? r.vehicleType ?? "10-Wheeler"),
      cargoType: String(
        Array.isArray(r.materials) && r.materials[0]
          ? r.materials[0]
          : r.cargoType ?? "General Freight"
      ),
      offerPriceNpr: Number(r.offerPrice ?? r.bestBidPrice ?? r.estimatedFare ?? 45000),
      status: String(r.status ?? "CREATED"),
    });
  }
  return out;
}

export function MapIntelligenceHubView() {
  const { vehicles, connectionState } = useRealtimeTracking({ autoFetchSnapshot: true });
  const [loads, setLoads] = useState<MarketplaceLoad[]>(FALLBACK_DEMO_LOADS);
  const [usingFallbackLoads, setUsingFallbackLoads] = useState(true);

  useEffect(() => {
    let active = true;
    bffProxy<unknown>("order/requestandorder", {
      query: { page: 1, limit: 50, status: "created,bidding_in_progress" },
    })
      .then((res) => {
        if (!active || !res.success || !res.data) return;
        const parsed = normalizeOrdersToLoads(res.data);
        if (parsed.length > 0) {
          setLoads(parsed);
          setUsingFallbackLoads(false);
        }
      })
      .catch(() => {});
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
        capacityTons: 18,
        vehicleTypeName: v.vehicleTypeName ?? "10-Wheeler",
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
              text={connectionState === "connected" ? "Live GPS Connected" : "Snapshot Mode"}
            />
            {usingFallbackLoads && <Tag color="blue">Sample Corridor Loads</Tag>}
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
