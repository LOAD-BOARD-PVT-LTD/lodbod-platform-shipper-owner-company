"use client";

import React, { useMemo, useState } from "react";
import { Card, Col, Empty, InputNumber, Row, Select, Space, Switch, Table, Tag, Typography } from "antd";
import type { GeoCoordinate } from "@/core/contracts/domain";
import { findBackhaulAndCorridorMatches } from "@/core/geo/matchingEngine";
import type { BackhaulMatchResult, MarketplaceLoad } from "@/core/geo/types";
import { color } from "@/core/theme/tokens";
import MapCanvas from "@/features/shared/components/MapCanvas";

interface DerivedCorridor {
  key: string;
  label: string;
  origin: GeoCoordinate;
  destination: GeoCoordinate;
}

export function BackhaulMatchingTab({ loads }: { loads: MarketplaceLoad[] }) {
  const corridors = useMemo<DerivedCorridor[]>(() => {
    const seen = new Set<string>();
    const out: DerivedCorridor[] = [];
    for (const l of loads) {
      const originLabel = l.pickupLabel || `${l.pickup.lat.toFixed(3)}, ${l.pickup.lng.toFixed(3)}`;
      const destLabel = l.deliveryLabel || `${l.delivery.lat.toFixed(3)}, ${l.delivery.lng.toFixed(3)}`;
      const key = `${originLabel}->${destLabel}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        key,
        label: `${originLabel} → ${destLabel}`,
        origin: l.pickup,
        destination: l.delivery,
      });
    }
    return out;
  }, [loads]);

  const [selectedCorridorKey, setSelectedCorridorKey] = useState<string | null>(null);
  const [truckCapacityTons, setTruckCapacityTons] = useState(20);
  const [vehicleTypeName, setVehicleTypeName] = useState("");
  const [maxDetourKm, setMaxDetourKm] = useState(120);
  const [carrierAvailable, setCarrierAvailable] = useState(true);
  const [selectedLoadId, setSelectedLoadId] = useState<number | null>(null);

  const preset =
    corridors.find((p) => p.key === selectedCorridorKey) ?? corridors[0] ?? null;

  const matches = useMemo(
    () =>
      preset
        ? findBackhaulAndCorridorMatches(loads, {
            currentOrigin: preset.origin,
            currentDestination: preset.destination,
            truckCapacityTons,
            vehicleTypeName,
            carrierAvailable,
            maxDetourKm,
          })
        : [],
    [loads, preset, truckCapacityTons, vehicleTypeName, carrierAvailable, maxDetourKm]
  );

  const activeMatch = matches.find((m) => m.load.id === selectedLoadId) ?? matches[0] ?? null;

  if (corridors.length === 0 || !preset) {
    return (
      <Card size="small">
        <Empty description="No live freight corridors available for backhaul matching yet." />
      </Card>
    );
  }

  return (
    <Space direction="vertical" size={14} style={{ width: "100%" }}>
      <Card size="small" title="Backhaul & Corridor Match Parameters">
        <Row gutter={[12, 10]} align="middle">
          <Col xs={24} md={8}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Primary Trip Corridor
            </Typography.Text>
            <Select
              style={{ width: "100%" }}
              value={preset.key}
              onChange={setSelectedCorridorKey}
              options={corridors.map((p) => ({ label: p.label, value: p.key }))}
            />
          </Col>
          <Col xs={8} md={4}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Truck Capacity (T)
            </Typography.Text>
            <InputNumber
              style={{ width: "100%" }}
              min={1}
              max={60}
              value={truckCapacityTons}
              onChange={(v) => setTruckCapacityTons(Number(v ?? 20))}
            />
          </Col>
          <Col xs={8} md={5}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Vehicle Type
            </Typography.Text>
            <Select
              style={{ width: "100%" }}
              value={vehicleTypeName}
              onChange={setVehicleTypeName}
              options={[
                { label: "Any", value: "" },
                { label: "10-Wheeler", value: "10-Wheeler" },
                { label: "12-Wheeler", value: "12-Wheeler" },
                { label: "Container Truck", value: "Container" },
                { label: "Flatbed Trailer", value: "Trailer" },
              ]}
            />
          </Col>
          <Col xs={8} md={4}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Max Detour (km)
            </Typography.Text>
            <InputNumber
              style={{ width: "100%" }}
              min={10}
              max={300}
              value={maxDetourKm}
              onChange={(v) => setMaxDetourKm(Number(v ?? 120))}
            />
          </Col>
          <Col xs={24} md={3}>
            <Space size={6} style={{ marginTop: 18 }}>
              <Switch size="small" checked={carrierAvailable} onChange={setCarrierAvailable} />
              <Typography.Text style={{ fontSize: 12 }}>Available</Typography.Text>
            </Space>
          </Col>
        </Row>
      </Card>

      <Row gutter={[14, 14]}>
        <Col xs={24} lg={11}>
          <Card size="small" title={`Ranked Return & Corridor Matches (${matches.length})`}>
            <Table<BackhaulMatchResult>
              size="small"
              rowKey={(r) => r.load.id}
              pagination={{ pageSize: 6 }}
              dataSource={matches}
              onRow={(rec) => ({
                onClick: () => setSelectedLoadId(rec.load.id),
                style: { cursor: "pointer" },
              })}
              columns={[
                {
                  title: "Score",
                  width: 68,
                  render: (_, r) => (
                    <Tag color={r.matchScore >= 75 ? "green" : r.matchScore >= 50 ? "blue" : "orange"}>
                      {r.matchScore}/100
                    </Tag>
                  ),
                },
                {
                  title: "Load & Match Reason",
                  render: (_, r) => (
                    <div>
                      <Typography.Text strong>{r.load.code}</Typography.Text>{" "}
                      {r.isReturnLoad && <Tag color="purple">Return</Tag>}
                      <div style={{ fontSize: 11, color: color.CONTENT }}>{r.reason}</div>
                    </div>
                  ),
                },
                {
                  title: "Detour",
                  width: 72,
                  render: (_, r) => `${r.detourKm} km`,
                },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} lg={13}>
          <Card size="small" title="Selected Backhaul Route Preview">
            <MapCanvas
              height={400}
              persistKey="backhaul-match"
              markers={[
                {
                  id: "orig",
                  lat: preset.origin.lat,
                  lng: preset.origin.lng,
                  title: "Trip Origin",
                  color: color.SECONDARY,
                  pinLabel: "O",
                },
                {
                  id: "dest",
                  lat: preset.destination.lat,
                  lng: preset.destination.lng,
                  title: "Trip Destination",
                  color: color.DARK,
                  pinLabel: "D",
                },
                ...(activeMatch
                  ? [
                      {
                        id: "match-p",
                        lat: activeMatch.load.pickup.lat,
                        lng: activeMatch.load.pickup.lng,
                        title: `Match Pickup: ${activeMatch.load.code}`,
                        subtitle: `${activeMatch.load.pickupLabel} (${activeMatch.load.weightTons}T)`,
                        color: color.SUCCESS,
                        pinLabel: "P",
                      },
                      {
                        id: "match-d",
                        lat: activeMatch.load.delivery.lat,
                        lng: activeMatch.load.delivery.lng,
                        title: `Match Drop: ${activeMatch.load.code}`,
                        subtitle: activeMatch.load.deliveryLabel,
                        color: color.PRIMARY,
                        pinLabel: "L",
                      },
                    ]
                  : []),
              ]}
              routePoints={
                activeMatch
                  ? [activeMatch.load.pickup, activeMatch.load.delivery]
                  : [preset.origin, preset.destination]
              }
            />
          </Card>
        </Col>
      </Row>
    </Space>
  );
}
