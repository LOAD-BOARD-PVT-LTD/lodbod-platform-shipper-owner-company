"use client";

import React, { useMemo, useState } from "react";
import {
  AimOutlined,
  CarOutlined,
  CompassOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  PhoneOutlined,
  ReloadOutlined,
  SearchOutlined,
  UserOutlined,
} from "@ant-design/icons";
import {
  Badge,
  Button,
  Card,
  Col,
  Descriptions,
  Empty,
  Input,
  List,
  Row,
  Segmented,
  Space,
  Switch,
  Tag,
  Typography,
} from "antd";
import dayjs from "dayjs";
import Link from "next/link";
import type { VehicleLocationPoint } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import MapCanvas from "@/features/shared/components/MapCanvas";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { useRealtimeTracking } from "../hooks/useRealtimeTracking";

export type TrackingStatusFilter = "ALL" | "EN_ROUTE" | "PARKED" | "OFF_DUTY";

function normalizeVehicleFilterBucket(status?: string): Exclude<TrackingStatusFilter, "ALL"> {
  const s = (status ?? "").toUpperCase();
  if (s === "EN_ROUTE" || s === "JOURNEY_STARTED" || s === "RESUME_JOURNEY") {
    return "EN_ROUTE";
  }
  if (s === "OFF_DUTY" || s === "MAINTENANCE") {
    return "OFF_DUTY";
  }
  return "PARKED";
}

function headingToCompass(heading: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const normalized = ((heading % 360) + 360) % 360;
  return dirs[Math.round(normalized / 45) % 8];
}

export function LiveTrackingView({
  initialVehicles,
}: {
  initialVehicles?: VehicleLocationPoint[];
}) {
  const {
    vehicles,
    selectedVehicle,
    setSelectedVehicleId,
    connectionState,
    loadingSnapshot,
    lastEventAt,
    backendDriver,
    tileUrl,
    refreshSnapshot,
  } = useRealtimeTracking({ initialVehicles });

  const [statusFilter, setStatusFilter] = useState<TrackingStatusFilter>("ALL");
  const [searchText, setSearchText] = useState("");
  const [followVehicle, setFollowVehicle] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const filteredVehicles = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return vehicles.filter((v) => {
      const bucket = normalizeVehicleFilterBucket(v.status);
      if (statusFilter !== "ALL" && bucket !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        v.vehicleNumber.toLowerCase().includes(q) ||
        (v.driverName ?? "").toLowerCase().includes(q) ||
        (v.vehicleOwnerName ?? "").toLowerCase().includes(q)
      );
    });
  }, [vehicles, statusFilter, searchText]);

  const activeVehicle = useMemo(() => {
    if (selectedVehicle) return selectedVehicle;
    return filteredVehicles[0] ?? null;
  }, [selectedVehicle, filteredVehicles]);

  const mapCenter = useMemo(() => {
    if (followVehicle && activeVehicle) {
      return { lat: activeVehicle.latitude, lng: activeVehicle.longitude };
    }
    if (filteredVehicles.length > 0) {
      const avgLat =
        filteredVehicles.reduce((sum, v) => sum + v.latitude, 0) / filteredVehicles.length;
      const avgLng =
        filteredVehicles.reduce((sum, v) => sum + v.longitude, 0) / filteredVehicles.length;
      return { lat: avgLat, lng: avgLng };
    }
    return { lat: 27.671041, lng: 85.307422 };
  }, [followVehicle, activeVehicle, filteredVehicles]);

  const handleSelectVehicle = (v: VehicleLocationPoint) => {
    setSelectedVehicleId(v.vehicleId);
  };

  const counts = useMemo(() => {
    const summary = { ALL: vehicles.length, EN_ROUTE: 0, PARKED: 0, OFF_DUTY: 0 };
    for (const v of vehicles) {
      summary[normalizeVehicleFilterBucket(v.status)] += 1;
    }
    return summary;
  }, [vehicles]);

  const containerStyle: React.CSSProperties = isFullscreen
    ? {
        position: "fixed",
        inset: 0,
        zIndex: 1050,
        backgroundColor: color.LIGHT,
        padding: 16,
        overflowY: "auto",
      }
    : {};

  return (
    <div style={containerStyle}>
      <PageHeader
        title="Live Fleet Tracking"
        subtitle="Real-time GPS telemetry across active and parked fleet vehicles"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Live Tracking" }]}
        extra={
          <Space wrap>
            <Tag
              color={
                connectionState === "connected"
                  ? "success"
                  : connectionState === "error"
                  ? "error"
                  : connectionState === "disconnected"
                  ? "default"
                  : "processing"
              }
            >
              <Badge
                status={
                  connectionState === "connected"
                    ? "processing"
                    : connectionState === "error"
                    ? "error"
                    : "default"
                }
                text={`Stream: ${connectionState.toUpperCase()} (${backendDriver})`}
              />
            </Tag>
            {lastEventAt && (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Last pulse: {dayjs(lastEventAt).format("HH:mm:ss")}
              </Typography.Text>
            )}
            <Button
              icon={<ReloadOutlined />}
              loading={loadingSnapshot}
              onClick={() => void refreshSnapshot()}
            >
              Sync Snapshot
            </Button>
            <Button
              icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
              onClick={() => setIsFullscreen((f) => !f)}
            >
              {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
            </Button>
          </Space>
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={7}>
          <Card
            size="small"
            title={
              <Space>
                <CarOutlined style={{ color: color.PRIMARY }} />
                <span>Vehicles ({filteredVehicles.length})</span>
              </Space>
            }
            styles={{ body: { padding: 12 } }}
            style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}
          >
            <Space direction="vertical" style={{ width: "100%", marginBottom: 12 }} size={10}>
              <Input
                allowClear
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                prefix={<SearchOutlined style={{ color: color.LIGHT_GRAY }} />}
                placeholder="Search plate, driver, owner..."
              />
              <Segmented
                block
                size="small"
                value={statusFilter}
                onChange={(val) => setStatusFilter(val as TrackingStatusFilter)}
                options={[
                  { label: `All (${counts.ALL})`, value: "ALL" },
                  { label: `En Route (${counts.EN_ROUTE})`, value: "EN_ROUTE" },
                  { label: `Parked (${counts.PARKED})`, value: "PARKED" },
                  { label: `Off Duty (${counts.OFF_DUTY})`, value: "OFF_DUTY" },
                ]}
              />
            </Space>

            {filteredVehicles.length === 0 ? (
              <Empty description="No matching vehicles" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            ) : (
              <List
                size="small"
                dataSource={filteredVehicles}
                style={{ maxHeight: isFullscreen ? "62vh" : 430, overflowY: "auto" }}
                renderItem={(v) => {
                  const isSelected = activeVehicle?.vehicleId === v.vehicleId;
                  return (
                    <List.Item
                      onClick={() => handleSelectVehicle(v)}
                      style={{
                        cursor: "pointer",
                        padding: "10px 12px",
                        borderRadius: 8,
                        marginBottom: 6,
                        border: `1px solid ${isSelected ? color.PRIMARY : color.BORDER_GREY}`,
                        backgroundColor: isSelected ? "#FFF6F2" : color.WHITE,
                      }}
                    >
                      <div style={{ width: "100%" }}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          <Typography.Text strong style={{ color: color.TEXT_COLOR }}>
                            {v.vehicleNumber}
                          </Typography.Text>
                          <StatusTag status={v.status} />
                        </div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            marginTop: 4,
                            fontSize: 12,
                            color: color.TEXT,
                          }}
                        >
                          <span>
                            <UserOutlined /> {v.driverName || "Unassigned"}
                          </span>
                          <span style={{ fontWeight: 600 }}>{Math.round(v.speed)} km/h</span>
                        </div>
                      </div>
                    </List.Item>
                  );
                }}
              />
            )}
          </Card>
        </Col>

        <Col xs={24} lg={17}>
          <Space direction="vertical" style={{ width: "100%" }} size={16}>
            <Card
              styles={{ body: { padding: 12 } }}
              style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 10,
                  flexWrap: "wrap",
                  gap: 8,
                }}
              >
                <Space>
                  <AimOutlined style={{ color: color.PRIMARY }} />
                  <Typography.Text strong>
                    {activeVehicle
                      ? `Tracking: ${activeVehicle.vehicleNumber}`
                      : "Fleet Telemetry Map"}
                  </Typography.Text>
                </Space>
                <Space>
                  <Typography.Text style={{ fontSize: 13 }}>Follow Selected Vehicle</Typography.Text>
                  <Switch
                    checked={followVehicle}
                    onChange={(checked) => setFollowVehicle(checked)}
                  />
                  {activeVehicle && (
                    <Button
                      size="small"
                      icon={<AimOutlined />}
                      onClick={() => setSelectedVehicleId(activeVehicle.vehicleId)}
                    >
                      Center
                    </Button>
                  )}
                </Space>
              </div>

              <MapCanvas
                center={mapCenter}
                zoom={activeVehicle && followVehicle ? 13 : 8}
                height={isFullscreen ? "56vh" : 430}
                tileUrl={tileUrl}
                vehicles={filteredVehicles}
                onSelectVehicle={handleSelectVehicle}
              />
            </Card>

            <Card
              size="small"
              title="Live Telemetry Panel"
              styles={{ body: { padding: 16 } }}
              style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}
            >
              {activeVehicle ? (
                <Descriptions
                  size="small"
                  column={{ xs: 1, sm: 2, md: 3 }}
                  bordered
                >
                  <Descriptions.Item label="Vehicle Number">
                    <Typography.Text strong>{activeVehicle.vehicleNumber}</Typography.Text>
                  </Descriptions.Item>
                  <Descriptions.Item label="Vehicle Type">
                    {activeVehicle.vehicleTypeName || "—"}
                  </Descriptions.Item>
                  <Descriptions.Item label="Status">
                    <StatusTag status={activeVehicle.status} />
                  </Descriptions.Item>
                  <Descriptions.Item label="Current Speed">
                    <Tag color={activeVehicle.speed > 65 ? "error" : "blue"}>
                      {Math.round(activeVehicle.speed)} km/h
                    </Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="Heading">
                    <Space size={4}>
                      <CompassOutlined />
                      <span>
                        {Math.round(activeVehicle.heading)}° ({headingToCompass(activeVehicle.heading)})
                      </span>
                    </Space>
                  </Descriptions.Item>
                  <Descriptions.Item label="Coordinates">
                    {activeVehicle.latitude.toFixed(5)}, {activeVehicle.longitude.toFixed(5)}
                  </Descriptions.Item>
                  <Descriptions.Item label="Driver">
                    {activeVehicle.driverName || "Unassigned"}
                  </Descriptions.Item>
                  <Descriptions.Item label="Driver Contact">
                    {activeVehicle.driverContact ? (
                      <Space size={4}>
                        <PhoneOutlined />
                        <span>{activeVehicle.driverContact}</span>
                      </Space>
                    ) : (
                      "—"
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item label="Last Updated">
                    {dayjs(activeVehicle.lastUpdated).format("YYYY-MM-DD HH:mm:ss")}
                  </Descriptions.Item>
                  <Descriptions.Item label="Owner">
                    {activeVehicle.vehicleOwnerName || "—"}
                  </Descriptions.Item>
                  <Descriptions.Item label="Active Trip">
                    {activeVehicle.tripId ? (
                      <Link href={`/trip/details/${activeVehicle.tripId}`}>
                        Trip #{activeVehicle.tripId} ({activeVehicle.tripStatus ?? "active"})
                      </Link>
                    ) : (
                      "No active trip"
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item label="Checkpoint Arrival">
                    <Tag color={activeVehicle.locationReach ? "success" : "default"}>
                      {activeVehicle.locationReach ? "Arrived at Destination" : "In Transit"}
                    </Tag>
                  </Descriptions.Item>
                </Descriptions>
              ) : (
                <Empty description="Select a vehicle on the map or list to inspect telemetry" />
              )}
            </Card>
          </Space>
        </Col>
      </Row>
    </div>
  );
}

export default LiveTrackingView;
