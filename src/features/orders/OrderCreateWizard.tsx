"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  DeleteOutlined,
  PlusOutlined,
  SaveOutlined,
  SendOutlined,
  TableOutlined,
  UploadOutlined,
  } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Col,
  Descriptions,
  Divider,
  Form,
  Input,
  InputNumber,
  Radio,
  Row,
  Select,
  Space,
  Spin,
  Steps,
  Table,
  Tag,
  TimePicker,
  Typography,
} from "antd";
import dayjs from "dayjs";
import { useRouter, useSearchParams } from "next/navigation";
import type {
  GeoCoordinate,
  OrderDto,
  ReverseGeocodeResultItem,
  UnitOption,
  VehicleType,
} from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import MapCanvas, { haversineMeters } from "@/features/shared/components/MapCanvas";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { normalizeVehicleType } from "@/features/fleet/api/fleetNormalizers";
import { unwrapList } from "@/features/users-roles/utils";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import { SHIPMENT_MATERIALS, SHIPMENT_NATURES, formatNpr } from "./constants";
import { appMessage as message } from "@/core/theme/feedback";

export interface OrderCreateWizardProps {
  initialUnits: UnitOption[];
  initialVehicleTypes: VehicleType[];
}

interface VehicleSpecDraft {
  key: string;
  vehicleTypeId: number;
  vehicleTypeName: string;
  weight: number;
  quantity: number;
  pickupLabour: number;
  deliveryLabour: number;
  offerPrice: number;
  remarks: string;
}

const DEFAULT_PICKUP: GeoCoordinate = { lat: 27.0104, lng: 84.8777 };
const DEFAULT_DELIVERY: GeoCoordinate = { lat: 27.6939, lng: 85.2818 };

export function OrderCreateWizard({
  initialUnits,
  initialVehicleTypes,
}: OrderCreateWizardProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryOrderId = searchParams.get("orderId");
  const action = searchParams.get("action"); // "draft" | "repeat" | null

  const [step, setStep] = useState(0);
  const [units, setUnits] = useState<UnitOption[]>(initialUnits);
  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>(initialVehicleTypes);
  const [hydrating, setHydrating] = useState<boolean>(Boolean(queryOrderId));
  const [submitting, setSubmitting] = useState(false);

  // Step 1 state
  const [shipmentMaterials, setShipmentMaterials] = useState<string[]>(["Construction Materials"]);
  const [shipmentNature, setShipmentNature] = useState<string[]>(["Stackable"]);
  const [totalWeight, setTotalWeight] = useState<number>(18);
  const [unitId, setUnitId] = useState<number>(initialUnits[0]?.unitId ?? 1);

  // Step 2 state (Pickup & Delivery)
  const [mapTarget, setMapTarget] = useState<"pickup" | "delivery">("pickup");
  const [pickupCoord, setPickupCoord] = useState<GeoCoordinate>(DEFAULT_PICKUP);
  const [deliveryCoord, setDeliveryCoord] = useState<GeoCoordinate>(DEFAULT_DELIVERY);
  const [pickupLocation, setPickupLocation] = useState("Birgunj Dry Port, Parsa");
  const [deliveryLocation, setDeliveryLocation] = useState("Kalanki, Kathmandu");
  const [pickupDate, setPickupDate] = useState<string | null>(
    dayjs().add(1, "day").format("YYYY-MM-DD")
  );
  const [deliveryDate, setDeliveryDate] = useState<string | null>(
    dayjs().add(2, "day").format("YYYY-MM-DD")
  );
  const [pickupStartTime, setPickupStartTime] = useState("08:00");
  const [pickupEndTime, setPickupEndTime] = useState("11:00");
  const [deliveryStartTime, setDeliveryStartTime] = useState("10:00");
  const [deliveryEndTime, setDeliveryEndTime] = useState("15:00");
  const [pickupContactName, setPickupContactName] = useState("");
  const [pickupContactNumber, setPickupContactNumber] = useState("");
  const [deliveryContactName, setDeliveryContactName] = useState("");
  const [deliveryContactNumber, setDeliveryContactNumber] = useState("");
  const [resolvingGeo, setResolvingGeo] = useState(false);

  // Step 3 state
  const [specs, setSpecs] = useState<VehicleSpecDraft[]>(() => {
    const first = initialVehicleTypes[0];
    return [
      {
        key: "spec-1",
        vehicleTypeId: first?.vehicleTypeId ?? 1,
        vehicleTypeName: first?.name ?? "10-Wheeler Open Truck (18 Ton)",
        weight: 18,
        quantity: 1,
        pickupLabour: 2,
        deliveryLabour: 2,
        offerPrice: 65000,
        remarks: "",
      },
    ];
  });

  // Fallback client load if Server Component preload returned empty
  useEffect(() => {
    if (units.length === 0) {
      bffFetch<unknown>("reference/units").then((res) => {
        if (res.success && res.data) {
          const list = unwrapList<UnitOption>(res.data, ["items", "units", "data"]);
          if (list.length > 0) {
            setUnits(list);
            setUnitId(list[0].unitId);
          }
        }
      });
    }
    if (vehicleTypes.length === 0) {
      bffFetch<unknown>("reference/vehicle-types").then((res) => {
        if (res.success && res.data) {
          const list = unwrapList<unknown>(res.data, ["items", "vehicleTypes", "data"]).map(
            normalizeVehicleType
          );
          if (list.length > 0) {
            setVehicleTypes(list);
          }
        }
      });
    }
  }, [units.length, vehicleTypes.length]);

  // Hydrate draft / repeat order
  useEffect(() => {
    if (!queryOrderId) {
      return;
    }
    let active = true;
    bffProxy<OrderDto>(`order/${queryOrderId}`)
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) {
          const o = res.data;
          setShipmentMaterials(o.shipmentMaterials ?? []);
          setShipmentNature(o.shipmentNature ?? []);
          setTotalWeight(o.totalWeight || 18);
          const matchedUnit = units.find(
            (u) => u.name.toLowerCase() === o.unitName?.toLowerCase()
          );
          if (matchedUnit) setUnitId(matchedUnit.unitId);

          if (o.pickup) {
            setPickupLocation(o.pickup.locationName);
            setPickupCoord({ lat: o.pickup.lat, lng: o.pickup.lng });
            setPickupDate(
              action === "repeat" ? dayjs().add(1, "day").format("YYYY-MM-DD") : o.pickup.date
            );
            setPickupStartTime(o.pickup.startTime || "08:00");
            setPickupEndTime(o.pickup.endTime || "11:00");
            setPickupContactName(o.pickup.contactPersonName || "");
            setPickupContactNumber(o.pickup.contactPersonNumber || "");
          }
          if (o.delivery) {
            setDeliveryLocation(o.delivery.locationName);
            setDeliveryCoord({ lat: o.delivery.lat, lng: o.delivery.lng });
            setDeliveryDate(
              action === "repeat" ? dayjs().add(2, "day").format("YYYY-MM-DD") : o.delivery.date
            );
            setDeliveryStartTime(o.delivery.startTime || "10:00");
            setDeliveryEndTime(o.delivery.endTime || "15:00");
            setDeliveryContactName(o.delivery.contactPersonName || "");
            setDeliveryContactNumber(o.delivery.contactPersonNumber || "");
          }
          if (o.vehicleSpecifications?.length) {
            setSpecs(
              o.vehicleSpecifications.map((s, idx) => ({
                key: `spec-${idx + 1}`,
                vehicleTypeId: s.vehicleTypeId,
                vehicleTypeName: s.vehicleTypeName,
                weight: s.weight,
                quantity: s.quantity ?? 1,
                pickupLabour: s.pickupLabour ?? 0,
                deliveryLabour: s.deliveryLabour ?? 0,
                offerPrice: s.offerPrice ?? 50000,
                remarks: s.remarks ?? "",
              }))
            );
          }
          if (action === "draft") {
            message.info(`Resumed draft ${o.orderCode}`);
          } else if (action === "repeat") {
            message.info(`Loaded template from ${o.orderCode}`);
          }
        } else {
          message.warning("Could not load order details; starting fresh.");
        }
      })
      .finally(() => {
        if (active) setHydrating(false);
      });
    return () => {
      active = false;
    };
  }, [queryOrderId, action, units]);

  const distanceKm = useMemo(() => {
    const meters = haversineMeters(pickupCoord, deliveryCoord);
    return Math.max(1, Math.round(meters / 1000));
  }, [pickupCoord, deliveryCoord]);

  const estimatedTotal = useMemo(() => {
    const specSum = specs.reduce(
      (sum, s) => sum + (Number(s.offerPrice) || 0) * (Number(s.quantity) || 1),
      0
    );
    return specSum > 0 ? specSum : Math.round(distanceKm * 450);
  }, [specs, distanceKm]);

  const selectedUnitName = useMemo(
    () => units.find((u) => u.unitId === unitId)?.name ?? "Ton",
    [units, unitId]
  );

  const handleMapClick = async (coord: GeoCoordinate) => {
    if (mapTarget === "pickup") {
      setPickupCoord(coord);
    } else {
      setDeliveryCoord(coord);
    }
    setResolvingGeo(true);
    try {
      const res = await bffFetch<ReverseGeocodeResultItem[]>("geo/reverse-batch", {
        method: "POST",
        body: { coordinates: [coord] },
      });
      const label = res.success && res.data?.[0]?.label ? res.data[0].label : null;
      if (label) {
        if (mapTarget === "pickup") setPickupLocation(label);
        else setDeliveryLocation(label);
      }
    } finally {
      setResolvingGeo(false);
    }
  };

  const validateStep = (targetStep: number): boolean => {
    if (targetStep === 0) {
      if (shipmentMaterials.length === 0) {
        message.error("Please select at least one shipment material.");
        return false;
      }
      if (!totalWeight || totalWeight <= 0) {
        message.error("Total weight must be greater than 0.");
        return false;
      }
    }
    if (targetStep === 1) {
      if (!pickupLocation.trim() || !deliveryLocation.trim()) {
        message.error("Pickup and delivery locations are required.");
        return false;
      }
      if (!pickupDate || !deliveryDate) {
        message.error("Pickup and delivery dates are required.");
        return false;
      }
      if (dayjs(deliveryDate).isBefore(dayjs(pickupDate), "day")) {
        message.error("Delivery date cannot be earlier than pickup date.");
        return false;
      }
      if (!pickupContactName.trim() || !pickupContactNumber.trim()) {
        message.error("Pickup contact name and phone number are required.");
        return false;
      }
      if (!deliveryContactName.trim() || !deliveryContactNumber.trim()) {
        message.error("Delivery contact name and phone number are required.");
        return false;
      }
    }
    if (targetStep === 2) {
      if (specs.length === 0) {
        message.error("Please add at least one vehicle specification.");
        return false;
      }
      if (specs.some((s) => !s.vehicleTypeId || s.weight <= 0)) {
        message.error("Each vehicle specification needs a valid vehicle type and weight.");
        return false;
      }
    }
    return true;
  };

  const handleSubmitOrder = async (mode: "DRAFT" | "NEW") => {
    if (mode === "NEW" && (!validateStep(0) || !validateStep(1) || !validateStep(2))) {
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        status: mode,
        shipmentMaterials,
        shipmentNature,
        totalWeight,
        unitName: selectedUnitName,
        estimatedPrice: estimatedTotal,
        pickup: {
          locationName: pickupLocation,
          lat: pickupCoord.lat,
          lng: pickupCoord.lng,
          date: pickupDate ?? dayjs().format("YYYY-MM-DD"),
          startTime: pickupStartTime,
          endTime: pickupEndTime,
          contactPersonName: pickupContactName || "Pickup Contact",
          contactPersonNumber: pickupContactNumber || "9800000000",
        },
        delivery: {
          locationName: deliveryLocation,
          lat: deliveryCoord.lat,
          lng: deliveryCoord.lng,
          date: deliveryDate ?? dayjs().add(1, "day").format("YYYY-MM-DD"),
          startTime: deliveryStartTime,
          endTime: deliveryEndTime,
          contactPersonName: deliveryContactName || "Delivery Contact",
          contactPersonNumber: deliveryContactNumber || "9800000000",
        },
        vehicleSpecifications: specs.map((s, idx) => ({
          vehicleSpecificationId: idx + 1,
          vehicleTypeId: s.vehicleTypeId,
          vehicleTypeName: s.vehicleTypeName,
          weight: s.weight,
          unitName: selectedUnitName,
          offerPrice: s.offerPrice,
          quantity: s.quantity,
          pickupLabour: s.pickupLabour,
          deliveryLabour: s.deliveryLabour,
          remarks: s.remarks,
        })),
      };

      const isDraftUpdate = Boolean(queryOrderId && action === "draft");
      const res = isDraftUpdate
        ? await bffProxy<OrderDto>(`order/${queryOrderId}`, { method: "PUT", body: payload })
        : await bffProxy<OrderDto>("order", { method: "POST", body: payload });

      if (res.success) {
        if (mode === "NEW") {
          const bidReqRes = await bffProxy("order/bid-request", {
            method: "POST",
            body: {
              orderId: res.data?.orderId ?? 902,
              vehicleTypeName: specs[0]?.vehicleTypeName,
              pickupLocation,
              deliveryLocation,
              weight: totalWeight,
              offerPrice: estimatedTotal,
            },
          });
          if (!bidReqRes.success) {
            message.error(bidReqRes.error?.message ?? "Order saved, but failed to publish bid request.");
            return;
          }
        }
        message.success(
          mode === "DRAFT"
            ? "Order saved as draft."
            : "Freight request submitted and dispatched for bidding!"
        );
        router.push("/orders");
      } else {
        message.error(res.error?.message ?? "Failed to save order.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (hydrating) {
    return (
      <div style={{ padding: 64, textAlign: "center" }}>
        <Spin size="large" tip="Loading order draft..." />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={
          action === "draft"
            ? "Resume Order Draft"
            : action === "repeat"
            ? "Repeat Order Request"
            : "Create New Request"
        }
        subtitle="Complete the 3-step shipment wizard to publish your load request to verified carriers."
        backHref="/orders"
        breadcrumbs={[
          { title: "Requests & Bids", href: "/orders" },
          { title: "Create Request" },
        ]}
        extra={
          <Space>
            <Button icon={<UploadOutlined />} onClick={() => router.push("/orders/create/csv")}>
              Via CSV / Excel
            </Button>
            <Button icon={<TableOutlined />} onClick={() => router.push("/orders/create/table")}>
              Via Table Grid
            </Button>
          </Space>
        }
      />

      <Card style={{ marginBottom: 20, borderRadius: 10 }}>
        <Steps
          current={step}
          onChange={(next) => {
            if (next < step) setStep(next);
          }}
          items={[
            { title: "Shipment Details", description: "Materials, Nature & Weight" },
            { title: "Pickup & Delivery", description: "Map, Schedule & Contacts" },
            { title: "Vehicle Specs & Summary", description: "Trucks, Offer Price & Submit" },
          ]}
        />
      </Card>

      {step === 0 && (
        <Card title="Step 1: Shipment Materials, Nature & Weight" style={{ borderRadius: 10 }}>
          <Form layout="vertical">
            <Row gutter={16}>
              <Col xs={24} md={14}>
                <Form.Item label="Shipment Materials" required>
                  <Select
                    mode="multiple"
                    placeholder="Select shipment materials"
                    value={shipmentMaterials}
                    onChange={setShipmentMaterials}
                    options={SHIPMENT_MATERIALS.map((m) => ({ value: m, label: m }))}
                  />
                </Form.Item>
              </Col>
              <Col xs={12} md={5}>
                <Form.Item label="Total Weight" required>
                  <InputNumber
                    style={{ width: "100%" }}
                    min={0.5}
                    step={0.5}
                    value={totalWeight}
                    onChange={(v) => setTotalWeight(Number(v ?? 0))}
                  />
                </Form.Item>
              </Col>
              <Col xs={12} md={5}>
                <Form.Item label="Weight Unit" required>
                  <Select
                    value={unitId}
                    onChange={setUnitId}
                    options={units.map((u) => ({
                      value: u.unitId,
                      label: `${u.name} (${u.symbol})`,
                    }))}
                  />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item label="Shipment Nature">
              <Checkbox.Group
                value={shipmentNature}
                onChange={(vals) => setShipmentNature(vals as string[])}
                options={SHIPMENT_NATURES.map((n) => ({ value: n, label: n }))}
              />
            </Form.Item>

            <Divider />
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <Button
                icon={<SaveOutlined />}
                loading={submitting}
                onClick={() => handleSubmitOrder("DRAFT")}
              >
                Save as Draft
              </Button>
              <Button
                type="primary"
                onClick={() => {
                  if (validateStep(0)) setStep(1);
                }}
              >
                Next: Pickup & Delivery
              </Button>
            </div>
          </Form>
        </Card>
      )}

      {step === 1 && (
        <Card title="Step 2: Pickup & Delivery Locations, Dates & Contacts" style={{ borderRadius: 10 }}>
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message={
              <Space wrap>
                <span>Click on the map to set coordinates for:</span>
                <Radio.Group
                  value={mapTarget}
                  onChange={(e) => setMapTarget(e.target.value)}
                  size="small"
                >
                  <Radio.Button value="pickup">Pickup Pin (Green)</Radio.Button>
                  <Radio.Button value="delivery">Delivery Pin (Orange)</Radio.Button>
                </Radio.Group>
                {resolvingGeo && <Tag color="processing">Resolving address...</Tag>}
                <Tag color="blue">Estimated Distance: ~{distanceKm} km</Tag>
              </Space>
            }
          />

          <div style={{ marginBottom: 20 }}>
            <MapCanvas
              center={mapTarget === "pickup" ? pickupCoord : deliveryCoord}
              zoom={8}
              height={320}
              markers={[
                {
                  id: "pickup",
                  lat: pickupCoord.lat,
                  lng: pickupCoord.lng,
                  title: "Pickup Location",
                  subtitle: pickupLocation,
                  color: color.SUCCESS,
                },
                {
                  id: "delivery",
                  lat: deliveryCoord.lat,
                  lng: deliveryCoord.lng,
                  title: "Delivery Location",
                  subtitle: deliveryLocation,
                  color: color.PRIMARY,
                },
              ]}
              routePoints={[pickupCoord, deliveryCoord]}
              onMapClick={handleMapClick}
            />
          </div>

          <Row gutter={24}>
            <Col xs={24} lg={12}>
              <Card type="inner" title="Pickup Details" size="small">
                <Form layout="vertical">
                  <Form.Item label="Pickup Location Address" required>
                    <Input
                      value={pickupLocation}
                      onChange={(e) => setPickupLocation(e.target.value)}
                      placeholder="e.g., Birgunj Dry Port, Parsa"
                    />
                  </Form.Item>
                  <Form.Item label="Pickup Date (AD / BS Toggle)" required>
                    <NepaliDateInput
                      value={pickupDate}
                      onChange={(ad) => setPickupDate(ad)}
                    />
                  </Form.Item>
                  <Row gutter={12}>
                    <Col span={12}>
                      <Form.Item label="Start Time">
                        <TimePicker
                          style={{ width: "100%" }}
                          format="HH:mm"
                          value={dayjs(pickupStartTime, "HH:mm")}
                          onChange={(t) => setPickupStartTime(t ? t.format("HH:mm") : "08:00")}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item label="End Time">
                        <TimePicker
                          style={{ width: "100%" }}
                          format="HH:mm"
                          value={dayjs(pickupEndTime, "HH:mm")}
                          onChange={(t) => setPickupEndTime(t ? t.format("HH:mm") : "11:00")}
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Row gutter={12}>
                    <Col span={12}>
                      <Form.Item label="Contact Person Name" required>
                        <Input
                          value={pickupContactName}
                          onChange={(e) => setPickupContactName(e.target.value)}
                          placeholder="Full name"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item label="Contact Phone" required>
                        <Input
                          value={pickupContactNumber}
                          onChange={(e) => setPickupContactNumber(e.target.value)}
                          placeholder="98XXXXXXXX"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                </Form>
              </Card>
            </Col>

            <Col xs={24} lg={12}>
              <Card type="inner" title="Delivery Details" size="small">
                <Form layout="vertical">
                  <Form.Item label="Delivery Location Address" required>
                    <Input
                      value={deliveryLocation}
                      onChange={(e) => setDeliveryLocation(e.target.value)}
                      placeholder="e.g., Kalanki, Kathmandu"
                    />
                  </Form.Item>
                  <Form.Item label="Delivery Date (AD / BS Toggle)" required>
                    <NepaliDateInput
                      value={deliveryDate}
                      onChange={(ad) => setDeliveryDate(ad)}
                    />
                  </Form.Item>
                  <Row gutter={12}>
                    <Col span={12}>
                      <Form.Item label="Start Time">
                        <TimePicker
                          style={{ width: "100%" }}
                          format="HH:mm"
                          value={dayjs(deliveryStartTime, "HH:mm")}
                          onChange={(t) => setDeliveryStartTime(t ? t.format("HH:mm") : "10:00")}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item label="End Time">
                        <TimePicker
                          style={{ width: "100%" }}
                          format="HH:mm"
                          value={dayjs(deliveryEndTime, "HH:mm")}
                          onChange={(t) => setDeliveryEndTime(t ? t.format("HH:mm") : "15:00")}
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Row gutter={12}>
                    <Col span={12}>
                      <Form.Item label="Contact Person Name" required>
                        <Input
                          value={deliveryContactName}
                          onChange={(e) => setDeliveryContactName(e.target.value)}
                          placeholder="Full name"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item label="Contact Phone" required>
                        <Input
                          value={deliveryContactNumber}
                          onChange={(e) => setDeliveryContactNumber(e.target.value)}
                          placeholder="98XXXXXXXX"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                </Form>
              </Card>
            </Col>
          </Row>

          <Divider />
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <Button onClick={() => setStep(0)}>Previous</Button>
            <Space>
              <Button
                icon={<SaveOutlined />}
                loading={submitting}
                onClick={() => handleSubmitOrder("DRAFT")}
              >
                Save Draft
              </Button>
              <Button
                type="primary"
                onClick={() => {
                  if (validateStep(1)) setStep(2);
                }}
              >
                Next: Vehicle Specifications
              </Button>
            </Space>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Space direction="vertical" size={16} style={{ width: "100%" }}>
          <Card
            title="Step 3: Vehicle Specifications & Offer Price"
            extra={
              <Button
                icon={<PlusOutlined />}
                onClick={() => {
                  const vt = vehicleTypes[0];
                  setSpecs((prev) => [
                    ...prev,
                    {
                      key: `spec-${Date.now()}`,
                      vehicleTypeId: vt?.vehicleTypeId ?? 1,
                      vehicleTypeName: vt?.name ?? "10-Wheeler Open Truck (18 Ton)",
                      weight: totalWeight,
                      quantity: 1,
                      pickupLabour: 0,
                      deliveryLabour: 0,
                      offerPrice: Math.round(distanceKm * 450),
                      remarks: "",
                    },
                  ]);
                }}
              >
                Add Vehicle Row
              </Button>
            }
            style={{ borderRadius: 10 }}
          >
            <Table<VehicleSpecDraft>
              rowKey="key"
              pagination={false}
              scroll={{ x: 900 }}
              dataSource={specs}
              columns={[
                {
                  title: "Vehicle Type",
                  width: 240,
                  render: (_, r, idx) => (
                    <Select
                      style={{ width: "100%" }}
                      value={r.vehicleTypeId}
                      onChange={(val) => {
                        const vt = vehicleTypes.find((v) => v.vehicleTypeId === val);
                        setSpecs((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  vehicleTypeId: val,
                                  vehicleTypeName: vt?.name ?? item.vehicleTypeName,
                                }
                              : item
                          )
                        );
                      }}
                      options={vehicleTypes.map((v) => ({
                        value: v.vehicleTypeId,
                        label: v.name,
                      }))}
                    />
                  ),
                },
                {
                  title: `Weight (${selectedUnitName})`,
                  width: 110,
                  render: (_, r, idx) => (
                    <InputNumber
                      min={1}
                      value={r.weight}
                      onChange={(val) =>
                        setSpecs((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, weight: Number(val ?? 1) } : item
                          )
                        )
                      }
                    />
                  ),
                },
                {
                  title: "Qty",
                  width: 85,
                  render: (_, r, idx) => (
                    <InputNumber
                      min={1}
                      value={r.quantity}
                      onChange={(val) =>
                        setSpecs((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, quantity: Number(val ?? 1) } : item
                          )
                        )
                      }
                    />
                  ),
                },
                {
                  title: "Pickup / Delivery Labour",
                  width: 160,
                  render: (_, r, idx) => (
                    <Space>
                      <InputNumber
                        min={0}
                        value={r.pickupLabour}
                        style={{ width: 65 }}
                        onChange={(val) =>
                          setSpecs((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, pickupLabour: Number(val ?? 0) } : item
                            )
                          )
                        }
                      />
                      <InputNumber
                        min={0}
                        value={r.deliveryLabour}
                        style={{ width: 65 }}
                        onChange={(val) =>
                          setSpecs((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, deliveryLabour: Number(val ?? 0) } : item
                            )
                          )
                        }
                      />
                    </Space>
                  ),
                },
                {
                  title: "Offer Price (NPR)",
                  width: 140,
                  render: (_, r, idx) => (
                    <InputNumber
                      min={500}
                      step={500}
                      value={r.offerPrice}
                      style={{ width: "100%" }}
                      onChange={(val) =>
                        setSpecs((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, offerPrice: Number(val ?? 0) } : item
                          )
                        )
                      }
                    />
                  ),
                },
                {
                  title: "Remarks",
                  width: 180,
                  render: (_, r, idx) => (
                    <Input
                      value={r.remarks}
                      placeholder="Tarpaulin, moisture-free..."
                      onChange={(e) =>
                        setSpecs((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, remarks: e.target.value } : item
                          )
                        )
                      }
                    />
                  ),
                },
                {
                  title: "",
                  width: 60,
                  render: (_, __, idx) =>
                    specs.length > 1 ? (
                      <Button
                        danger
                        type="text"
                        icon={<DeleteOutlined />}
                        onClick={() =>
                          setSpecs((prev) => prev.filter((_, i) => i !== idx))
                        }
                      />
                    ) : null,
                },
              ]}
            />
          </Card>

          <Card title="Estimated Price & Order Summary" style={{ borderRadius: 10 }}>
            <Descriptions bordered column={{ xs: 1, sm: 2, md: 3 }} size="small">
              <Descriptions.Item label="Materials">
                {shipmentMaterials.join(", ")}
              </Descriptions.Item>
              <Descriptions.Item label="Nature">
                {shipmentNature.join(", ") || "Standard"}
              </Descriptions.Item>
              <Descriptions.Item label="Total Weight">
                {totalWeight} {selectedUnitName}
              </Descriptions.Item>
              <Descriptions.Item label="Pickup">
                {pickupLocation} ({pickupDate})
              </Descriptions.Item>
              <Descriptions.Item label="Delivery">
                {deliveryLocation} ({deliveryDate})
              </Descriptions.Item>
              <Descriptions.Item label="Estimated Distance">~{distanceKm} km</Descriptions.Item>
              <Descriptions.Item label="Estimated Total Offer">
                <Typography.Text strong style={{ color: color.PRIMARY, fontSize: 16 }}>
                  {formatNpr(estimatedTotal)}
                </Typography.Text>
              </Descriptions.Item>
            </Descriptions>

            <Divider />
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <Button onClick={() => setStep(1)}>Previous</Button>
              <Space>
                <Button
                  icon={<SaveOutlined />}
                  loading={submitting}
                  onClick={() => handleSubmitOrder("DRAFT")}
                >
                  Save to Draft
                </Button>
                <Button
                  type="primary"
                  icon={<SendOutlined />}
                  loading={submitting}
                  onClick={() => handleSubmitOrder("NEW")}
                >
                  Submit Freight Request
                </Button>
              </Space>
            </div>
          </Card>
        </Space>
      )}
    </div>
  );
}

export default OrderCreateWizard;
