"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircleFilled,
  EnvironmentOutlined,
  FilterOutlined,
  PhoneOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import {
  Badge,
  Button,
  Card,
  Col,
  Empty,
  Input,
  Row,
  Space,
  Tag,
  Typography,
} from "antd";
import dayjs from "dayjs";
import Link from "next/link";
import type { GeoCoordinate, TripDto, VehicleLocationPoint } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import MapCanvas from "@/features/shared/components/MapCanvas";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { useRealtimeTracking } from "../hooks/useRealtimeTracking";

export function ShipmentTrackingView({
  initialTrips,
  initialVehicleLocations,
}: {
  initialTrips: TripDto[];
  initialVehicleLocations: VehicleLocationPoint[];
}) {
  const {
    vehicles,
    connectionState,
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
  const [routeFilter, setRouteFilter] = useState("");

  const [appliedFilters, setAppliedFilters] = useState({
    tripCode: "",
    vehicleNumber: "",
    routeText: "",
  });

  const vehicleById = useMemo(() => {
    const map = new Map<number, VehicleLocationPoint>();
    for (const v of vehicles) {
      map.set(v.vehicleId, v);
    }
    return map;
  }, [vehicles]);

  const filteredTrips = useMemo(() => {
    return initialTrips.filter((t) => {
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
  }, [initialTrips, appliedFilters]);

  const selectedTrip = useMemo(() => {
    return (
      filteredTrips.find((t) => t.tripId === selectedTripId) ??
      filteredTrips[0] ??
      null
    );
  }, [filteredTrips, selectedTripId]);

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
  }, [selectedTrip, selectedLiveVehicle]);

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
                text={`Live Feed: ${connectionState.toUpperCase()}`}
              />
            </Tag>
            <Button icon={<FilterOutlined />} onClick={() => setFilterOpen(true)}>
              Filters
            </Button>
            <Button
              icon={<ReloadOutlined />}
              loading={loadingSnapshot}
              onClick={() => void refreshSnapshot()}
            >
              Refresh
            </Button>
          </Space>
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={9}>
          <Space direction="vertical" style={{ width: "100%" }} size={12}>
            {filteredTrips.length === 0 ? (
              <Card style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}>
                <Empty description="No ongoing shipments match the filters" />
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
                      borderRadius: 10,
                      borderColor: isSelected ? color.PRIMARY : color.BORDER_GREY,
                      backgroundColor: isSelected ? "#FFF6F2" : color.WHITE,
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
                        <Typography.Text strong>{trip.tripCode}</Typography.Text>
                        {trip.orderCode && <Tag>{trip.orderCode}</Tag>}
                      </Space>
                      <StatusTag status={live?.tripStatus ?? trip.status} />
                    </div>

                    <div style={{ fontSize: 13, color: color.TEXT_COLOR, marginBottom: 6 }}>
                      <strong>{trip.vehicleNumber}</strong> • {trip.driverName}
                      {trip.driverContact && (
                        <span style={{ marginLeft: 8, color: color.TEXT }}>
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
                      <Space size={8}>
                        <Tag
                          icon={reached ? <CheckCircleFilled /> : undefined}
                          color={reached ? "success" : "processing"}
                        >
                          {reached ? "Arrived at Checkpoint / Destination" : "En Route"}
                        </Tag>
                        {live && (
                          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                            {Math.round(live.speed)} km/h • Updated{" "}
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
          <Card
            styles={{ body: { padding: 12 } }}
            style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}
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
              height={520}
              tileUrl={tileUrl}
              vehicles={activeLivePoints}
              markers={selectedMarkers}
              routePoints={selectedRoutePoints}
            />
          </Card>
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
            routeText: routeFilter,
          });
          setFilterOpen(false);
        }}
        onReset={() => {
          setTripCodeFilter("");
          setVehicleFilter("");
          setRouteFilter("");
          setAppliedFilters({ tripCode: "", vehicleNumber: "", routeText: "" });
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
