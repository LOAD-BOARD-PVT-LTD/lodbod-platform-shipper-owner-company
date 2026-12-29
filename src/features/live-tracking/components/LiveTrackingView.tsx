"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AimOutlined,
  CarOutlined,
  CompassOutlined,
  DashboardOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  PhoneOutlined,
  ReloadOutlined,
  SearchOutlined,
  UserOutlined,
  WifiOutlined,
} from "@ant-design/icons";
import {
  Alert,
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
  Select,
  Space,
  Statistic,
  Switch,
  Tag,
  Typography,
} from "antd";
import dayjs from "dayjs";
import Link from "next/link";
import type { GeoCoordinate, VehicleLocationPoint } from "@/core/contracts/domain";
import { color, elevation } from "@/core/theme/tokens";
import MapCanvas from "@/features/shared/components/MapCanvas";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import {
  normalizeRouteCoords,
  useRealtimeTracking,
} from "../hooks/useRealtimeTracking";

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
    isPollingFallback,
    loadingSnapshot,
    lastEventAt,
    lastPolledAt,
    backendDriver,
    tileUrl,
    refreshSnapshot,
  } = useRealtimeTracking({ initialVehicles });

  const [statusFilter, setStatusFilter] = useState<TrackingStatusFilter>("ALL");
  const [vehicleNoFilter, setVehicleNoFilter] = useState<string>("");
  const [driverFilter, setDriverFilter] = useState<string>("");
  const [followVehicle, setFollowVehicle] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [routePoints, setRoutePoints] = useState<GeoCoordinate[]>([]);
  const [isOffline, setIsOffline] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    queueMicrotask(() => {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOffline(true);
      }
    });
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const uniqueVehicleNumbers = useMemo(
    () =>
      Array.from(new Set(vehicles.map((v) => v.vehicleNumber).filter(Boolean))).sort(),
    [vehicles]
  );

  const uniqueDrivers = useMemo(
    () =>
      Array.from(
        new Set(vehicles.map((v) => v.driverName).filter((d): d is string => Boolean(d)))
      ).sort(),
    [vehicles]
  );

  const filteredVehicles = useMemo(() => {
    const vq = vehicleNoFilter.trim().toLowerCase();
    const dq = driverFilter.trim().toLowerCase();
    return vehicles.filter((v) => {
      const bucket = normalizeVehicleFilterBucket(v.status);
      if (statusFilter !== "ALL" && bucket !== statusFilter) {
        return false;
      }
      if (vq && !v.vehicleNumber.toLowerCase().includes(vq)) {
        return false;
      }
      if (dq && !(v.driverName ?? "").toLowerCase().includes(dq)) {
        return false;
      }
      return true;
    });
  }, [vehicles, statusFilter, vehicleNoFilter, driverFilter]);

  const activeVehicle = useMemo(() => {
    if (selectedVehicle && filteredVehicles.some((v) => v.vehicleId === selectedVehicle.vehicleId)) {
      return selectedVehicle;
    }
    return filteredVehicles[0] ?? null;
  }, [selectedVehicle, filteredVehicles]);

  const activeTripId = activeVehicle?.tripId ?? null;

  useEffect(() => {
    let active = true;
    if (!activeTripId) {
      queueMicrotask(() => {
        if (active) setRoutePoints([]);
      });
      return () => {
        active = false;
      };
    }

    (async () => {
      const res = await bffProxy<unknown>(`trip/coords/${activeTripId}`);
      if (!active) return;
      if (res.success && res.data) {
        setRoutePoints(normalizeRouteCoords(res.data));
      } else {
        setRoutePoints([]);
      }
    })();

    return () => {
      active = false;
    };
  }, [activeTripId]);

  const routeMarkers = useMemo(() => {
    if (routePoints.length < 2) return [];
    const start = routePoints[0];
    const end = routePoints[routePoints.length - 1];
    return [
      {
        id: "route-start",
        lat: start.lat,
        lng: start.lng,
        title: "Trip Origin",
        subtitle: activeVehicle?.vehicleNumber,
        color: color.INFO,
      },
      {
        id: "route-end",
        lat: end.lat,
        lng: end.lng,
        title: "Trip Destination",
        subtitle: activeVehicle?.vehicleNumber,
        color: color.SUCCESS,
      },
    ];
  }, [routePoints, activeVehicle?.vehicleNumber]);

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

  const resetFilters = () => {
    setStatusFilter("ALL");
    setVehicleNoFilter("");
    setDriverFilter("");
  };

  const counts = useMemo(() => {
    const summary = { ALL: vehicles.length, EN_ROUTE: 0, PARKED: 0, OFF_DUTY: 0 };
    for (const v of vehicles) {
      summary[normalizeVehicleFilterBucket(v.status)] += 1;
    }
    return summary;
  }, [vehicles]);

  const lastPulse = lastEventAt ?? lastPolledAt;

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
                  ? "warning"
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
                text={
                  isPollingFallback
                    ? `Polling Fallback (${backendDriver})`
                    : `Stream: ${connectionState.toUpperCase()} (${backendDriver})`
                }
              />
            </Tag>
            {lastPulse && (
              <Typography.Text
                type="secondary"
                style={{ fontSize: 12, fontVariantNumeric: "tabular-nums" }}
              >
                Last pulse: {dayjs(lastPulse).format("HH:mm:ss")}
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

      {isOffline && (
        <Alert
          type="error"
          showIcon
          icon={<WifiOutlined />}
          message="Browser is offline"
          description="Live GPS stream and snapshot polling are paused until network connectivity is restored."
          style={{ marginBottom: 16 }}
        />
      )}

      {!isOffline && isPollingFallback && (
        <Alert
          type="warning"
          showIcon
          message="WebSocket stream unavailable — polling fallback active"
          description="Vehicle coordinates are automatically refreshing every 15 seconds via REST snapshot."
          style={{ marginBottom: 16 }}
        />
      )}

      <Card
        size="small"
        styles={{ body: { padding: 12 } }}
        style={{
          marginBottom: 16,
          borderRadius: 12,
          borderColor: color.BORDER_GREY,
          boxShadow: elevation.CARD_SHADOW,
        }}
      >
        <Row gutter={[12, 12]} align="middle">
          <Col xs={24} sm={12} md={7}>
            <Select
              allowClear
              showSearch
              value={vehicleNoFilter || undefined}
              onChange={(val) => setVehicleNoFilter(val ?? "")}
              placeholder="Filter by Vehicle No."
              style={{ width: "100%" }}
              options={uniqueVehicleNumbers.map((num) => ({ label: num, value: num }))}
            />
          </Col>
          <Col xs={24} sm={12} md={7}>
            <Select
              allowClear
              showSearch
              value={driverFilter || undefined}
              onChange={(val) => setDriverFilter(val ?? "")}
              placeholder="Filter by Driver"
              style={{ width: "100%" }}
              options={uniqueDrivers.map((d) => ({ label: d, value: d }))}
            />
          </Col>
          <Col xs={24} sm={16} md={7}>
            <Segmented
              block
              size="middle"
              value={statusFilter}
              onChange={(val) => setStatusFilter(val as TrackingStatusFilter)}
              options={[
                { label: `All (${counts.ALL})`, value: "ALL" },
                { label: `En Route (${counts.EN_ROUTE})`, value: "EN_ROUTE" },
                { label: `Parked (${counts.PARKED})`, value: "PARKED" },
                { label: `Off (${counts.OFF_DUTY})`, value: "OFF_DUTY" },
              ]}
            />
          </Col>
          <Col xs={24} sm={8} md={3} style={{ textAlign: "right" }}>
            <Button
              block
              onClick={resetFilters}
              disabled={!vehicleNoFilter && !driverFilter && statusFilter === "ALL"}
            >
              Reset
            </Button>
          </Col>
        </Row>
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}>
          <Card
            size="small"
            title={
              <Space>
                <CarOutlined style={{ color: color.PRIMARY }} />
                <span>Fleet Vehicles ({filteredVehicles.length})</span>
              </Space>
            }
            styles={{ body: { padding: 12 } }}
            style={{
              borderRadius: 12,
              borderColor: color.BORDER_GREY,
              boxShadow: elevation.CARD_SHADOW,
            }}
          >
            <Input
              allowClear
              value={vehicleNoFilter}
              onChange={(e) => setVehicleNoFilter(e.target.value)}
              prefix={<SearchOutlined style={{ color: color.LIGHT_GRAY }} />}
              placeholder="Quick search plate..."
              style={{ marginBottom: 12 }}
            />

            {filteredVehicles.length === 0 ? (
              <Empty
                description="No vehicles match current filters"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              >
                <Button size="small" onClick={resetFilters}>
                  Clear Filters
                </Button>
              </Empty>
            ) : (
              <List
                size="small"
                dataSource={filteredVehicles}
                style={{ maxHeight: isFullscreen ? "62vh" : 470, overflowY: "auto" }}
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
                            marginTop: 6,
                            fontSize: 12,
                            color: color.TEXT,
                          }}
                        >
                          <span>
                            <UserOutlined /> {v.driverName || "Unassigned"}
                          </span>
                          <span style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                            {Math.round(v.speed)} km/h
                          </span>
                        </div>
                      </div>
                    </List.Item>
                  );
                }}
              />
            )}
          </Card>
        </Col>

        <Col xs={24} lg={16}>
          <Space direction="vertical" style={{ width: "100%" }} size={16}>
            <Card
              styles={{ body: { padding: 12 } }}
              style={{
                borderRadius: 12,
                borderColor: color.BORDER_GREY,
                boxShadow: elevation.CARD_SHADOW,
              }}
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
                  {activeVehicle && <StatusTag status={activeVehicle.status} />}
                </Space>
                <Space>
                  <Typography.Text style={{ fontSize: 13 }}>Follow Selected</Typography.Text>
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
                height={isFullscreen ? "54vh" : 420}
                tileUrl={tileUrl}
                vehicles={filteredVehicles}
                markers={routeMarkers}
                routePoints={routePoints}
                onSelectVehicle={handleSelectVehicle}
              />
            </Card>

            {activeVehicle ? (
              <>
                <Row gutter={[12, 12]}>
                  <Col xs={12} sm={6}>
                    <Card
                      size="small"
                      style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}
                    >
                      <Statistic
                        title="Speed"
                        value={Math.round(activeVehicle.speed)}
                        suffix="km/h"
                        prefix={<DashboardOutlined style={{ color: color.PRIMARY }} />}
                        valueStyle={{
                          fontSize: 20,
                          fontWeight: 700,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      />
                    </Card>
                  </Col>
                  <Col xs={12} sm={6}>
                    <Card
                      size="small"
                      style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}
                    >
                      <Statistic
                        title="Heading"
                        value={`${Math.round(activeVehicle.heading)}°`}
                        suffix={headingToCompass(activeVehicle.heading)}
                        prefix={<CompassOutlined style={{ color: color.INFO }} />}
                        valueStyle={{
                          fontSize: 20,
                          fontWeight: 700,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      />
                    </Card>
                  </Col>
                  <Col xs={12} sm={6}>
                    <Card
                      size="small"
                      style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}
                    >
                      <Statistic
                        title="Trip Status"
                        value={activeVehicle.tripStatus ? activeVehicle.tripStatus.replace(/_/g, " ") : "Idle"}
                        valueStyle={{ fontSize: 16, fontWeight: 700, textTransform: "capitalize" }}
                      />
                    </Card>
                  </Col>
                  <Col xs={12} sm={6}>
                    <Card
                      size="small"
                      style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}
                    >
                      <Statistic
                        title="Driver"
                        value={activeVehicle.driverName || "Unassigned"}
                        valueStyle={{ fontSize: 16, fontWeight: 700 }}
                      />
                    </Card>
                  </Col>
                </Row>

                <Card
                  size="small"
                  title="Live Telemetry Details"
                  styles={{ body: { padding: 16 } }}
                  style={{
                    borderRadius: 12,
                    borderColor: color.BORDER_GREY,
                    boxShadow: elevation.CARD_SHADOW,
                  }}
                >
                  <Descriptions size="small" column={{ xs: 1, sm: 2, md: 3 }} bordered>
                    <Descriptions.Item label="Vehicle Number">
                      <Typography.Text strong>{activeVehicle.vehicleNumber}</Typography.Text>
                    </Descriptions.Item>
                    <Descriptions.Item label="Vehicle Type">
                      {activeVehicle.vehicleTypeName || "—"}
                    </Descriptions.Item>
                    <Descriptions.Item label="Status">
                      <StatusTag status={activeVehicle.status} />
                    </Descriptions.Item>
                    <Descriptions.Item label="Coordinates">
                      <span style={{ fontVariantNumeric: "tabular-nums" }}>
                        {activeVehicle.latitude.toFixed(5)}, {activeVehicle.longitude.toFixed(5)}
                      </span>
                    </Descriptions.Item>
                    <Descriptions.Item label="Driver Contact">
                      {activeVehicle.driverContact ? (
                        <Space size={4}>
                          <PhoneOutlined />
                          <span style={{ fontVariantNumeric: "tabular-nums" }}>
                            {activeVehicle.driverContact}
                          </span>
                        </Space>
                      ) : (
                        "—"
                      )}
                    </Descriptions.Item>
                    <Descriptions.Item label="Last Updated">
                      <span style={{ fontVariantNumeric: "tabular-nums" }}>
                        {dayjs(activeVehicle.lastUpdated).format("YYYY-MM-DD HH:mm:ss")}
                      </span>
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
                </Card>
              </>
            ) : (
              <Card style={{ borderRadius: 12, borderColor: color.BORDER_GREY }}>
                <Empty description="Select a vehicle on the map or list to inspect telemetry" />
              </Card>
            )}
          </Space>
        </Col>
      </Row>
    </div>
  );
}

export default LiveTrackingView;
