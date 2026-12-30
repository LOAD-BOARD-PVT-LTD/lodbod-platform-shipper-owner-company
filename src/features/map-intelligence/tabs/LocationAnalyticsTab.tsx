"use client";

import React, { useMemo, useState } from "react";
import { Card, Col, Row, Segmented, Space, Statistic, Table, Tag } from "antd";
import { computeLocationAnalytics } from "@/core/geo/analyticsEngine";
import type { MarketplaceLoad, MarketplaceTruck } from "@/core/geo/types";
import { color } from "@/core/theme/tokens";
import MapCanvas from "@/features/shared/components/MapCanvas";

export function LocationAnalyticsTab({
  loads,
  trucks,
}: {
  loads: MarketplaceLoad[];
  trucks: MarketplaceTruck[];
}) {
  const [heatMode, setHeatMode] = useState<"shipments" | "vehicles" | "both">("both");

  const summary = useMemo(
    () => computeLocationAnalytics(loads, trucks),
    [loads, trucks]
  );

  const visibleHeatPoints = useMemo(() => {
    if (heatMode === "shipments") return summary.shipmentHeatPoints;
    if (heatMode === "vehicles") return summary.vehicleHeatPoints;
    return [...summary.shipmentHeatPoints, ...summary.vehicleHeatPoints];
  }, [heatMode, summary]);

  return (
    <Space direction="vertical" size={14} style={{ width: "100%" }}>
      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Total Shipments" value={summary.totalShipments} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              title="Fleet Utilization"
              value={summary.vehicleUtilizationPct}
              suffix="%"
              valueStyle={{ color: color.SUCCESS }}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              title="Est. Empty Running"
              value={summary.estimatedEmptyRunningPct}
              suffix="%"
              valueStyle={{ color: color.WARNING }}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Active Vehicles" value={`${summary.activeVehicles}/${summary.totalVehicles}`} />
          </Card>
        </Col>
      </Row>

      <Row gutter={[14, 14]}>
        <Col xs={24} lg={13}>
          <Card
            size="small"
            title="Geographic Density Heatmap"
            extra={
              <Segmented
                size="small"
                value={heatMode}
                onChange={(v) => setHeatMode(v as "shipments" | "vehicles" | "both")}
                options={[
                  { label: "Both", value: "both" },
                  { label: "Shipments", value: "shipments" },
                  { label: "Vehicles", value: "vehicles" },
                ]}
              />
            }
          >
            <MapCanvas
              center={{ lat: 27.6, lng: 85.1 }}
              zoom={7}
              height={390}
              persistKey="analytics-heatmap"
              heatPoints={visibleHeatPoints}
            />
          </Card>
        </Col>
        <Col xs={24} lg={11}>
          <Card size="small" title="High-Demand Freight Corridors">
            <Table
              size="small"
              rowKey="corridorKey"
              pagination={false}
              dataSource={summary.topCorridors}
              columns={[
                {
                  title: "Corridor",
                  render: (_, r) => `${r.origin} → ${r.destination}`,
                },
                { title: "Loads", dataIndex: "shipmentCount", width: 64 },
                { title: "Avg Dist", render: (_, r) => `${r.avgDistanceKm} km`, width: 88 },
                { title: "Avg Time", render: (_, r) => `${r.avgTravelHours}h`, width: 78 },
                {
                  title: "Delay",
                  width: 68,
                  render: (_, r) => (
                    <Tag color={r.delayRatePct > 20 ? "red" : "green"}>{r.delayRatePct}%</Tag>
                  ),
                },
              ]}
            />
          </Card>
        </Col>
      </Row>

      <Card size="small" title="Regional Province Distribution">
        <Table
          size="small"
          rowKey="region"
          pagination={false}
          dataSource={summary.regionalDistribution}
          columns={[
            { title: "Province", dataIndex: "region" },
            { title: "Shipments", dataIndex: "shipments" },
            { title: "Vehicles", dataIndex: "vehicles" },
            { title: "Demand Share", render: (_, r) => `${r.sharePct}%` },
          ]}
        />
      </Card>
    </Space>
  );
}
