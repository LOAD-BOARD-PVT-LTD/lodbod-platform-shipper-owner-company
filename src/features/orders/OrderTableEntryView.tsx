"use client";

import React, { useEffect, useState } from "react";
import {
  DeleteOutlined,
  EnvironmentOutlined,
  PlusOutlined,
  SendOutlined,
  UploadOutlined,
  } from "@ant-design/icons";
import {
  Button,
  Card,
  Col,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Table,
  TimePicker,
} from "antd";
import dayjs from "dayjs";
import { useRouter } from "next/navigation";
import { isShipper } from "@/core/auth/rbac";
import type { GeoCoordinate, ShipperDto, VehicleType } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import MapCanvas from "@/features/shared/components/MapCanvas";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { normalizeVehicleType } from "@/features/fleet/api/fleetNormalizers";
import { normalizeShipper } from "@/features/users-roles/normalizers";
import { unwrapList } from "@/features/users-roles/utils";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import { SHIPMENT_MATERIALS, SHIPMENT_NATURES } from "./constants";
import { appMessage as message } from "@/core/theme/feedback";

interface VehicleGridRow {
  key: string;
  vehicleTypeId: number;
  vehicleTypeName: string;
  weight: number;
  pickupLabour: number;
  deliveryLabour: number;
  remarks: string;
  offerPrice: number;
}

export function OrderTableEntryView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const shipperUser = isShipper(userProfile);

  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>([]);
  const [shippers, setShippers] = useState<ShipperDto[]>([]);
  const [selectedShipperContact, setSelectedShipperContact] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  // Common order fields
  const [pickupCoord, setPickupCoord] = useState<GeoCoordinate>({ lat: 27.0104, lng: 84.8777 });
  const [deliveryCoord, setDeliveryCoord] = useState<GeoCoordinate>({ lat: 27.6939, lng: 85.2818 });
  const [pickupLocation, setPickupLocation] = useState("Birgunj Dry Port, Parsa");
  const [deliveryLocation, setDeliveryLocation] = useState("Kalanki, Kathmandu");
  const [pickupDate, setPickupDate] = useState<string | null>(dayjs().add(1, "day").format("YYYY-MM-DD"));
  const [deliveryDate, setDeliveryDate] = useState<string | null>(dayjs().add(2, "day").format("YYYY-MM-DD"));
  const [pickupStart, setPickupStart] = useState("08:00");
  const [pickupEnd, setPickupEnd] = useState("11:00");
  const [deliveryStart, setDeliveryStart] = useState("10:00");
  const [deliveryEnd, setDeliveryEnd] = useState("15:00");
  const [pickupContactName, setPickupContactName] = useState("");
  const [pickupContactNumber, setPickupContactNumber] = useState("");
  const [deliveryContactName, setDeliveryContactName] = useState("");
  const [deliveryContactNumber, setDeliveryContactNumber] = useState("");
  const [materials, setMaterials] = useState<string[]>(["Construction Materials"]);
  const [natures, setNatures] = useState<string[]>(["Stackable"]);

  const [mapPicker, setMapPicker] = useState<"pickup" | "delivery" | null>(null);

  const [rows, setRows] = useState<VehicleGridRow[]>([
    {
      key: "row-1",
      vehicleTypeId: 1,
      vehicleTypeName: "10-Wheeler Open Truck (18 Ton)",
      weight: 18,
      pickupLabour: 2,
      deliveryLabour: 2,
      remarks: "",
      offerPrice: 65000,
    },
  ]);

  useEffect(() => {
    bffFetch<unknown>("reference/vehicle-types").then((res) => {
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, ["items", "vehicleTypes", "data"]).map(
          normalizeVehicleType
        );
        if (list.length > 0) setVehicleTypes(list);
      }
    });
    if (!shipperUser) {
      bffProxy<unknown>("users/shipper/list", { query: { page: 1, limit: 100 } }).then(
        (res) => {
          if (res.success && res.data) {
            setShippers(
              unwrapList<unknown>(res.data, ["shippers", "data", "items"]).map(
                normalizeShipper
              )
            );
          }
        }
      );
    }
  }, [shipperUser]);

  const updateRow = <K extends keyof VehicleGridRow>(
    idx: number,
    field: K,
    val: VehicleGridRow[K]
  ) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)));
  };

  const handleSubmit = async () => {
    if (!shipperUser && !selectedShipperContact) {
      message.error("Please select a Shipper.");
      return;
    }
    if (!pickupDate || !deliveryDate) {
      message.error("Pickup and delivery dates are required.");
      return;
    }
    if (!pickupContactName.trim() || !pickupContactNumber.trim() || !deliveryContactName.trim() || !deliveryContactNumber.trim()) {
      message.error("Pickup and delivery contact names and phone numbers are required.");
      return;
    }
    if (rows.length === 0 || rows.some((r) => !r.vehicleTypeId || r.weight <= 0)) {
      message.error("Please ensure all vehicle rows have a valid type and weight.");
      return;
    }

    setSubmitting(true);
    try {
      const totalWeight = rows.reduce((s, r) => s + (Number(r.weight) || 0), 0);
      const totalOffer = rows.reduce((s, r) => s + (Number(r.offerPrice) || 0), 0);
      const res = await bffProxy("order", {
        method: "POST",
        body: {
          status: "NEW",
          shipmentMaterials: materials,
          shipmentNature: natures,
          totalWeight,
          unitName: "Ton",
          estimatedPrice: totalOffer,
          shipperContact: shipperUser
            ? userProfile?.user.contactNumber
            : selectedShipperContact,
          pickup: {
            locationName: pickupLocation,
            lat: pickupCoord.lat,
            lng: pickupCoord.lng,
            date: pickupDate,
            startTime: pickupStart,
            endTime: pickupEnd,
            contactPersonName: pickupContactName,
            contactPersonNumber: pickupContactNumber,
          },
          delivery: {
            locationName: deliveryLocation,
            lat: deliveryCoord.lat,
            lng: deliveryCoord.lng,
            date: deliveryDate,
            startTime: deliveryStart,
            endTime: deliveryEnd,
            contactPersonName: deliveryContactName,
            contactPersonNumber: deliveryContactNumber,
          },
          vehicleSpecifications: rows.map((r, idx) => ({
            vehicleSpecificationId: idx + 1,
            vehicleTypeId: r.vehicleTypeId,
            vehicleTypeName: r.vehicleTypeName,
            weight: r.weight,
            unitName: "Ton",
            offerPrice: r.offerPrice,
            pickupLabour: r.pickupLabour,
            deliveryLabour: r.deliveryLabour,
            remarks: r.remarks,
          })),
        },
      });
      if (res.success) {
        message.success("Tabular order request submitted!");
        router.push("/orders");
      } else {
        message.error(res.error?.message ?? "Failed to create order.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Tabular Order Entry"
        subtitle="Rapidly enter shipment details and multi-vehicle allocations in a single grid."
        backHref="/orders/create"
        breadcrumbs={[
          { title: "Requests & Bids", href: "/orders" },
          { title: "Create", href: "/orders/create" },
          { title: "Table Entry" },
        ]}
        extra={
          <Button icon={<UploadOutlined />} onClick={() => router.push("/orders/create/csv")}>
            Via CSV / Excel
          </Button>
        }
      />

      <Card title="Shipment & Route Parameters" style={{ marginBottom: 20, borderRadius: 10 }}>
        <Row gutter={[16, 12]}>
          {!shipperUser && (
            <Col xs={24} md={8}>
              <label style={{ display: "block", marginBottom: 4, fontWeight: 500 }}>
                Shipper
              </label>
              <Select
                showSearch
                style={{ width: "100%" }}
                placeholder="Select shipper"
                value={selectedShipperContact || undefined}
                onChange={setSelectedShipperContact}
                options={shippers.map((s) => ({
                  value: s.contactNumber,
                  label: `${s.companyName} (${s.contactNumber})`,
                }))}
              />
            </Col>
          )}
          <Col xs={24} md={8}>
            <label style={{ display: "block", marginBottom: 4, fontWeight: 500 }}>
              Shipment Materials
            </label>
            <Select
              mode="multiple"
              style={{ width: "100%" }}
              value={materials}
              onChange={setMaterials}
              options={SHIPMENT_MATERIALS.map((m) => ({ value: m, label: m }))}
            />
          </Col>
          <Col xs={24} md={8}>
            <label style={{ display: "block", marginBottom: 4, fontWeight: 500 }}>
              Shipment Nature
            </label>
            <Select
              mode="multiple"
              style={{ width: "100%" }}
              value={natures}
              onChange={setNatures}
              options={SHIPMENT_NATURES.map((n) => ({ value: n, label: n }))}
            />
          </Col>

          <Col xs={24} md={12}>
            <Card type="inner" size="small" title="Pickup Grid Info">
              <Space direction="vertical" style={{ width: "100%" }}>
                <Space.Compact style={{ width: "100%" }}>
                  <Input
                    value={pickupLocation}
                    onChange={(e) => setPickupLocation(e.target.value)}
                    placeholder="Pickup location"
                  />
                  <Button
                    icon={<EnvironmentOutlined />}
                    onClick={() => setMapPicker("pickup")}
                  >
                    {pickupCoord.lat.toFixed(3)}, {pickupCoord.lng.toFixed(3)}
                  </Button>
                </Space.Compact>
                <NepaliDateInput value={pickupDate} onChange={(ad) => setPickupDate(ad)} />
                <Space>
                  <TimePicker
                    format="HH:mm"
                    value={dayjs(pickupStart, "HH:mm")}
                    onChange={(t) => setPickupStart(t ? t.format("HH:mm") : "08:00")}
                  />
                  <TimePicker
                    format="HH:mm"
                    value={dayjs(pickupEnd, "HH:mm")}
                    onChange={(t) => setPickupEnd(t ? t.format("HH:mm") : "11:00")}
                  />
                </Space>
                <Space style={{ width: "100%" }}>
                  <Input
                    placeholder="Pickup Contact Name"
                    value={pickupContactName}
                    onChange={(e) => setPickupContactName(e.target.value)}
                  />
                  <Input
                    placeholder="Pickup Phone"
                    value={pickupContactNumber}
                    onChange={(e) => setPickupContactNumber(e.target.value)}
                  />
                </Space>
              </Space>
            </Card>
          </Col>

          <Col xs={24} md={12}>
            <Card type="inner" size="small" title="Delivery Grid Info">
              <Space direction="vertical" style={{ width: "100%" }}>
                <Space.Compact style={{ width: "100%" }}>
                  <Input
                    value={deliveryLocation}
                    onChange={(e) => setDeliveryLocation(e.target.value)}
                    placeholder="Delivery location"
                  />
                  <Button
                    icon={<EnvironmentOutlined />}
                    onClick={() => setMapPicker("delivery")}
                  >
                    {deliveryCoord.lat.toFixed(3)}, {deliveryCoord.lng.toFixed(3)}
                  </Button>
                </Space.Compact>
                <NepaliDateInput value={deliveryDate} onChange={(ad) => setDeliveryDate(ad)} />
                <Space>
                  <TimePicker
                    format="HH:mm"
                    value={dayjs(deliveryStart, "HH:mm")}
                    onChange={(t) => setDeliveryStart(t ? t.format("HH:mm") : "10:00")}
                  />
                  <TimePicker
                    format="HH:mm"
                    value={dayjs(deliveryEnd, "HH:mm")}
                    onChange={(t) => setDeliveryEnd(t ? t.format("HH:mm") : "15:00")}
                  />
                </Space>
                <Space style={{ width: "100%" }}>
                  <Input
                    placeholder="Delivery Contact Name"
                    value={deliveryContactName}
                    onChange={(e) => setDeliveryContactName(e.target.value)}
                  />
                  <Input
                    placeholder="Delivery Phone"
                    value={deliveryContactNumber}
                    onChange={(e) => setDeliveryContactNumber(e.target.value)}
                  />
                </Space>
              </Space>
            </Card>
          </Col>
        </Row>
      </Card>

      <Card
        title="Vehicle Allocation Grid"
        style={{ borderRadius: 10 }}
        extra={
          <Space>
            <Button
              icon={<PlusOutlined />}
              onClick={() => {
                const vt = vehicleTypes[0];
                setRows((prev) => [
                  ...prev,
                  {
                    key: `row-${Date.now()}`,
                    vehicleTypeId: vt?.vehicleTypeId ?? 1,
                    vehicleTypeName: vt?.name ?? "10-Wheeler Open Truck (18 Ton)",
                    weight: 10,
                    pickupLabour: 0,
                    deliveryLabour: 0,
                    remarks: "",
                    offerPrice: 45000,
                  },
                ]);
              }}
            >
              Add Row
            </Button>
            <Button
              type="primary"
              icon={<SendOutlined />}
              loading={submitting}
              onClick={handleSubmit}
            >
              Submit Orders
            </Button>
          </Space>
        }
      >
        <Table<VehicleGridRow>
          rowKey="key"
          pagination={false}
          scroll={{ x: 960 }}
          dataSource={rows}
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
                    updateRow(idx, "vehicleTypeId", val);
                    if (vt) updateRow(idx, "vehicleTypeName", vt.name);
                  }}
                  options={vehicleTypes.map((v) => ({
                    value: v.vehicleTypeId,
                    label: v.name,
                  }))}
                />
              ),
            },
            {
              title: "Weight (Ton)",
              width: 110,
              render: (_, r, idx) => (
                <InputNumber
                  min={1}
                  value={r.weight}
                  onChange={(v) => updateRow(idx, "weight", Number(v ?? 0))}
                />
              ),
            },
            {
              title: "Pickup Labour",
              width: 110,
              render: (_, r, idx) => (
                <InputNumber
                  min={0}
                  value={r.pickupLabour}
                  onChange={(v) => updateRow(idx, "pickupLabour", Number(v ?? 0))}
                />
              ),
            },
            {
              title: "Delivery Labour",
              width: 110,
              render: (_, r, idx) => (
                <InputNumber
                  min={0}
                  value={r.deliveryLabour}
                  onChange={(v) => updateRow(idx, "deliveryLabour", Number(v ?? 0))}
                />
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
                  onChange={(v) => updateRow(idx, "offerPrice", Number(v ?? 0))}
                />
              ),
            },
            {
              title: "Remarks",
              width: 200,
              render: (_, r, idx) => (
                <Input
                  value={r.remarks}
                  onChange={(e) => updateRow(idx, "remarks", e.target.value)}
                />
              ),
            },
            {
              title: "Action",
              width: 80,
              render: (_, __, idx) =>
                rows.length > 1 ? (
                  <Button
                    danger
                    type="text"
                    icon={<DeleteOutlined />}
                    onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                  />
                ) : null,
            },
          ]}
        />
      </Card>

      <Modal
        open={Boolean(mapPicker)}
        title={`Select ${mapPicker === "pickup" ? "Pickup" : "Delivery"} Coordinate`}
        onCancel={() => setMapPicker(null)}
        onOk={() => setMapPicker(null)}
        width={720}
      >
        <MapCanvas
          center={mapPicker === "pickup" ? pickupCoord : deliveryCoord}
          zoom={9}
          height={360}
          markers={[
            {
              id: "selected",
              lat: mapPicker === "pickup" ? pickupCoord.lat : deliveryCoord.lat,
              lng: mapPicker === "pickup" ? pickupCoord.lng : deliveryCoord.lng,
              title: mapPicker === "pickup" ? "Pickup" : "Delivery",
            },
          ]}
          onMapClick={(coord) => {
            if (mapPicker === "pickup") setPickupCoord(coord);
            else if (mapPicker === "delivery") setDeliveryCoord(coord);
          }}
        />
      </Modal>
    </div>
  );
}

export default OrderTableEntryView;
