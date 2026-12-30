"use client";

import React, { useMemo, useState } from "react";
import { Card, Col, Input, Row, Select, Slider, Space, Statistic, Switch, Table, Tag, Typography } from "antd";
import type { GeoCoordinate, VehicleLocationPoint } from "@/core/contracts/domain";
import {
  filterLoadsByBounds,
  filterLoadsByRadius,
  filterTrucksByEligibility,
} from "@/core/geo/matchingEngine";
import type { MapBounds, MarketplaceLoad, MarketplaceTruck } from "@/core/geo/types";
import { color } from "@/core/theme/tokens";
import MapCanvas from "@/features/shared/components/MapCanvas";

export function FreightMarketplaceTab({
  loads,
  trucks,
  vehicles,
}: {
  loads: MarketplaceLoad[];
  trucks: MarketplaceTruck[];
  vehicles: VehicleLocationPoint[];
}) {
  const [center, setCenter] = useState<GeoCoordinate>({ lat: 27.6939, lng: 85.2818 });
  const [radiusKm, setRadiusKm] = useState<number>(220);
  const [useBoundsFilter, setUseBoundsFilter] = useState<boolean>(false);
  const [mapBounds, setMapBounds] = useState<MapBounds | null>(null);
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState<string>("");
  const [cargoFilter, setCargoFilter] = useState<string>("");
  const [minCapacity, setMinCapacity] = useState<number>(0);
  const [onlyAvailable, setOnlyAvailable] = useState<boolean>(false);
  const [selectedLoadId, setSelectedLoadId] = useState<number | null>(null);

  const visibleLoads = useMemo(() => {
    let list = filterLoadsByRadius(loads, center, radiusKm);
    if (useBoundsFilter && mapBounds) {
      list = filterLoadsByBounds(list, mapBounds);
    }
    if (vehicleTypeFilter.trim()) {
      const q = vehicleTypeFilter.toLowerCase();
      list = list.filter((l) => l.vehicleTypeName.toLowerCase().includes(q));
    }
    if (cargoFilter.trim()) {
      const q = cargoFilter.toLowerCase();
      list = list.filter((l) => l.cargoType.toLowerCase().includes(q));
    }
    return list;
  }, [loads, center, radiusKm, useBoundsFilter, mapBounds, vehicleTypeFilter, cargoFilter]);

  const visibleTrucks = useMemo(
    () =>
      filterTrucksByEligibility(trucks, {
        minCapacityTons: minCapacity > 0 ? minCapacity : undefined,
        vehicleType: vehicleTypeFilter || undefined,
        onlyAvailable,
        center,
        radiusKm,
        bounds: useBoundsFilter && mapBounds ? mapBounds : undefined,
      }),
    [trucks, minCapacity, vehicleTypeFilter, onlyAvailable, center, radiusKm, useBoundsFilter, mapBounds]
  );

  const visibleVehiclePoints = useMemo(() => {
    const ids = new Set(visibleTrucks.map((t) => t.vehicleId));
    return vehicles.filter((v) => ids.has(v.vehicleId));
  }, [vehicles, visibleTrucks]);

  const selectedLoad = useMemo(
    () => visibleLoads.find((l) => l.id === selectedLoadId) ?? null,
    [visibleLoads, selectedLoadId]
  );

  const cargoOptions = useMemo(
    () =>
      Array.from(new Set(loads.map((l) => l.cargoType).filter(Boolean))).map((c) => ({
        label: c,
        value: c,
      })),
    [loads]
  );

  return (
    <Space direction="vertical" size={14} style={{ width: "100%" }}>
      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Loads in Radius" value={visibleLoads.length} valueStyle={{ color: color.PRIMARY }} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Suitable Trucks" value={visibleTrucks.length} valueStyle={{ color: color.SECONDARY }} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Search Radius" value={`${radiusKm} km`} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              title="Avg Offer Price"
              value={
                visibleLoads.length > 0
                  ? `NPR ${Math.round(
                      visibleLoads.reduce((s, l) => s + l.offerPriceNpr, 0) / visibleLoads.length
                    ).toLocaleString()}`
                  : "—"
              }
            />
          </Card>
        </Col>
      </Row>

      <Card size="small" title="Marketplace Spatial Filters">
        <Row gutter={[12, 10]} align="middle">
          <Col xs={24} md={6}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Radius around focus pin: {radiusKm} km
            </Typography.Text>
            <Slider min={10} max={350} step={10} value={radiusKm} onChange={setRadiusKm} />
          </Col>
          <Col xs={12} md={4}>
            <Input
              placeholder="Vehicle type (e.g. Truck)"
              value={vehicleTypeFilter}
              onChange={(e) => setVehicleTypeFilter(e.target.value)}
              allowClear
            />
          </Col>
          <Col xs={12} md={4}>
            <Select
              allowClear
              style={{ width: "100%" }}
              placeholder="Cargo type"
              value={cargoFilter || undefined}
              onChange={(v) => setCargoFilter(v ?? "")}
              options={cargoOptions}
            />
          </Col>
          <Col xs={12} md={4}>
            <Select
              style={{ width: "100%" }}
              value={minCapacity}
              onChange={setMinCapacity}
              options={[
                { label: "Any capacity", value: 0 },
                { label: "5+ Tons", value: 5 },
                { label: "10+ Tons", value: 10 },
                { label: "18+ Tons", value: 18 },
              ]}
            />
          </Col>
          <Col xs={6} md={3}>
            <Space size={6}>
              <Switch size="small" checked={onlyAvailable} onChange={setOnlyAvailable} />
              <Typography.Text style={{ fontSize: 12 }}>Idle only</Typography.Text>
            </Space>
          </Col>
          <Col xs={6} md={3}>
            <Space size={6}>
              <Switch size="small" checked={useBoundsFilter} onChange={setUseBoundsFilter} />
              <Typography.Text style={{ fontSize: 12 }}>Map bounds</Typography.Text>
            </Space>
          </Col>
        </Row>
      </Card>

      <Row gutter={[14, 14]}>
        <Col xs={24} lg={15}>
          <Card size="small" title="Available Loads & Live Fleet Map (Click map to move radius center)">
            <MapCanvas
              center={center}
              zoom={7}
              height={430}
              persistKey="marketplace"
              vehicles={visibleVehiclePoints}
              checkpoints={[
                {
                  id: 9999,
                  name: `Search Radius (${radiusKm} km)`,
                  lat: center.lat,
                  lng: center.lng,
                  radiusMeters: radiusKm * 1000,
                },
              ]}
              markers={visibleLoads.map((load) => ({
                id: `load-${load.id}`,
                lat: load.pickup.lat,
                lng: load.pickup.lng,
                title: `${load.code} — ${load.cargoType}`,
                subtitle: `${load.pickupLabel} → ${load.deliveryLabel} | ${load.weightTons}T | NPR ${load.offerPriceNpr.toLocaleString()}`,
                color: selectedLoadId === load.id ? color.DANGER : color.PRIMARY,
                pinLabel: "L",
              }))}
              routePoints={selectedLoad ? [selectedLoad.pickup, selectedLoad.delivery] : []}
              onMapClick={setCenter}
              onSelectMarker={(m) => {
                const match = String(m.id).match(/^load-(\d+)$/);
                if (match) setSelectedLoadId(Number(match[1]));
              }}
              onBoundsChange={setMapBounds}
            />
          </Card>
        </Col>
        <Col xs={24} lg={9}>
          <Card size="small" title={`Discovered Shipments (${visibleLoads.length})`}>
            <Table<MarketplaceLoad>
              size="small"
              rowKey="id"
              pagination={{ pageSize: 6 }}
              dataSource={visibleLoads}
              onRow={(rec) => ({
                onClick: () => setSelectedLoadId(rec.id),
                style: { cursor: "pointer" },
              })}
              columns={[
                {
                  title: "Load",
                  render: (_, r) => (
                    <div>
                      <Typography.Text strong>{r.code}</Typography.Text>
                      <div style={{ fontSize: 11, color: color.CONTENT }}>
                        {r.pickupLabel} → {r.deliveryLabel}
                      </div>
                    </div>
                  ),
                },
                {
                  title: "Specs",
                  render: (_, r) => (
                    <Space direction="vertical" size={2}>
                      <Tag color="blue">{r.weightTons}T</Tag>
                      <span style={{ fontSize: 11 }}>NPR {r.offerPriceNpr.toLocaleString()}</span>
                    </Space>
                  ),
                },
              ]}
            />
          </Card>
        </Col>
      </Row>
    </Space>
  );
}
