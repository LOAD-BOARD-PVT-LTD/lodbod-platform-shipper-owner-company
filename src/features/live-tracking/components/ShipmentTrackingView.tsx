"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircleFilled,
  CompassOutlined,
  DashboardOutlined,
  EnvironmentOutlined,
  FilterOutlined,
  PhoneOutlined,
  ReloadOutlined,
  WifiOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  Empty,
  Input,
  Row,
  Select,
  Space,
  Statistic,
  Tag,
  Typography,
} from "antd";
import dayjs from "dayjs";
import Link from "next/link";
import type { GeoCoordinate, TripDto, VehicleLocationPoint } from "@/core/contracts/domain";
import { color, elevation } from "@/core/theme/tokens";
import { normalizeTrip } from "@/features/fleet/api/fleetNormalizers";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import MapCanvas from "@/features/shared/components/MapCanvas";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import {
  normalizeRouteCoords,
  useRealtimeTracking,
} from "../hooks/useRealtimeTracking";

export function ShipmentTrackingView({
  initialTrips,
  initialVehicleLocations,
}: {
  initialTrips: TripDto[];
  initialVehicleLocations: VehicleLocationPoint[];
}) {
  const [trips, setTrips] = useState<TripDto[]>(initialTrips);
  const [refreshingTrips, setRefreshingTrips] = useState(false);

  const {
    vehicles,
    connectionState,
    isPollingFallback,
    loadingSnapshot,
    tileUrl,
    refreshSnapshot,
  } = useRealtimeTracking({
    initialVehicles: initialVehicleLocations,
    autoFetchSnapshot: initialVehicleLocations.length === 0,
  });

  const [selectedTripId, setSelectedTripId] = useState<number | null>(
    initialTrips[0]?.tripId ?? null
  );
  const [filterOpen, setFilterOpen] = useState(false);
  const [tripCodeFilter, setTripCodeFilter] = useState("");
  const [vehicleFilter, setVehicleFilter] = useState("");
  const [driverFilter, setDriverFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [routeFilter, setRouteFilter] = useState("");
  const [fetchedRouteCoords, setFetchedRouteCoords] = useState<GeoCoordinate[]>([]);
  const [isOffline, setIsOffline] = useState<boolean>(false);

  const [appliedFilters, setAppliedFilters] = useState({
    tripCode: "",
    vehicleNumber: "",
    driverName: "",
    status: "",
    routeText: "",
  });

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

  const refreshShipments = useCallback(async () => {
    setRefreshingTrips(true);
    try {
      const [trackRes] = await Promise.all([
        bffProxy<unknown>("trip/shipment-track", { query: { page: 1, limit: 50 } }),
        refreshSnapshot(),
      ]);
      if (trackRes.success && trackRes.data) {
        const nextTrips = unwrapList<unknown>(trackRes.data, [
          "items",
          "trips",
          "shipments",
          "data",
        ]).map(normalizeTrip);
        if (nextTrips.length > 0 || initialTrips.length === 0) {
          setTrips(nextTrips);
        }
      }
    } finally {
      setRefreshingTrips(false);
    }
  }, [refreshSnapshot, initialTrips.length]);

  useEffect(() => {
    let active = true;
    if (initialTrips.length === 0) {
      (async () => {
        const trackRes = await bffProxy<unknown>("trip/shipment-track", {
          query: { page: 1, limit: 50 },
        });
        if (active && trackRes.success && trackRes.data) {
          const nextTrips = unwrapList<unknown>(trackRes.data, [
            "items",
            "trips",
            "shipments",
            "data",
          ]).map(normalizeTrip);
          if (nextTrips.length > 0) {
            setTrips(nextTrips);
          }
        }
      })();
    }
    return () => {
      active = false;
    };
  }, [initialTrips.length]);

  useEffect(() => {
    if (!isPollingFallback) return;
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      void refreshShipments();
    }, 20_000);
    return () => clearInterval(timer);
  }, [isPollingFallback, refreshShipments]);

  const vehicleById = useMemo(() => {
    const map = new Map<number, VehicleLocationPoint>();
    for (const v of vehicles) {
      map.set(v.vehicleId, v);
    }
    return map;
  }, [vehicles]);

  const uniqueVehicles = useMemo(
    () => Array.from(new Set(trips.map((t) => t.vehicleNumber).filter(Boolean))).sort(),
    [trips]
  );

  const uniqueDrivers = useMemo(
    () => Array.from(new Set(trips.map((t) => t.driverName).filter(Boolean))).sort(),
    [trips]
  );

  const uniqueStatuses = useMemo(
    () => Array.from(new Set(trips.map((t) => t.status).filter(Boolean))).sort(),
    [trips]
  );

  const filteredTrips = useMemo(() => {
    return trips.filter((t) => {
      if (
        appliedFilters.tripCode &&
        !t.tripCode.toLowerCase().includes(appliedFilters.tripCode.toLowerCase())
      ) {
        return false;
      }
      if (
        appliedFilters.vehicleNumber &&
        !t.vehicleNumber.toLowerCase().includes(appliedFilters.vehicleNumber.toLowerCase())
      ) {
        return false;
      }
      if (
        appliedFilters.driverName &&
        !t.driverName.toLowerCase().includes(appliedFilters.driverName.toLowerCase())
      ) {
        return false;
      }
      if (
        appliedFilters.status &&
        t.status.toLowerCase() !== appliedFilters.status.toLowerCase()
      ) {
        return false;
      }
      if (appliedFilters.routeText) {
        const needle = appliedFilters.routeText.toLowerCase();
        const fromStr = (t.pickupLabel || t.pickupLocation).toLowerCase();
        const toStr = (t.deliveryLabel || t.deliveryLocation).toLowerCase();
        if (!fromStr.includes(needle) && !toStr.includes(needle)) {
          return false;
        }
      }
      return true;
    });
  }, [trips, appliedFilters]);

  const selectedTrip = useMemo(() => {
    return (
      filteredTrips.find((t) => t.tripId === selectedTripId) ??
      filteredTrips[0] ??
      null
    );
  }, [filteredTrips, selectedTripId]);

  const activeTripId = selectedTrip?.tripId ?? null;

  useEffect(() => {
    let active = true;
    if (!activeTripId) {
      queueMicrotask(() => {
        if (active) setFetchedRouteCoords([]);
      });
      return () => {
        active = false;
      };
    }

    (async () => {
      const res = await bffProxy<unknown>(`trip/coords/${activeTripId}`);
      if (!active) return;
      if (res.success && res.data) {
        setFetchedRouteCoords(normalizeRouteCoords(res.data));
      } else {
        setFetchedRouteCoords([]);
      }
    })();

    return () => {
      active = false;
    };
  }, [activeTripId]);

  const activeLivePoints = useMemo(() => {
    const tripVehicleIds = new Set(filteredTrips.map((t) => t.vehicleId));
    return vehicles.filter((v) => tripVehicleIds.has(v.vehicleId));
  }, [filteredTrips, vehicles]);

  const selectedLiveVehicle = selectedTrip
    ? vehicleById.get(selectedTrip.vehicleId) ?? null
    : null;

  const selectedMarkers = useMemo(() => {
    if (!selectedTrip) return [];
    return [
      {
        id: `pickup-${selectedTrip.tripId}`,
        lat: selectedTrip.pickupLat,
        lng: selectedTrip.pickupLng,
        title: `Pickup: ${selectedTrip.pickupLabel || selectedTrip.pickupLocation}`,
        subtitle: selectedTrip.tripCode,
        color: color.INFO,
      },
      {
        id: `delivery-${selectedTrip.tripId}`,
        lat: selectedTrip.deliveryLat,
        lng: selectedTrip.deliveryLng,
        title: `Delivery: ${selectedTrip.deliveryLabel || selectedTrip.deliveryLocation}`,
        subtitle: selectedTrip.tripCode,
        color: color.SUCCESS,
      },
    ];
  }, [selectedTrip]);

  const selectedRoutePoints = useMemo<GeoCoordinate[]>(() => {
    if (fetchedRouteCoords.length > 1) {
      return fetchedRouteCoords;
    }
    if (!selectedTrip) return [];
    const pts: GeoCoordinate[] = [
      { lat: selectedTrip.pickupLat, lng: selectedTrip.pickupLng },
    ];
    if (selectedLiveVehicle) {
      pts.push({
        lat: selectedLiveVehicle.latitude,
        lng: selectedLiveVehicle.longitude,
      });
    } else if (selectedTrip.currentLat && selectedTrip.currentLng) {
      pts.push({ lat: selectedTrip.currentLat, lng: selectedTrip.currentLng });
    }
    pts.push({ lat: selectedTrip.deliveryLat, lng: selectedTrip.deliveryLng });
    return pts;
  }, [fetchedRouteCoords, selectedTrip, selectedLiveVehicle]);

  const mapCenter = useMemo<GeoCoordinate>(() => {
    if (selectedLiveVehicle) {
      return { lat: selectedLiveVehicle.latitude, lng: selectedLiveVehicle.longitude };
    }
    if (selectedTrip) {
      return {
        lat: (selectedTrip.pickupLat + selectedTrip.deliveryLat) / 2,
        lng: (selectedTrip.pickupLng + selectedTrip.deliveryLng) / 2,
      };
    }
    return { lat: 27.671041, lng: 85.307422 };
  }, [selectedLiveVehicle, selectedTrip]);

  const resetAllFilters = () => {
    setTripCodeFilter("");
    setVehicleFilter("");
    setDriverFilter("");
    setStatusFilter("");
    setRouteFilter("");
    setAppliedFilters({
      tripCode: "",
      vehicleNumber: "",
      driverName: "",
      status: "",
      routeText: "",
    });
  };

  return (
    <div>
      <PageHeader
        title="Live Shipment Tracking"
        subtitle="Track active shipments, route progress, and destination arrival status"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Shipment Tracking" }]}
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
                    ? "Polling Fallback Active"
                    : `Live Feed: ${connectionState.toUpperCase()}`
                }
              />
            </Tag>
            <Button icon={<FilterOutlined />} onClick={() => setFilterOpen(true)}>
              Filters
            </Button>
            <Button
              icon={<ReloadOutlined />}
              loading={loadingSnapshot || refreshingTrips}
              onClick={() => void refreshShipments()}
            >
              Refresh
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
          description="Live shipment updates are paused until your internet connection is restored."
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
              value={appliedFilters.vehicleNumber || undefined}
              onChange={(val) => {
                setVehicleFilter(val ?? "");
                setAppliedFilters((prev) => ({ ...prev, vehicleNumber: val ?? "" }));
              }}
              placeholder="Vehicle No."
              style={{ width: "100%" }}
              options={uniqueVehicles.map((v) => ({ label: v, value: v }))}
            />
          </Col>
          <Col xs={24} sm={12} md={7}>
            <Select
              allowClear
              showSearch
              value={appliedFilters.driverName || undefined}
              onChange={(val) => {
                setDriverFilter(val ?? "");
                setAppliedFilters((prev) => ({ ...prev, driverName: val ?? "" }));
              }}
              placeholder="Driver"
              style={{ width: "100%" }}
              options={uniqueDrivers.map((d) => ({ label: d, value: d }))}
            />
          </Col>
          <Col xs={24} sm={16} md={7}>
            <Select
              allowClear
              value={appliedFilters.status || undefined}
              onChange={(val) => {
                setStatusFilter(val ?? "");
                setAppliedFilters((prev) => ({ ...prev, status: val ?? "" }));
              }}
              placeholder="Status"
              style={{ width: "100%" }}
              options={uniqueStatuses.map((s) => ({
                label: s.replace(/_/g, " ").toUpperCase(),
                value: s,
              }))}
            />
          </Col>
          <Col xs={24} sm={8} md={3}>
            <Button
              block
              onClick={resetAllFilters}
              disabled={
                !appliedFilters.tripCode &&
                !appliedFilters.vehicleNumber &&
                !appliedFilters.driverName &&
                !appliedFilters.status &&
                !appliedFilters.routeText
              }
            >
              Reset
            </Button>
          </Col>
        </Row>
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={9}>
          <Space direction="vertical" style={{ width: "100%" }} size={12}>
            {filteredTrips.length === 0 ? (
              <Card style={{ borderRadius: 12, borderColor: color.BORDER_GREY }}>
                <Empty description="No ongoing shipments match the filters">
                  <Button onClick={resetAllFilters}>Reset Filters</Button>
                </Empty>
              </Card>
            ) : (
              filteredTrips.map((trip) => {
                const live = vehicleById.get(trip.vehicleId);
                const isSelected = selectedTrip?.tripId === trip.tripId;
                const reached = Boolean(live?.locationReach || trip.status === "completed");

                return (
                  <Card
                    key={trip.tripId}
                    hoverable
                    onClick={() => setSelectedTripId(trip.tripId)}
                    styles={{ body: { padding: 14 } }}
                    style={{
                      borderRadius: 12,
                      borderColor: isSelected ? color.PRIMARY : color.BORDER_GREY,
                      backgroundColor: isSelected ? "#FFF6F2" : color.WHITE,
                      boxShadow: elevation.CARD_SHADOW,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 8,
                      }}
                    >
                      <Space>
                        <Typography.Text
                          strong
                          style={{ fontVariantNumeric: "tabular-nums" }}
                        >
                          {trip.tripCode}
                        </Typography.Text>
                        {trip.orderCode && <Tag>{trip.orderCode}</Tag>}
                      </Space>
                      <StatusTag status={live?.tripStatus ?? trip.status} />
                    </div>

                    <div style={{ fontSize: 13, color: color.TEXT_COLOR, marginBottom: 6 }}>
                      <strong>{trip.vehicleNumber}</strong> • {trip.driverName}
                      {trip.driverContact && (
                        <span
                          style={{
                            marginLeft: 8,
                            color: color.TEXT,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          <PhoneOutlined /> {trip.driverContact}
                        </span>
                      )}
                    </div>

                    <div style={{ fontSize: 12, color: color.TEXT, lineHeight: 1.6 }}>
                      <div>
                        <EnvironmentOutlined style={{ color: color.INFO }} />{" "}
                        <strong>From:</strong> {trip.pickupLabel || trip.pickupLocation}
                      </div>
                      <div>
                        <EnvironmentOutlined style={{ color: color.SUCCESS }} />{" "}
                        <strong>To:</strong> {trip.deliveryLabel || trip.deliveryLocation}
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginTop: 10,
                        paddingTop: 8,
                        borderTop: `1px solid ${color.BORDER_GREY}`,
                      }}
                    >
                      <Space size={8} wrap>
                        <Tag
                          icon={reached ? <CheckCircleFilled /> : undefined}
                          color={reached ? "success" : "processing"}
                        >
                          {reached ? "Arrived at Checkpoint / Destination" : "En Route"}
                        </Tag>
                        {live && (
                          <Typography.Text
                            type="secondary"
                            style={{ fontSize: 12, fontVariantNumeric: "tabular-nums" }}
                          >
                            {Math.round(live.speed)} km/h •{" "}
                            {dayjs(live.lastUpdated).format("HH:mm:ss")}
                          </Typography.Text>
                        )}
                      </Space>
                      <Link
                        href={`/trip/details/${trip.tripId}`}
                        onClick={(e) => e.stopPropagation()}
                        style={{ color: color.PRIMARY, fontWeight: 600, fontSize: 12 }}
                      >
                        Details
                      </Link>
                    </div>
                  </Card>
                );
              })
            )}
          </Space>
        </Col>

        <Col xs={24} lg={15}>
          <Space direction="vertical" style={{ width: "100%" }} size={16}>
            {selectedTrip && (
              <Row gutter={[12, 12]}>
                <Col xs={12} sm={6}>
                  <Card size="small" style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}>
                    <Statistic
                      title="Speed"
                      value={Math.round(selectedLiveVehicle?.speed ?? 0)}
                      suffix="km/h"
                      prefix={<DashboardOutlined style={{ color: color.PRIMARY }} />}
                      valueStyle={{
                        fontSize: 18,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    />
                  </Card>
                </Col>
                <Col xs={12} sm={6}>
                  <Card size="small" style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}>
                    <Statistic
                      title="Heading"
                      value={`${Math.round(selectedLiveVehicle?.heading ?? 0)}°`}
                      prefix={<CompassOutlined style={{ color: color.INFO }} />}
                      valueStyle={{
                        fontSize: 18,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    />
                  </Card>
                </Col>
                <Col xs={12} sm={6}>
                  <Card size="small" style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}>
                    <Statistic
                      title="Est. Distance"
                      value={selectedTrip.estimatedDistanceKm ?? "—"}
                      suffix={selectedTrip.estimatedDistanceKm ? "km" : undefined}
                      valueStyle={{
                        fontSize: 18,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    />
                  </Card>
                </Col>
                <Col xs={12} sm={6}>
                  <Card size="small" style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}>
                    <Statistic
                      title="Driver"
                      value={selectedTrip.driverName}
                      valueStyle={{ fontSize: 16, fontWeight: 700 }}
                    />
                  </Card>
                </Col>
              </Row>
            )}

            <Card
              styles={{ body: { padding: 12 } }}
              style={{
                borderRadius: 12,
                borderColor: color.BORDER_GREY,
                boxShadow: elevation.CARD_SHADOW,
              }}
              title={
                selectedTrip
                  ? `Route Telemetry — ${selectedTrip.tripCode} (${selectedTrip.vehicleNumber})`
                  : "Shipment Map"
              }
            >
              <MapCanvas
                key={`ship-map-${selectedTrip?.tripId ?? "none"}`}
                center={mapCenter}
                zoom={9}
                height={480}
                tileUrl={tileUrl}
                vehicles={activeLivePoints}
                markers={selectedMarkers}
                routePoints={selectedRoutePoints}
              />
            </Card>
          </Space>
        </Col>
      </Row>

      <FilterDrawer
        open={filterOpen}
        title="Filter Shipments"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setAppliedFilters({
            tripCode: tripCodeFilter,
            vehicleNumber: vehicleFilter,
            driverName: driverFilter,
            status: statusFilter,
            routeText: routeFilter,
          });
          setFilterOpen(false);
        }}
        onReset={() => {
          resetAllFilters();
          setFilterOpen(false);
        }}
      >
        <Space direction="vertical" style={{ width: "100%" }} size={16}>
          <div>
            <Typography.Text strong>Trip Code</Typography.Text>
            <Input
              value={tripCodeFilter}
              onChange={(e) => setTripCodeFilter(e.target.value)}
              placeholder="e.g. TRP-2026-0701"
              style={{ marginTop: 6 }}
            />
          </div>
          <div>
            <Typography.Text strong>Vehicle Number</Typography.Text>
            <Input
              value={vehicleFilter}
              onChange={(e) => setVehicleFilter(e.target.value)}
              placeholder="e.g. Ma Pra-03..."
              style={{ marginTop: 6 }}
            />
          </div>
          <div>
            <Typography.Text strong>Driver</Typography.Text>
            <Input
              value={driverFilter}
              onChange={(e) => setDriverFilter(e.target.value)}
              placeholder="Driver name"
              style={{ marginTop: 6 }}
            />
          </div>
          <div>
            <Typography.Text strong>Origin / Destination</Typography.Text>
            <Input
              value={routeFilter}
              onChange={(e) => setRouteFilter(e.target.value)}
              placeholder="e.g. Kathmandu, Birgunj"
              style={{ marginTop: 6 }}
            />
          </div>
        </Space>
      </FilterDrawer>
    </div>
  );
}

export default ShipmentTrackingView;
