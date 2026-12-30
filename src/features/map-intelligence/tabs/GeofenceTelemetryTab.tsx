"use client";

import React, { useMemo, useState } from "react";
import { CheckCircleOutlined } from "@ant-design/icons";
import { Button, Card, Col, Row, Space, Statistic, Table, Tag, Typography } from "antd";
import type { VehicleLocationPoint } from "@/core/contracts/domain";
import { assessVehicleTelemetry } from "@/core/geo/geofenceEngine";
import type { GeofenceZone, TelemetryAssessment } from "@/core/geo/types";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import MapCanvas from "@/features/shared/components/MapCanvas";

const DEFAULT_ZONES: GeofenceZone[] = [
  { id: "zone-brg-icd", kind: "PICKUP", name: "Birgunj Dry Port ICD", lat: 27.0104, lng: 84.8777, radiusMeters: 1500 },
  { id: "zone-ktm-kalanki", kind: "DELIVERY", name: "Kalanki Freight Hub", lat: 27.6939, lng: 85.2818, radiusMeters: 2000 },
  { id: "zone-mugling", kind: "CHECKPOINT", name: "Mugling Highway Check", lat: 27.8548, lng: 84.5608, radiusMeters: 1200 },
];

export function GeofenceTelemetryTab({
  vehicles,
  zones = DEFAULT_ZONES,
}: {
  vehicles: VehicleLocationPoint[];
  zones?: GeofenceZone[];
}) {
  const [verifiedIds, setVerifiedIds] = useState<number[]>([]);

  const assessments = useMemo<TelemetryAssessment[]>(
    () =>
      vehicles.map((v) =>
        assessVehicleTelemetry({
          vehicleId: v.vehicleId,
          vehicleNumber: v.vehicleNumber,
          position: { lat: v.latitude, lng: v.longitude },
          speedKmh: v.speed,
          timestamp: v.lastUpdated ?? new Date().toISOString(),
          accuracyMeters: (v as { accuracy?: number }).accuracy ?? 12,
          zones,
          plannedRoute: [
            { lat: 27.0104, lng: 84.8777 },
            { lat: 27.4284, lng: 85.0322 },
            { lat: 27.6939, lng: 85.2818 },
          ],
          destination: { lat: 27.6939, lng: 85.2818 },
        })
      ),
    [vehicles, zones]
  );

  const onlineCount = assessments.filter((a) => a.healthStatus === "ONLINE").length;
  const staleCount = assessments.filter((a) => a.healthStatus === "STALE" || a.healthStatus === "OFFLINE").length;
  const spoofingCount = assessments.filter((a) => a.spoofingSignals.length > 0).length;
  const deviatedCount = assessments.filter((a) => a.isDeviated).length;

  return (
    <Space direction="vertical" size={14} style={{ width: "100%" }}>
      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Online GPS" value={onlineCount} valueStyle={{ color: color.SUCCESS }} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Stale / Offline" value={staleCount} valueStyle={{ color: color.WARNING }} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Route Deviations" value={deviatedCount} valueStyle={{ color: color.PRIMARY }} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Spoofing Signals" value={spoofingCount} valueStyle={{ color: color.DANGER }} />
          </Card>
        </Col>
      </Row>

      <Row gutter={[14, 14]}>
        <Col xs={24} lg={13}>
          <Card size="small" title="Geofence Zones & Live Telemetry Health Map">
            <MapCanvas
              height={400}
              persistKey="geofence-monitor"
              vehicles={vehicles}
              checkpoints={zones.map((z, idx) => ({
                id: idx + 1,
                name: `${z.kind}: ${z.name}`,
                lat: z.lat,
                lng: z.lng,
                radiusMeters: z.radiusMeters,
              }))}
              routePoints={[
                { lat: 27.0104, lng: 84.8777 },
                { lat: 27.4284, lng: 85.0322 },
                { lat: 27.6939, lng: 85.2818 },
              ]}
              showRouteTruck={false}
            />
          </Card>
        </Col>
        <Col xs={24} lg={11}>
          <Card size="small" title="Vehicle Health, Deviation & Manual Verification">
            <Table<TelemetryAssessment>
              size="small"
              rowKey="vehicleId"
              pagination={{ pageSize: 6 }}
              dataSource={assessments}
              columns={[
                {
                  title: "Vehicle",
                  render: (_, r) => (
                    <div>
                      <Typography.Text strong>{r.vehicleNumber}</Typography.Text>
                      <div style={{ fontSize: 11, color: color.CONTENT }}>
                        {Math.round(r.speedKmh)} km/h · ETA {r.etaText ?? "—"}
                      </div>
                    </div>
                  ),
                },
                {
                  title: "Status",
                  render: (_, r) => (
                    <Space direction="vertical" size={2}>
                      <Tag
                        color={
                          r.healthStatus === "ONLINE"
                            ? "green"
                            : r.healthStatus === "STALE"
                            ? "orange"
                            : "red"
                        }
                      >
                        {r.healthStatus}
                      </Tag>
                      {r.isDeviated && <Tag color="volcano">Off Route</Tag>}
                      {r.spoofingSignals.length > 0 && <Tag color="red">GPS Alert</Tag>}
                    </Space>
                  ),
                },
                {
                  title: "Verify",
                  width: 96,
                  render: (_, r) =>
                    verifiedIds.includes(r.vehicleId) ? (
                      <Tag color="green" icon={<CheckCircleOutlined />}>
                        Verified
                      </Tag>
                    ) : (
                      <Button
                        size="small"
                        onClick={() => {
                          setVerifiedIds((prev) => [...prev, r.vehicleId]);
                          message.success(`Manual location verification recorded for ${r.vehicleNumber}.`);
                        }}
                      >
                        Confirm
                      </Button>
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
