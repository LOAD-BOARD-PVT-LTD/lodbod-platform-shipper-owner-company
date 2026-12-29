"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircleOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  SwapOutlined,
} from "@ant-design/icons";
import {
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Empty,
  Form,
  Input,
  List,
  Modal,
  Radio,
  Row,
  Select,
  Space,
  Steps,
  Typography,
} from "antd";
import type { GeoCoordinate, TripDto, VehicleDto } from "@/core/contracts/domain";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import MapCanvas, { type MapMarkerItem } from "@/features/shared/components/MapCanvas";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { fleetApi } from "../../api/fleetApi";
import { normalizeTrip, normalizeVehicle, type NormalizedTrip } from "../../api/fleetNormalizers";
import { formatDualDate } from "../../utils/plateNumber";

type TripStatus = TripDto["status"];

const TRANSITION_LABELS: Record<
  Exclude<TripStatus, "created" | "cancelled">,
  { label: string; icon: React.ReactNode; danger?: boolean }
> = {
  journey_started: { label: "Start Journey", icon: <PlayCircleOutlined /> },
  en_route: { label: "Mark En Route", icon: <PlayCircleOutlined /> },
  on_hold: { label: "Put On Hold", icon: <PauseCircleOutlined />, danger: true },
  resume_journey: { label: "Resume Journey", icon: <PlayCircleOutlined /> },
  completed: { label: "Complete Trip", icon: <CheckCircleOutlined /> },
};

function getAvailableTransitions(status: TripStatus): Array<Exclude<TripStatus, "created" | "cancelled">> {
  switch (status) {
    case "created":
      return ["journey_started", "en_route", "on_hold"];
    case "journey_started":
      return ["en_route", "on_hold", "completed"];
    case "en_route":
      return ["on_hold", "completed"];
    case "on_hold":
      return ["resume_journey", "en_route", "completed"];
    case "resume_journey":
      return ["en_route", "on_hold", "completed"];
    default:
      return [];
  }
}

export function TripDetailsView({
  initialTrip,
  initialRouteCoords,
}: {
  initialTrip: TripDto | null;
  initialRouteCoords: GeoCoordinate[];
}) {
  const [trip, setTrip] = useState<NormalizedTrip | null>(
    initialTrip ? normalizeTrip(initialTrip) : null
  );
  const [routeCoords, setRouteCoords] = useState<GeoCoordinate[]>(initialRouteCoords);
  const [transitionModal, setTransitionModal] = useState<Exclude<
    TripStatus,
    "created" | "cancelled"
  > | null>(null);
  const [transitionRemarks, setTransitionRemarks] = useState("");
  const [transitioning, setTransitioning] = useState(false);

  const [shiftDrawerOpen, setShiftDrawerOpen] = useState(false);

  const refreshTrip = async () => {
    if (!trip) return;
    const [tRes, cRes] = await Promise.all([
      fleetApi.getTrip(trip.tripId),
      fleetApi.getTripCoords(trip.tripId),
    ]);
    if (tRes.success && tRes.data) {
      const normalized = normalizeTrip(tRes.data);
      setTrip({
        ...normalized,
        pickupLabel: normalized.pickupLabel || trip.pickupLabel,
        deliveryLabel: normalized.deliveryLabel || trip.deliveryLabel,
      });
    }
    if (cRes.success && cRes.data) {
      setRouteCoords(unwrapList<GeoCoordinate>(cRes.data, ["items", "coords", "data"]));
    }
  };

  const handleConfirmTransition = async () => {
    if (!trip || !transitionModal) return;
    setTransitioning(true);
    try {
      const res = await fleetApi.transitionTripStatus(
        trip.tripId,
        transitionModal,
        transitionRemarks.trim() || undefined
      );
      if (res.success) {
        message.success(`Trip status updated to "${transitionModal.replace(/_/g, " ")}"`);
        setTrip((prev) => (prev ? { ...prev, status: transitionModal } : prev));
        setTransitionModal(null);
        setTransitionRemarks("");
        await refreshTrip();
      } else {
        message.error(res.error?.message || "Failed to transition trip status");
      }
    } finally {
      setTransitioning(false);
    }
  };

  const markers = useMemo<MapMarkerItem[]>(() => {
    if (!trip) return [];
    const list: MapMarkerItem[] = [
      {
        id: "pickup",
        lat: trip.pickupLat,
        lng: trip.pickupLng,
        title: `Pickup: ${trip.pickupLabel || trip.pickupLocation}`,
        color: color.INFO,
      },
      {
        id: "delivery",
        lat: trip.deliveryLat,
        lng: trip.deliveryLng,
        title: `Delivery: ${trip.deliveryLabel || trip.deliveryLocation}`,
        color: color.SUCCESS,
      },
    ];
    if (trip.currentLat && trip.currentLng) {
      list.push({
        id: "current",
        lat: trip.currentLat,
        lng: trip.currentLng,
        title: `Vehicle: ${trip.vehicleNumber}`,
        color: color.PRIMARY,
      });
    }
    return list;
  }, [trip]);

  const mapCenter = useMemo<GeoCoordinate>(() => {
    if (!trip) return { lat: 27.671041, lng: 85.307422 };
    return {
      lat: (trip.pickupLat + trip.deliveryLat) / 2,
      lng: (trip.pickupLng + trip.deliveryLng) / 2,
    };
  }, [trip]);

  const stepIndex = useMemo(() => {
    if (!trip) return 0;
    if (trip.status === "created") return 0;
    if (trip.status === "journey_started") return 1;
    if (["en_route", "on_hold", "resume_journey"].includes(trip.status)) return 2;
    if (trip.status === "completed") return 3;
    return 0;
  }, [trip]);

  if (!trip) {
    return (
      <div>
        <PageHeader title="Trip Details" backHref="/trip" />
        <Card>
          <Empty description="Trip not found" />
        </Card>
      </div>
    );
  }

  const availableTransitions = getAvailableTransitions(trip.status);

  return (
    <div>
      <PageHeader
        title={`Trip ${trip.tripCode}`}
        subtitle={`${trip.pickupLabel || trip.pickupLocation} → ${
          trip.deliveryLabel || trip.deliveryLocation
        }`}
        backHref="/trip"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Trips", href: "/trip" },
          { title: trip.tripCode },
        ]}
        extra={
          trip.status !== "completed" &&
          trip.status !== "cancelled" && (
            <Space wrap>
              <Button icon={<SwapOutlined />} onClick={() => setShiftDrawerOpen(true)}>
                Change Vehicle
              </Button>
              {availableTransitions.map((nextStatus) => {
                const cfg = TRANSITION_LABELS[nextStatus];
                return (
                  <Button
                    key={nextStatus}
                    type={nextStatus === "completed" ? "primary" : "default"}
                    danger={cfg.danger}
                    icon={cfg.icon}
                    onClick={() => setTransitionModal(nextStatus)}
                  >
                    {cfg.label}
                  </Button>
                );
              })}
            </Space>
          )
        }
      />

      <Space direction="vertical" style={{ width: "100%" }} size={16}>
        <Card style={{ borderRadius: 12, borderColor: color.BORDER_GREY }}>
          <Steps
            current={stepIndex}
            items={[
              { title: "Created" },
              { title: "Journey Started" },
              { title: trip.status === "on_hold" ? "On Hold" : "En Route" },
              { title: "Completed" },
            ]}
          />
        </Card>

        <Row gutter={[16, 16]}>
          <Col xs={24} lg={15}>
            <Card
              title="Route Map & Live Position"
              style={{ borderRadius: 12, borderColor: color.BORDER_GREY }}
            >
              <MapCanvas
                center={mapCenter}
                zoom={8}
                height={380}
                markers={markers}
                routePoints={routeCoords}
              />
            </Card>
          </Col>

          <Col xs={24} lg={9}>
            <Card
              title="Dispatch Summary"
              style={{ borderRadius: 12, borderColor: color.BORDER_GREY }}
            >
              <Descriptions column={1} bordered size="small">
                <Descriptions.Item label="Trip No.">
                  <Typography.Text strong>{trip.tripCode}</Typography.Text>
                </Descriptions.Item>
                <Descriptions.Item label="Trip Status">
                  <StatusTag status={trip.status} />
                </Descriptions.Item>
                <Descriptions.Item label="Order Number">
                  {trip.orderCode || "Manual Trip"}
                </Descriptions.Item>
                <Descriptions.Item label="Vehicle No.">
                  {trip.vehicleNumber}
                </Descriptions.Item>
                <Descriptions.Item label="Vehicle Type">
                  {trip.vehicleTypeName || "—"}
                </Descriptions.Item>
                <Descriptions.Item label="Driver">
                  {trip.driverName} {trip.driverContact ? `(${trip.driverContact})` : ""}
                </Descriptions.Item>
                <Descriptions.Item label="Transport Company">
                  {trip.transportCompany || "—"}
                </Descriptions.Item>
                <Descriptions.Item label="Material">
                  {trip.material || "—"}
                </Descriptions.Item>
                <Descriptions.Item label="Estimated Distance">
                  {trip.estimatedDistanceKm ? `${trip.estimatedDistanceKm} km` : "—"}
                </Descriptions.Item>
              </Descriptions>
            </Card>
          </Col>
        </Row>

        <Card
          title="Pickup & Delivery Details"
          style={{ borderRadius: 12, borderColor: color.BORDER_GREY }}
        >
          <Descriptions bordered column={{ xs: 1, md: 2 }} size="small">
            <Descriptions.Item label="From">
              {trip.pickupLabel || trip.pickupLocation}
            </Descriptions.Item>
            <Descriptions.Item label="To">
              {trip.deliveryLabel || trip.deliveryLocation}
            </Descriptions.Item>
            <Descriptions.Item label="Pickup Coordinates">
              {trip.pickupLat.toFixed(5)}, {trip.pickupLng.toFixed(5)}
            </Descriptions.Item>
            <Descriptions.Item label="Delivery Coordinates">
              {trip.deliveryLat.toFixed(5)}, {trip.deliveryLng.toFixed(5)}
            </Descriptions.Item>
            <Descriptions.Item label="Pickup Date">
              {formatDualDate(trip.scheduledDate || trip.createdAt)}
            </Descriptions.Item>
            <Descriptions.Item label="Started At">
              {formatDualDate(trip.startedAt)}
            </Descriptions.Item>
            <Descriptions.Item label="Completed At">
              {formatDualDate(trip.completedAt)}
            </Descriptions.Item>
            <Descriptions.Item label="Created on">
              {formatDualDate(trip.createdAt)}
            </Descriptions.Item>
          </Descriptions>
        </Card>

        {trip.vehicleShift && trip.vehicleShift.length > 0 && (
          <Card
            title="Shift Vehicle Details"
            style={{ borderRadius: 12, borderColor: color.BORDER_GREY }}
          >
            <List
              dataSource={trip.vehicleShift}
              renderItem={(s) => (
                <List.Item>
                  <List.Item.Meta
                    title={s.vehicleNumber || "N/A"}
                    description={s.reason ? `Reason: ${s.reason}` : undefined}
                  />
                </List.Item>
              )}
            />
          </Card>
        )}
      </Space>

      {/* Status Transition Modal */}
      <Modal
        open={Boolean(transitionModal)}
        title={
          transitionModal ? `Confirm: ${TRANSITION_LABELS[transitionModal].label}` : ""
        }
        onCancel={() => {
          setTransitionModal(null);
          setTransitionRemarks("");
        }}
        onOk={() => void handleConfirmTransition()}
        confirmLoading={transitioning}
        okText="Confirm Transition"
        okButtonProps={{
          danger: transitionModal ? TRANSITION_LABELS[transitionModal].danger : false,
        }}
        centered
      >
        <Space direction="vertical" style={{ width: "100%", marginTop: 8 }}>
          <Typography.Text>
            Transition trip <strong>{trip.tripCode}</strong> to{" "}
            <StatusTag status={transitionModal} />?
          </Typography.Text>
          <Input.TextArea
            rows={3}
            value={transitionRemarks}
            onChange={(e) => setTransitionRemarks(e.target.value)}
            placeholder="Optional dispatch remarks or checkpoint note..."
          />
        </Space>
      </Modal>

      {shiftDrawerOpen && (
        <TripShiftDrawer
          open={shiftDrawerOpen}
          trip={trip}
          onClose={() => setShiftDrawerOpen(false)}
          onSuccess={refreshTrip}
        />
      )}
    </div>
  );
}

function TripShiftDrawer({
  open,
  trip,
  onClose,
  onSuccess,
}: {
  open: boolean;
  trip: TripDto;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}) {
  const [vehicleSource, setVehicleSource] = useState<"own" | "others">("own");
  const [fleetVehicles, setFleetVehicles] = useState<VehicleDto[]>([]);
  const [submittingShift, setSubmittingShift] = useState(false);
  const [shiftForm] = Form.useForm();

  useEffect(() => {
    let active = true;
    const loadVehicles = async () => {
      const res = await fleetApi.listVehicles({ page: 1, limit: 100 });
      if (active && res.success && res.data) {
        setFleetVehicles(
          unwrapList<unknown>(res.data, ["items", "vehicles", "data"]).map(
            normalizeVehicle
          )
        );
      }
    };
    void loadVehicles();
    return () => {
      active = false;
    };
  }, []);

  const handleShiftSubmit = async () => {
    const values = await shiftForm.validateFields();
    setSubmittingShift(true);
    try {
      let requestedVehicleNumber = String(values.requestedVehicleNumber ?? "").trim();
      let requestedVehicleId: number | undefined;
      if (vehicleSource === "own") {
        const chosen = fleetVehicles.find((v) => v.vehicleId === values.newVehicleId);
        if (!chosen) {
          message.error("Please select a replacement vehicle");
          setSubmittingShift(false);
          return;
        }
        requestedVehicleNumber = chosen.vehicleNumber;
        requestedVehicleId = chosen.vehicleId;
      }

      const res = await fleetApi.submitVehicleChangeRequest(trip.tripId, {
        tripCode: trip.tripCode,
        requestedVehicleId,
        requestedVehicleNumber,
        currentVehicleNumber: trip.vehicleNumber,
        reason: String(values.reason).trim(),
        shiftType: vehicleSource === "own" ? "OWN" : "OTHERS",
      });
      if (res.success) {
        message.success("Vehicle shift / change request submitted");
        shiftForm.resetFields();
        onClose();
        await onSuccess();
      } else {
        message.error(res.error?.message || "Failed to submit vehicle change request");
      }
    } finally {
      setSubmittingShift(false);
    }
  };

  return (
    <Drawer
      open={open}
      title={`Change Vehicle — ${trip.tripCode}`}
      width={460}
      onClose={onClose}
      footer={
        <Space style={{ display: "flex", justifyContent: "flex-end" }}>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="primary"
            loading={submittingShift}
            onClick={() => void handleShiftSubmit()}
          >
            Submit Shift Request
          </Button>
        </Space>
      }
    >
      <Form form={shiftForm} layout="vertical">
        <Form.Item label="Current Vehicle">
          <Input value={trip.vehicleNumber} disabled />
        </Form.Item>

        <Form.Item label="Replacement Vehicle Source">
          <Radio.Group
            value={vehicleSource}
            onChange={(e) => setVehicleSource(e.target.value)}
          >
            <Radio value="own">Own Fleet Vehicle</Radio>
            <Radio value="others">External / Other Vehicle</Radio>
          </Radio.Group>
        </Form.Item>

        {vehicleSource === "own" ? (
          <Form.Item
            name="newVehicleId"
            label="Select Replacement Vehicle"
            rules={[{ required: true, message: "Select a replacement vehicle" }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="Choose available fleet vehicle..."
              options={fleetVehicles
                .filter((v) => v.vehicleId !== trip.vehicleId)
                .map((v) => ({
                  label: `${v.vehicleNumber} (${v.vehicleTypeName || v.status})`,
                  value: v.vehicleId,
                }))}
            />
          </Form.Item>
        ) : (
          <Form.Item
            name="requestedVehicleNumber"
            label="Requested Vehicle No."
            rules={[
              { required: true, message: "Enter replacement vehicle plate number" },
              { min: 4, message: "Plate number must be at least 4 characters" },
            ]}
          >
            <Input placeholder="e.g. Ba Pra-01-004-Kha-9104" />
          </Form.Item>
        )}

        <Form.Item
          name="reason"
          label="Reason"
          rules={[
            { required: true, message: "Reason is required" },
            { min: 5, message: "Please provide at least 5 characters" },
          ]}
        >
          <Input.TextArea
            rows={4}
            placeholder="e.g. Mechanical breakdown, scheduled maintenance, axle constraint..."
          />
        </Form.Item>
      </Form>
    </Drawer>
  );
}

export default TripDetailsView;
