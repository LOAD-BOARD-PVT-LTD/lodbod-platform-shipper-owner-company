"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  DeleteOutlined,
  EnvironmentOutlined,
  PlusOutlined,
  SendOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import {
  AutoComplete,
  Button,
  Card,
  Col,
  Input,
  InputNumber,
  Modal,
  Row,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  TimePicker,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { useRouter } from "next/navigation";
import { isShipper, isStaff } from "@/core/auth/rbac";
import type {
  GeoCoordinate,
  ReverseGeocodeResultItem,
  ShipperDto,
  VehicleType,
} from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import type { OsmSearchPlace } from "@/core/cache/geoCache";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import { normalizeVehicleType } from "@/features/fleet/api/fleetNormalizers";
import MapCanvas, { type ResolvedRouteInfo } from "@/features/shared/components/MapCanvas";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { useDebouncedValue } from "@/features/shared/hooks/useDebouncedValue";
import {
  loadRecentSearches,
  loadSavedPlaces,
  recordRecentSearch,
  type RecentSearchItem,
} from "@/features/shared/utils/savedPlacesStore";
import type { SavedPlaceItem } from "@/core/geo/types";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import { normalizeShipper } from "@/features/users-roles/normalizers";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { SHIPMENT_MATERIALS, SHIPMENT_NATURES } from "./constants";

interface MainTableRow {
  key: string;
  shipperContact: string;
  pickupCoordinates: string;
  pickupLocation: string;
  pickupDate: string | null;
  pickupStartTime: string;
  pickupEndTime: string;
  pickupContactName: string;
  pickupContactNumber: string;
  shipmentMaterials: string[];
  shipmentNature: string[];
  deliveryCoordinates: string;
  deliveryLocation: string;
  deliveryDate: string | null;
  deliveryStartTime: string;
  deliveryEndTime: string;
  deliveryContactName: string;
  deliveryContactNumber: string;
}

interface VehicleGridRow {
  key: string;
  vehicleType: string;
  weight: number;
  pickupLabour: number;
  deliveryLabour: number;
  remarks: string;
  offerPrice: number;
}

function formatShipperOptionLabel(s: ShipperDto): string {
  const company = (s.companyName ?? "").trim();
  const contact = (s.contactPersonName ?? "").trim();
  const phone = (s.contactNumber ?? "").trim();
  const primary =
    company && contact && company.toLowerCase() !== contact.toLowerCase()
      ? `${company} — ${contact}`
      : company || contact || `Shipper #${s.shipperId || s.userId}`;
  return phone ? `${primary} (${phone})` : primary;
}

export function OrderTableEntryView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const selfShipperRole = isShipper(userProfile) || isStaff(userProfile);

  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>([]);
  const [shippers, setShippers] = useState<ShipperDto[]>([]);
  const [shippersLoaded, setShippersLoaded] = useState(false);
  const shippersLoading = !selfShipperRole && !shippersLoaded;
  const [submitting, setSubmitting] = useState(false);

  const [mainRow, setMainRow] = useState<MainTableRow>({
    key: "main-1",
    shipperContact: "",
    pickupCoordinates: "27.01040, 84.87770",
    pickupLocation: "Birgunj Dry Port, Parsa",
    pickupDate: dayjs().add(1, "day").format("YYYY-MM-DD"),
    pickupStartTime: "08:00",
    pickupEndTime: "11:00",
    pickupContactName: "",
    pickupContactNumber: "",
    shipmentMaterials: ["Construction Materials"],
    shipmentNature: ["Stackable"],
    deliveryCoordinates: "27.69390, 85.28180",
    deliveryLocation: "Kalanki, Kathmandu",
    deliveryDate: dayjs().add(2, "day").format("YYYY-MM-DD"),
    deliveryStartTime: "10:00",
    deliveryEndTime: "15:00",
    deliveryContactName: "",
    deliveryContactNumber: "",
  });

  const [vehicleRows, setVehicleRows] = useState<VehicleGridRow[]>([
    {
      key: "vehicle-1",
      vehicleType: "",
      weight: 18,
      pickupLabour: 0,
      deliveryLabour: 0,
      remarks: "",
      offerPrice: 65000,
    },
  ]);

  const [mapTarget, setMapTarget] = useState<"pickup" | "delivery" | null>(null);
  const [mapCoord, setMapCoord] = useState<GeoCoordinate>({ lat: 27.0104, lng: 84.8777 });
  const [mapSearchQuery, setMapSearchQuery] = useState("");
  const [searchLang, setSearchLang] = useState<"en" | "ne">("en");
  const [osmMapHits, setOsmMapHits] = useState<OsmSearchPlace[]>([]);
  const [recentPlaces, setRecentPlaces] = useState<RecentSearchItem[]>(() => loadRecentSearches());
  const [savedPlaces] = useState<SavedPlaceItem[]>(() => loadSavedPlaces());
  const [roadRouteInfo, setRoadRouteInfo] = useState<ResolvedRouteInfo | null>(null);
  const [resolvingGeo, setResolvingGeo] = useState(false);
  const debouncedMapSearchQuery = useDebouncedValue(mapSearchQuery, 350);

  useEffect(() => {
    const q = debouncedMapSearchQuery.trim();
    if (!mapTarget || q.length < 2) return;
    const controller = new AbortController();
    bffFetch<OsmSearchPlace[]>("geo/search", {
      query: { q, limit: 6, lang: searchLang },
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted && res.success && Array.isArray(res.data)) {
          setOsmMapHits(res.data);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [debouncedMapSearchQuery, mapTarget, searchLang]);

  useEffect(() => {
    let active = true;
    bffProxy<unknown>("order/vehicle-types", { query: { allowBid: true } }).then((res) => {
      if (!active) return;
      const list =
        res.success && res.data
          ? unwrapList<unknown>(res.data, ["vehicleTypes", "items", "data"]).map(
              normalizeVehicleType
            )
          : [];
      if (list.length > 0) {
        setVehicleTypes(list);
        setVehicleRows((prev) =>
          prev.map((r, i) => (i === 0 && !r.vehicleType ? { ...r, vehicleType: list[0].name } : r))
        );
      } else {
        bffFetch<unknown>("reference/vehicle-types").then((r) => {
          if (!active || !r.success || !r.data) return;
          const fallback = unwrapList<unknown>(r.data, ["items", "vehicleTypes", "data"]).map(
            normalizeVehicleType
          );
          if (fallback.length > 0) {
            setVehicleTypes(fallback);
            setVehicleRows((prev) =>
              prev.map((row, i) =>
                i === 0 && !row.vehicleType ? { ...row, vehicleType: fallback[0].name } : row
              )
            );
          }
        });
      }
    });

    if (!selfShipperRole) {
      bffFetch<unknown>("reference/shippers")
        .then(async (res) => {
          if (!active) return;
          const list =
            res.success && res.data
              ? unwrapList<unknown>(res.data, ["shippers", "items", "data"]).map(normalizeShipper)
              : [];
          if (list.length > 0) {
            setShippers(list);
            return;
          }
          const r = await bffProxy<unknown>("users/shipper/list", {
            query: { page: 1, limit: 200 },
          });
          if (!active || !r.success || !r.data) return;
          setShippers(
            unwrapList<unknown>(r.data, ["shippers", "items", "data"]).map(normalizeShipper)
          );
        })
        .finally(() => {
          if (active) setShippersLoaded(true);
        });
    }

    return () => {
      active = false;
    };
  }, [selfShipperRole]);

  const updateMainRow = <K extends keyof MainTableRow>(field: K, value: MainTableRow[K]) => {
    setMainRow((prev) => ({ ...prev, [field]: value }));
  };

  const updateVehicleRow = <K extends keyof VehicleGridRow>(
    idx: number,
    field: K,
    value: VehicleGridRow[K]
  ) => {
    setVehicleRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  };

  const parseCoord = (raw: string, fallback: GeoCoordinate): GeoCoordinate => {
    const parts = raw.split(",").map((p) => parseFloat(p.trim()));
    if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      return { lat: parts[0], lng: parts[1] };
    }
    return fallback;
  };

  const openMapFor = (target: "pickup" | "delivery") => {
    const coord =
      target === "pickup"
        ? parseCoord(mainRow.pickupCoordinates, { lat: 27.0104, lng: 84.8777 })
        : parseCoord(mainRow.deliveryCoordinates, { lat: 27.6939, lng: 85.2818 });
    setMapCoord(coord);
    setMapTarget(target);
  };

  const applyCoordForTarget = async (target: "pickup" | "delivery", coord: GeoCoordinate) => {
    setMapCoord(coord);
    const formatted = `${coord.lat.toFixed(5)}, ${coord.lng.toFixed(5)}`;
    if (target === "pickup") {
      updateMainRow("pickupCoordinates", formatted);
    } else {
      updateMainRow("deliveryCoordinates", formatted);
    }
    setResolvingGeo(true);
    try {
      const geo = await bffFetch<ReverseGeocodeResultItem[]>("geo/reverse-batch", {
        method: "POST",
        body: { coordinates: [coord] },
      });
      const label = geo.success && geo.data?.[0]?.label ? geo.data[0].label : null;
      if (label) {
        if (target === "pickup") updateMainRow("pickupLocation", label);
        else updateMainRow("deliveryLocation", label);
      }
    } finally {
      setResolvingGeo(false);
    }
  };

  const handleSelectOnMap = async (coord: GeoCoordinate) => {
    if (!mapTarget) return;
    await applyCoordForTarget(mapTarget, coord);
  };

  const pickupParsedCoord = parseCoord(mainRow.pickupCoordinates, {
    lat: 27.0104,
    lng: 84.8777,
  });
  const deliveryParsedCoord = parseCoord(mainRow.deliveryCoordinates, {
    lat: 27.6939,
    lng: 85.2818,
  });

  const handleSubmit = async () => {
    if (!selfShipperRole && !mainRow.shipperContact) {
      message.error("Shipper Contact Number is required.");
      return;
    }
    if (!mainRow.pickupDate || !mainRow.deliveryDate) {
      message.error("Pickup Date and Delivery Date are required.");
      return;
    }
    if (dayjs(mainRow.deliveryDate).isBefore(dayjs(mainRow.pickupDate), "day")) {
      message.error("Delivery Date cannot be earlier than Pickup Date.");
      return;
    }
    if (
      !mainRow.pickupContactName.trim() ||
      !mainRow.pickupContactNumber.trim() ||
      !mainRow.deliveryContactName.trim() ||
      !mainRow.deliveryContactNumber.trim()
    ) {
      message.error("Pickup and Delivery Person Names and Contacts are required.");
      return;
    }
    if (
      vehicleRows.length === 0 ||
      vehicleRows.some((v) => !v.vehicleType || !v.weight || v.weight <= 0)
    ) {
      message.error("Vehicle Type Name and Weight are mandatory for all vehicles.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        shipperContact: selfShipperRole
          ? userProfile?.user?.contactNumber
          : mainRow.shipperContact,
        pickupInfo: {
          coordinates: mainRow.pickupCoordinates,
          locationName: mainRow.pickupLocation,
          date: mainRow.pickupDate,
          startTime: mainRow.pickupStartTime,
          endTime: mainRow.pickupEndTime,
          contactName: mainRow.pickupContactName.trim(),
          contactNumber: mainRow.pickupContactNumber.trim(),
        },
        deliveryInfo: {
          coordinates: mainRow.deliveryCoordinates,
          locationName: mainRow.deliveryLocation,
          date: mainRow.deliveryDate,
          startTime: mainRow.deliveryStartTime,
          endTime: mainRow.deliveryEndTime,
          contactName: mainRow.deliveryContactName.trim(),
          contactNumber: mainRow.deliveryContactNumber.trim(),
        },
        shipmentDetails: {
          materials: mainRow.shipmentMaterials,
          nature: mainRow.shipmentNature,
        },
        vehicles: vehicleRows.map((v) => ({
          type: v.vehicleType,
          weight: v.weight || 0,
          pickupLabour: v.pickupLabour || 0,
          deliveryLabour: v.deliveryLabour || 0,
          remarks: v.remarks || "",
          offerPrice: v.offerPrice || 0,
        })),
      };

      const res = await bffProxy("order/create", {
        method: "POST",
        body: payload,
      });
      if (res.success) {
        message.success("Request Created and Notification Sent Successfully");
        router.push("/orders");
      } else {
        message.error(res.error?.message ?? "Unable to create request. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const shipperOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{ value: string; label: string }> = [];
    for (const s of shippers) {
      const contact = (s.contactNumber ?? "").trim();
      if (!contact || seen.has(contact)) continue;
      seen.add(contact);
      options.push({
        value: contact,
        label: formatShipperOptionLabel(s),
      });
    }
    return options;
  }, [shippers]);

  // Exact 17-column Shipment / Location table matching live test.lodbod.com & OrderByTable.tsx
  const commonColumns: ColumnsType<MainTableRow> = [
    ...(selfShipperRole
      ? []
      : [
          {
            title: "Shipper Contact Number",
            dataIndex: "shipperContact",
            width: 260,
            render: (_: unknown, record: MainTableRow) => (
              <Select
                showSearch
                loading={shippersLoading}
                style={{ width: "100%" }}
                placeholder="Select shipper"
                optionFilterProp="label"
                notFoundContent={
                  shippersLoading ? "Loading shippers..." : "No shippers found"
                }
                value={record.shipperContact || undefined}
                onChange={(val) => updateMainRow("shipperContact", val)}
                options={shipperOptions}
              />
            ),
          },
        ]),
    {
      title: "Pickup Coordinates (lat, lng)",
      dataIndex: "pickupCoordinates",
      width: 210,
      render: (_: unknown, record: MainTableRow) => (
        <Button icon={<EnvironmentOutlined />} onClick={() => openMapFor("pickup")}>
          {record.pickupCoordinates || "Select on Map"}
        </Button>
      ),
    },
    {
      title: "Pickup Location Name",
      dataIndex: "pickupLocation",
      width: 210,
      render: (_: unknown, record: MainTableRow) => (
        <Input
          value={record.pickupLocation}
          onChange={(e) => updateMainRow("pickupLocation", e.target.value)}
        />
      ),
    },
    {
      title: "Pickup Date",
      dataIndex: "pickupDate",
      width: 220,
      render: (_: unknown, record: MainTableRow) => (
        <NepaliDateInput
          value={record.pickupDate}
          onChange={(ad) => updateMainRow("pickupDate", ad)}
        />
      ),
    },
    {
      title: "Pickup Start Time",
      dataIndex: "pickupStartTime",
      width: 150,
      render: (_: unknown, record: MainTableRow) => (
        <TimePicker
          format="HH:mm"
          value={record.pickupStartTime ? dayjs(record.pickupStartTime, "HH:mm") : null}
          onChange={(t) => updateMainRow("pickupStartTime", t ? t.format("HH:mm") : "08:00")}
        />
      ),
    },
    {
      title: "Pickup End Time",
      dataIndex: "pickupEndTime",
      width: 150,
      render: (_: unknown, record: MainTableRow) => (
        <TimePicker
          format="HH:mm"
          value={record.pickupEndTime ? dayjs(record.pickupEndTime, "HH:mm") : null}
          onChange={(t) => updateMainRow("pickupEndTime", t ? t.format("HH:mm") : "11:00")}
        />
      ),
    },
    {
      title: "Pickup Person Name",
      dataIndex: "pickupContactName",
      width: 190,
      render: (_: unknown, record: MainTableRow) => (
        <Input
          value={record.pickupContactName}
          placeholder="Name"
          onChange={(e) => updateMainRow("pickupContactName", e.target.value)}
        />
      ),
    },
    {
      title: "Pickup Person Contact",
      dataIndex: "pickupContactNumber",
      width: 180,
      render: (_: unknown, record: MainTableRow) => (
        <Input
          value={record.pickupContactNumber}
          placeholder="98XXXXXXXX"
          onChange={(e) => updateMainRow("pickupContactNumber", e.target.value)}
        />
      ),
    },
    {
      title: "Shipment Materials",
      dataIndex: "shipmentMaterials",
      width: 220,
      render: (_: unknown, record: MainTableRow) => (
        <Select
          mode="multiple"
          style={{ width: "100%" }}
          value={record.shipmentMaterials}
          onChange={(vals) => updateMainRow("shipmentMaterials", vals)}
          options={SHIPMENT_MATERIALS.map((m) => ({ value: m, label: m }))}
        />
      ),
    },
    {
      title: "Shipment Nature",
      dataIndex: "shipmentNature",
      width: 210,
      render: (_: unknown, record: MainTableRow) => (
        <Select
          mode="multiple"
          style={{ width: "100%" }}
          value={record.shipmentNature}
          onChange={(vals) => updateMainRow("shipmentNature", vals)}
          options={SHIPMENT_NATURES.map((n) => ({ value: n, label: n }))}
        />
      ),
    },
    {
      title: "Delivery Coordinates (lat, lng)",
      dataIndex: "deliveryCoordinates",
      width: 210,
      render: (_: unknown, record: MainTableRow) => (
        <Button icon={<EnvironmentOutlined />} onClick={() => openMapFor("delivery")}>
          {record.deliveryCoordinates || "Select on Map"}
        </Button>
      ),
    },
    {
      title: "Delivery Location Name",
      dataIndex: "deliveryLocation",
      width: 210,
      render: (_: unknown, record: MainTableRow) => (
        <Input
          value={record.deliveryLocation}
          onChange={(e) => updateMainRow("deliveryLocation", e.target.value)}
        />
      ),
    },
    {
      title: "Delivery Date",
      dataIndex: "deliveryDate",
      width: 220,
      render: (_: unknown, record: MainTableRow) => (
        <NepaliDateInput
          value={record.deliveryDate}
          onChange={(ad) => updateMainRow("deliveryDate", ad)}
        />
      ),
    },
    {
      title: "Delivery Start Time",
      dataIndex: "deliveryStartTime",
      width: 150,
      render: (_: unknown, record: MainTableRow) => (
        <TimePicker
          format="HH:mm"
          value={record.deliveryStartTime ? dayjs(record.deliveryStartTime, "HH:mm") : null}
          onChange={(t) => updateMainRow("deliveryStartTime", t ? t.format("HH:mm") : "10:00")}
        />
      ),
    },
    {
      title: "Delivery End Time",
      dataIndex: "deliveryEndTime",
      width: 150,
      render: (_: unknown, record: MainTableRow) => (
        <TimePicker
          format="HH:mm"
          value={record.deliveryEndTime ? dayjs(record.deliveryEndTime, "HH:mm") : null}
          onChange={(t) => updateMainRow("deliveryEndTime", t ? t.format("HH:mm") : "15:00")}
        />
      ),
    },
    {
      title: "Delivery Person Name",
      dataIndex: "deliveryContactName",
      width: 190,
      render: (_: unknown, record: MainTableRow) => (
        <Input
          value={record.deliveryContactName}
          placeholder="Name"
          onChange={(e) => updateMainRow("deliveryContactName", e.target.value)}
        />
      ),
    },
    {
      title: "Delivery Person Contact",
      dataIndex: "deliveryContactNumber",
      width: 180,
      render: (_: unknown, record: MainTableRow) => (
        <Input
          value={record.deliveryContactNumber}
          placeholder="98XXXXXXXX"
          onChange={(e) => updateMainRow("deliveryContactNumber", e.target.value)}
        />
      ),
    },
  ];

  // Exact 7-column Vehicle Specifications table matching live test.lodbod.com & OrderByTable.tsx
  const vehicleColumns: ColumnsType<VehicleGridRow> = [
    {
      title: "Vehicle Type Name",
      dataIndex: "vehicleType",
      width: 240,
      render: (_: unknown, record: VehicleGridRow, idx: number) => (
        <Select
          showSearch
          style={{ width: "100%" }}
          placeholder="Select vehicle type"
          optionFilterProp="label"
          value={record.vehicleType || undefined}
          onChange={(val) => updateVehicleRow(idx, "vehicleType", val)}
          options={vehicleTypes.map((vt) => ({
            value: vt.name,
            label: vt.name,
          }))}
        />
      ),
    },
    {
      title: "Weight",
      dataIndex: "weight",
      width: 120,
      render: (_: unknown, record: VehicleGridRow, idx: number) => (
        <InputNumber
          min={0.5}
          step={0.5}
          style={{ width: "100%" }}
          value={record.weight}
          onChange={(v) => updateVehicleRow(idx, "weight", Number(v ?? 0))}
        />
      ),
    },
    {
      title: "Pickup Labour",
      dataIndex: "pickupLabour",
      width: 120,
      render: (_: unknown, record: VehicleGridRow, idx: number) => (
        <InputNumber
          min={0}
          style={{ width: "100%" }}
          value={record.pickupLabour}
          onChange={(v) => updateVehicleRow(idx, "pickupLabour", Number(v ?? 0))}
        />
      ),
    },
    {
      title: "Delivery Labour",
      dataIndex: "deliveryLabour",
      width: 120,
      render: (_: unknown, record: VehicleGridRow, idx: number) => (
        <InputNumber
          min={0}
          style={{ width: "100%" }}
          value={record.deliveryLabour}
          onChange={(v) => updateVehicleRow(idx, "deliveryLabour", Number(v ?? 0))}
        />
      ),
    },
    {
      title: "Remarks",
      dataIndex: "remarks",
      width: 200,
      render: (_: unknown, record: VehicleGridRow, idx: number) => (
        <Input
          value={record.remarks}
          onChange={(e) => updateVehicleRow(idx, "remarks", e.target.value)}
        />
      ),
    },
    {
      title: "Offer Price",
      dataIndex: "offerPrice",
      width: 150,
      render: (_: unknown, record: VehicleGridRow, idx: number) => (
        <InputNumber
          min={0}
          step={500}
          style={{ width: "100%" }}
          value={record.offerPrice}
          onChange={(v) => updateVehicleRow(idx, "offerPrice", Number(v ?? 0))}
        />
      ),
    },
    {
      title: "Action",
      key: "action",
      width: 100,
      render: (_: unknown, __: VehicleGridRow, idx: number) => (
        <Button
          danger
          icon={<DeleteOutlined />}
          disabled={vehicleRows.length <= 1}
          onClick={() =>
            setVehicleRows((prev) => prev.filter((_, i) => i !== idx))
          }
        >
          Delete
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Tabular Order Entry"
        subtitle="Enter shipment/location parameters and vehicle specifications across the two-table grid."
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

      <Card title="Shipment & Location Details" style={{ marginBottom: 20, borderRadius: 10 }}>
        <Table<MainTableRow>
          rowKey="key"
          pagination={false}
          scroll={{ x: 2800 }}
          dataSource={[mainRow]}
          columns={commonColumns}
        />
      </Card>

      <Card
        title="Vehicle Specifications"
        style={{ borderRadius: 10 }}
        extra={
          <Space>
            <Button
              icon={<PlusOutlined />}
              onClick={() =>
                setVehicleRows((prev) => [
                  ...prev,
                  {
                    key: `vehicle-${Date.now()}`,
                    vehicleType: vehicleTypes[0]?.name ?? "",
                    weight: 10,
                    pickupLabour: 0,
                    deliveryLabour: 0,
                    remarks: "",
                    offerPrice: 45000,
                  },
                ])
              }
            >
              + Add Vehicle
            </Button>
            <Button
              type="primary"
              icon={<SendOutlined />}
              loading={submitting}
              onClick={handleSubmit}
            >
              Submit
            </Button>
          </Space>
        }
      >
        <Table<VehicleGridRow>
          rowKey="key"
          pagination={false}
          scroll={{ x: 1050 }}
          dataSource={vehicleRows}
          columns={vehicleColumns}
        />
      </Card>

      <Modal
        open={Boolean(mapTarget)}
        centered
        title={`Select ${mapTarget === "pickup" ? "Pickup" : "Delivery"} Coordinate (OpenStreetMap)`}
        onCancel={() => {
          setMapTarget(null);
          setMapSearchQuery("");
          setOsmMapHits([]);
        }}
        onOk={() => {
          setMapTarget(null);
          setMapSearchQuery("");
          setOsmMapHits([]);
        }}
        width={840}
        styles={{ body: { maxHeight: "76vh", overflowY: "auto", paddingTop: 8 } }}
      >
        <Space direction="vertical" size={8} style={{ width: "100%", marginBottom: 10 }}>
          <Row gutter={8} align="middle">
            <Col xs={24} sm={19}>
              <AutoComplete
                style={{ width: "100%" }}
                value={mapSearchQuery}
                onChange={(v) => setMapSearchQuery(v)}
                onSelect={(val) => {
                  const hit = osmMapHits.find((h) => h.label === val);
                  if (hit && mapTarget) {
                    const coord = { lat: hit.lat, lng: hit.lng };
                    const formatted = `${coord.lat.toFixed(5)}, ${coord.lng.toFixed(5)}`;
                    setMapCoord(coord);
                    if (mapTarget === "pickup") {
                      updateMainRow("pickupCoordinates", formatted);
                      updateMainRow("pickupLocation", hit.label);
                    } else {
                      updateMainRow("deliveryCoordinates", formatted);
                      updateMainRow("deliveryLocation", hit.label);
                    }
                    setRecentPlaces(
                      recordRecentSearch({ label: hit.label, lat: hit.lat, lng: hit.lng })
                    );
                  }
                }}
                options={osmMapHits.map((h) => ({
                  value: h.label,
                  label: `${h.label} (${h.lat.toFixed(4)}, ${h.lng.toFixed(4)})`,
                }))}
                placeholder={
                  searchLang === "ne"
                    ? "सडक, चोक, राजमार्ग वा सहर खोज्नुहोस्..."
                    : "Search OpenStreetMap street, chowk, highway, or city..."
                }
                allowClear
              />
            </Col>
            <Col xs={24} sm={5}>
              <Segmented
                block
                size="small"
                value={searchLang}
                onChange={(v) => setSearchLang(v as "en" | "ne")}
                options={[
                  { label: "EN", value: "en" },
                  { label: "नेपाली", value: "ne" },
                ]}
              />
            </Col>
          </Row>
          {(savedPlaces.length > 0 || recentPlaces.length > 0) && (
            <Space wrap size={[4, 4]}>
              {savedPlaces.slice(0, 3).map((sp) => (
                <Tag
                  key={sp.id}
                  color="purple"
                  style={{ cursor: "pointer" }}
                  onClick={() => {
                    if (!mapTarget) return;
                    const formatted = `${sp.lat.toFixed(5)}, ${sp.lng.toFixed(5)}`;
                    setMapCoord({ lat: sp.lat, lng: sp.lng });
                    if (mapTarget === "pickup") {
                      updateMainRow("pickupCoordinates", formatted);
                      updateMainRow("pickupLocation", sp.label);
                    } else {
                      updateMainRow("deliveryCoordinates", formatted);
                      updateMainRow("deliveryLocation", sp.label);
                    }
                  }}
                >
                  [{sp.kind}] {sp.label.slice(0, 22)}
                </Tag>
              ))}
              {recentPlaces.slice(0, 3).map((rp) => (
                <Tag
                  key={`${rp.label}-${rp.ts}`}
                  style={{ cursor: "pointer" }}
                  onClick={() => {
                    if (!mapTarget) return;
                    const formatted = `${rp.lat.toFixed(5)}, ${rp.lng.toFixed(5)}`;
                    setMapCoord({ lat: rp.lat, lng: rp.lng });
                    if (mapTarget === "pickup") {
                      updateMainRow("pickupCoordinates", formatted);
                      updateMainRow("pickupLocation", rp.label);
                    } else {
                      updateMainRow("deliveryCoordinates", formatted);
                      updateMainRow("deliveryLocation", rp.label);
                    }
                  }}
                >
                  Recent: {rp.label.slice(0, 20)}
                </Tag>
              ))}
            </Space>
          )}
          <Space wrap>
            {roadRouteInfo && (
              <Tag color="blue">
                {roadRouteInfo.source === "osrm" ? "Road" : "Est. Road"}:{" "}
                {roadRouteInfo.distanceKm} km · ~{roadRouteInfo.durationText}
              </Tag>
            )}
            <Tag color="green">
              {mapCoord.lat.toFixed(5)}, {mapCoord.lng.toFixed(5)}
            </Tag>
            {resolvingGeo && <Tag color="processing">Resolving exact OSM address...</Tag>}
          </Space>
        </Space>
        <MapCanvas
          center={mapCoord}
          zoom={12}
          height={340}
          fitBounds={false}
          markers={[
            {
              id: "pickup",
              lat: pickupParsedCoord.lat,
              lng: pickupParsedCoord.lng,
              title: "Pickup Location",
              subtitle: mainRow.pickupLocation,
              color: color.SUCCESS,
              draggable: true,
              pinLabel: "P",
            },
            {
              id: "delivery",
              lat: deliveryParsedCoord.lat,
              lng: deliveryParsedCoord.lng,
              title: "Delivery Location",
              subtitle: mainRow.deliveryLocation,
              color: color.PRIMARY,
              draggable: true,
              pinLabel: "D",
            },
          ]}
          routePoints={[pickupParsedCoord, deliveryParsedCoord]}
          onMapClick={handleSelectOnMap}
          onMarkerDragEnd={(id, coord) => {
            if (id === "pickup" || id === "delivery") {
              void applyCoordForTarget(id, coord);
            }
          }}
          onRouteResolved={(info) => setRoadRouteInfo(info)}
        />
      </Modal>
    </div>
  );
}

export default OrderTableEntryView;
