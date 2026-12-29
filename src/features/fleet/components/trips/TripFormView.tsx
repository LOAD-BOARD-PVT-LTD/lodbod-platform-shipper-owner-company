"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { EnvironmentOutlined, EyeOutlined } from "@ant-design/icons";
import {
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Typography,
} from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import { useRouter } from "next/navigation";
import { hasPermission, isShipper, isStaff } from "@/core/auth/rbac";
import type { DriverDto, GeoCoordinate, TripDto, VehicleDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import FileUploadField from "@/features/shared/components/FileUploadField";
import MapCanvas from "@/features/shared/components/MapCanvas";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { normalizeDriver } from "@/features/users-roles/normalizers";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { fleetApi } from "../../api/fleetApi";
import { normalizeTrip, normalizeVehicle } from "../../api/fleetNormalizers";
import AccessRestrictedCard from "../AccessRestrictedCard";

export function TripFormView({ tripId }: { tripId?: string }) {
  const router = useRouter();
  const [form] = Form.useForm();
  const userProfile = useAppStore((s) => s.userProfile);
  const shipperOrStaff = isShipper(userProfile) || isStaff(userProfile);
  const isEdit = Boolean(tripId);
  const canAccess = hasPermission(userProfile, isEdit ? "trip:update" : "trip:create");

  const [loading, setLoading] = useState(canAccess);
  const [submitting, setSubmitting] = useState(false);
  const [vehicles, setVehicles] = useState<VehicleDto[]>([]);
  const [drivers, setDrivers] = useState<DriverDto[]>([]);
  const [documents, setDocuments] = useState<UploadFile[]>([]);
  const [searchingVehicle, setSearchingVehicle] = useState(false);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [mapPicker, setMapPicker] = useState<"pickup" | "delivery" | null>(null);
  const [showRouteModal, setShowRouteModal] = useState(false);
  const [pickedCoord, setPickedCoord] = useState<GeoCoordinate>({
    lat: 27.671041,
    lng: 85.307422,
  });

  const pickupLocation = Form.useWatch("pickupLocation", form) as string | undefined;
  const deliveryLocation = Form.useWatch("deliveryLocation", form) as string | undefined;
  const pickupLat = Form.useWatch("pickupLat", form) as number | undefined;
  const pickupLng = Form.useWatch("pickupLng", form) as number | undefined;
  const deliveryLat = Form.useWatch("deliveryLat", form) as number | undefined;
  const deliveryLng = Form.useWatch("deliveryLng", form) as number | undefined;

  useEffect(() => {
    if (pickupLocation && deliveryLocation) {
      form.setFieldValue("route", `${pickupLocation} - ${deliveryLocation}`);
    }
  }, [pickupLocation, deliveryLocation, form]);

  useEffect(() => {
    if (!canAccess) return;
    let active = true;
    const load = async () => {
      try {
        const [vehRes, drvRes, tripRes] = await Promise.all([
          fleetApi.listVehicles({ page: 1, limit: 100, vehicleFor: "trip" }),
          fleetApi.listDrivers({ page: 1, limit: 100 }),
          tripId ? fleetApi.getTrip(tripId) : Promise.resolve(null),
        ]);
        if (!active) return;

        if (vehRes.success && vehRes.data) {
          setVehicles(
            unwrapList<unknown>(vehRes.data, ["items", "vehicles", "data"]).map(
              normalizeVehicle
            )
          );
        }
        if (drvRes.success && drvRes.data) {
          setDrivers(
            unwrapList<unknown>(drvRes.data, ["drivers", "data", "items"]).map(
              normalizeDriver
            )
          );
        }

        if (tripRes && tripRes.success && tripRes.data) {
          const t = normalizeTrip(tripRes.data);
          form.setFieldsValue({
            vehicleId: t.vehicleId,
            driverId: t.driverId,
            pickupLocation: t.pickupLabel || t.pickupLocation,
            pickupLat: t.pickupLat,
            pickupLng: t.pickupLng,
            deliveryLocation: t.deliveryLabel || t.deliveryLocation,
            deliveryLat: t.deliveryLat,
            deliveryLng: t.deliveryLng,
            route: `${t.pickupLabel || t.pickupLocation} - ${
              t.deliveryLabel || t.deliveryLocation
            }`,
            scheduledDate: t.entryDate ?? t.scheduledDate ?? null,
            transportCompany: t.transportCompany ?? "",
            material: t.material ?? "",
            estimatedDistanceKm: t.estimatedDistanceKm,
          });
        } else {
          form.setFieldsValue({
            pickupLocation: "Birgunj Dry Port, Parsa",
            pickupLat: 27.0104,
            pickupLng: 84.8777,
            deliveryLocation: "Kalanki, Kathmandu",
            deliveryLat: 27.6939,
            deliveryLng: 85.2818,
            route: "Birgunj Dry Port, Parsa - Kalanki, Kathmandu",
            estimatedDistanceKm: 135,
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [canAccess, tripId, form]);

  const handleVehicleSelect = (vehicleId: number) => {
    const v = vehicles.find((item) => item.vehicleId === vehicleId);
    if (v?.driverId) {
      form.setFieldValue("driverId", v.driverId);
    }
  };

  const handleVehiclePartialSearch = (query: string) => {
    if (!shipperOrStaff) return;
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    const trimmed = query.trim();
    if (!trimmed) return;
    searchTimerRef.current = setTimeout(async () => {
      setSearchingVehicle(true);
      try {
        const res = await fleetApi.partialSearchVehicles(trimmed);
        if (res.success && res.data) {
          setVehicles(
            unwrapList<unknown>(res.data, ["items", "vehicles", "data"]).map(
              normalizeVehicle
            )
          );
        }
      } finally {
        setSearchingVehicle(false);
      }
    }, 450);
  };

  const handleConfirmMapPick = async () => {
    if (!mapPicker) return;
    const geoRes = await fleetApi.reverseGeocodeBatch([pickedCoord]);
    const label =
      geoRes.success && geoRes.data?.[0]?.label
        ? geoRes.data[0].label
        : `${pickedCoord.lat.toFixed(4)}, ${pickedCoord.lng.toFixed(4)}`;

    if (mapPicker === "pickup") {
      form.setFieldsValue({
        pickupLat: pickedCoord.lat,
        pickupLng: pickedCoord.lng,
        pickupLocation: label,
      });
    } else {
      form.setFieldsValue({
        deliveryLat: pickedCoord.lat,
        deliveryLng: pickedCoord.lng,
        deliveryLocation: label,
      });
    }
    setMapPicker(null);
  };

  const routePoints = useMemo<GeoCoordinate[]>(() => {
    if (
      Number.isFinite(pickupLat) &&
      Number.isFinite(pickupLng) &&
      Number.isFinite(deliveryLat) &&
      Number.isFinite(deliveryLng)
    ) {
      return [
        { lat: pickupLat!, lng: pickupLng! },
        { lat: deliveryLat!, lng: deliveryLng! },
      ];
    }
    return [];
  }, [pickupLat, pickupLng, deliveryLat, deliveryLng]);

  if (!canAccess) {
    return (
      <AccessRestrictedCard
        subtitle={`You do not have permission to ${isEdit ? "edit" : "create"} trips.`}
      />
    );
  }

  const handleFinish = async (values: Record<string, unknown>) => {
    setSubmitting(true);
    try {
      const vehicle = vehicles.find((v) => v.vehicleId === values.vehicleId);
      const driver = drivers.find((d) => d.driverId === values.driverId);

      if (vehicle && ["MAINTENANCE", "OFF_DUTY"].includes(vehicle.status)) {
        message.warning(
          `Vehicle ${vehicle.vehicleNumber} is currently ${vehicle.status}. Select an available vehicle.`
        );
        setSubmitting(false);
        return;
      }

      const uploadedMediaIds = documents
        .map((d) => (d.response as { mediaId?: number; id?: number } | undefined)?.mediaId ??
          (d.response as { id?: number } | undefined)?.id)
        .filter((id): id is number => typeof id === "number");

      const payload: Partial<TripDto> & Record<string, unknown> = {
        vehicle: values.vehicleId ? Number(values.vehicleId) : undefined,
        vehicleId: values.vehicleId ? Number(values.vehicleId) : undefined,
        vehicleNumber: vehicle?.vehicleNumber ?? "",
        vehicleTypeName: vehicle?.vehicleTypeName,
        driverId: values.driverId ? Number(values.driverId) : vehicle?.driverId ?? undefined,
        driverName: driver?.fullName ?? vehicle?.driverName ?? "Assigned Driver",
        driverContact: driver?.contactNumber,
        pickupLocation: String(values.pickupLocation ?? ""),
        pickupLabel: String(values.pickupLocation ?? ""),
        pickupLat: Number(values.pickupLat ?? 27.0104),
        pickupLng: Number(values.pickupLng ?? 84.8777),
        deliveryLocation: String(values.deliveryLocation ?? ""),
        deliveryLabel: String(values.deliveryLocation ?? ""),
        deliveryLat: Number(values.deliveryLat ?? 27.6939),
        deliveryLng: Number(values.deliveryLng ?? 85.2818),
        locationFrom: {
          lat: Number(values.pickupLat ?? 27.0104),
          lng: Number(values.pickupLng ?? 84.8777),
          location: String(values.pickupLocation ?? ""),
        },
        locationTo: {
          lat: Number(values.deliveryLat ?? 27.6939),
          lng: Number(values.deliveryLng ?? 85.2818),
          location: String(values.deliveryLocation ?? ""),
        },
        entryDate: (values.scheduledDate as string) || undefined,
        scheduledDate: (values.scheduledDate as string) || undefined,
        queueDate: new Date().toISOString(),
        transportCompany: (values.transportCompany as string) || undefined,
        material: Array.isArray(values.material)
          ? (values.material as string[]).join(", ")
          : (values.material as string) || undefined,
        estimatedDistanceKm: values.estimatedDistanceKm
          ? Number(values.estimatedDistanceKm)
          : undefined,
        ...(uploadedMediaIds.length > 0 ? { tripDocument: uploadedMediaIds } : {}),
      };

      const res = isEdit
        ? await fleetApi.updateTrip(tripId!, payload)
        : await fleetApi.createTrip(payload);

      if (res.success) {
        message.success(isEdit ? "Trip Edit Successful" : "Trip Created");
        router.push("/trip");
      } else {
        message.error(res.error?.message || "Failed to save trip");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={isEdit ? "Edit Trip" : "Create Trip"}
        subtitle="Track, manage and create trips."
        backHref="/trip"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Trip", href: "/trip" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Spin spinning={loading}>
            <Card
              title="Trip Details"
              style={{ borderRadius: 12, borderColor: color.BORDER_GREY }}
            >
              <Form form={form} layout="vertical" onFinish={(vals) => void handleFinish(vals)}>
                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name="vehicleId"
                      label="Vehicle No."
                      rules={
                        shipperOrStaff
                          ? [{ required: true, message: "Please select the vehicle number!" }]
                          : []
                      }
                    >
                      <Select
                        showSearch
                        optionFilterProp="label"
                        loading={searchingVehicle}
                        placeholder="Select vehicle"
                        onSearch={handleVehiclePartialSearch}
                        onChange={handleVehicleSelect}
                        options={vehicles.map((v) => ({
                          label: `${v.vehicleNumber} (${v.status})`,
                          value: v.vehicleId,
                        }))}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="driverId" label="Driver">
                      <Select
                        allowClear
                        showSearch
                        optionFilterProp="label"
                        placeholder="Auto-assigned or select driver"
                        options={drivers.map((d) => ({
                          label: `${d.fullName} (${d.contactNumber})`,
                          value: d.driverId,
                        }))}
                      />
                    </Form.Item>
                  </Col>

                  <Col xs={24}>
                    <Form.Item
                      name="pickupLocation"
                      label="From"
                      rules={[{ required: true, message: "Please select the from location!" }]}
                    >
                      <Input
                        placeholder="Pickup address"
                        addonAfter={
                          <Button
                            type="link"
                            size="small"
                            icon={<EnvironmentOutlined />}
                            onClick={() => {
                              setPickedCoord({
                                lat: pickupLat ?? 27.0104,
                                lng: pickupLng ?? 84.8777,
                              });
                              setMapPicker("pickup");
                            }}
                          >
                            Pin on Map
                          </Button>
                        }
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={12}>
                    <Form.Item name="pickupLat" label="Pickup Latitude">
                      <InputNumber style={{ width: "100%" }} step={0.0001} />
                    </Form.Item>
                  </Col>
                  <Col xs={12}>
                    <Form.Item name="pickupLng" label="Pickup Longitude">
                      <InputNumber style={{ width: "100%" }} step={0.0001} />
                    </Form.Item>
                  </Col>

                  <Col xs={24}>
                    <Form.Item
                      name="deliveryLocation"
                      label="To"
                      rules={[{ required: true, message: "Please select the to location!" }]}
                    >
                      <Input
                        placeholder="Delivery address"
                        addonAfter={
                          <Button
                            type="link"
                            size="small"
                            icon={<EnvironmentOutlined />}
                            onClick={() => {
                              setPickedCoord({
                                lat: deliveryLat ?? 27.6939,
                                lng: deliveryLng ?? 85.2818,
                              });
                              setMapPicker("delivery");
                            }}
                          >
                            Pin on Map
                          </Button>
                        }
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={12}>
                    <Form.Item name="deliveryLat" label="Delivery Latitude">
                      <InputNumber style={{ width: "100%" }} step={0.0001} />
                    </Form.Item>
                  </Col>
                  <Col xs={12}>
                    <Form.Item name="deliveryLng" label="Delivery Longitude">
                      <InputNumber style={{ width: "100%" }} step={0.0001} />
                    </Form.Item>
                  </Col>

                  {!shipperOrStaff && (
                    <Col xs={24}>
                      <Form.Item name="route" label="Route">
                        <Input
                          disabled
                          addonAfter={
                            <Button
                              type="link"
                              size="small"
                              icon={<EyeOutlined />}
                              onClick={() => {
                                if (routePoints.length < 2) {
                                  message.error("Please select pickup and delivery locations");
                                  return;
                                }
                                setShowRouteModal(true);
                              }}
                            >
                              Show on Map
                            </Button>
                          }
                        />
                      </Form.Item>
                    </Col>
                  )}

                  <Col xs={24} md={12}>
                    <Form.Item
                      name="scheduledDate"
                      label="Pickup Date"
                      rules={[{ required: true, message: "Please select pickup date!" }]}
                    >
                      <NepaliDateInput
                        value={form.getFieldValue("scheduledDate")}
                        onChange={(ad) => form.setFieldValue("scheduledDate", ad)}
                      />
                    </Form.Item>
                  </Col>

                  <Col xs={24} md={12}>
                    <Form.Item name="estimatedDistanceKm" label="Estimated Distance (km)">
                      <InputNumber style={{ width: "100%" }} min={1} />
                    </Form.Item>
                  </Col>

                  {!shipperOrStaff && (
                    <Col xs={24} md={12}>
                      <Form.Item name="transportCompany" label="Transport Company">
                        <Input placeholder="Transport Company" />
                      </Form.Item>
                    </Col>
                  )}

                  <Col xs={24} md={12}>
                    <Form.Item name="material" label="Material">
                      <Input placeholder="e.g. Cement, Steel Rods, FMCG" />
                    </Form.Item>
                  </Col>

                  {!shipperOrStaff && (
                    <Col xs={24}>
                      <Form.Item label="Upload Document">
                        <FileUploadField
                          value={documents}
                          onChange={setDocuments}
                          uploadEndpoint="/api/bff/proxy/vehicle/upload"
                          label="Upload Document"
                        />
                      </Form.Item>
                    </Col>
                  )}
                </Row>

                <Space style={{ display: "flex", justifyContent: "flex-end" }}>
                  <Button onClick={() => router.push("/trip")}>Cancel</Button>
                  <Button type="primary" htmlType="submit" loading={submitting}>
                    {isEdit ? "Update" : "Submit"}
                  </Button>
                </Space>
              </Form>
            </Card>
          </Spin>
        </Col>

        <Col xs={24} lg={10}>
          <Card
            title="Route Preview"
            style={{ borderRadius: 12, borderColor: color.BORDER_GREY }}
          >
            <MapCanvas
              key={`trip-form-map-${pickupLat}-${pickupLng}-${deliveryLat}-${deliveryLng}`}
              center={
                routePoints.length === 2
                  ? {
                      lat: (routePoints[0].lat + routePoints[1].lat) / 2,
                      lng: (routePoints[0].lng + routePoints[1].lng) / 2,
                    }
                  : { lat: 27.671041, lng: 85.307422 }
              }
              zoom={8}
              height={460}
              markers={
                routePoints.length === 2
                  ? [
                      {
                        id: "p",
                        lat: routePoints[0].lat,
                        lng: routePoints[0].lng,
                        title: "Pickup",
                        color: color.INFO,
                      },
                      {
                        id: "d",
                        lat: routePoints[1].lat,
                        lng: routePoints[1].lng,
                        title: "Delivery",
                        color: color.SUCCESS,
                      },
                    ]
                  : []
              }
              routePoints={routePoints}
            />
          </Card>
        </Col>
      </Row>

      <Modal
        open={Boolean(mapPicker)}
        title={
          mapPicker === "pickup"
            ? "Pin Pickup Location on Map"
            : "Pin Delivery Location on Map"
        }
        width={720}
        onCancel={() => setMapPicker(null)}
        onOk={() => void handleConfirmMapPick()}
        okText="Use Selected Coordinate"
        centered
      >
        <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
          Selected: {pickedCoord.lat.toFixed(5)}, {pickedCoord.lng.toFixed(5)}
        </Typography.Paragraph>
        <MapCanvas
          center={pickedCoord}
          zoom={10}
          height={380}
          onMapClick={(coord) => setPickedCoord(coord)}
          markers={[
            {
              id: "picked",
              lat: pickedCoord.lat,
              lng: pickedCoord.lng,
              title: "Selected Point",
              color: color.PRIMARY,
            },
          ]}
        />
      </Modal>

      <Modal
        open={showRouteModal}
        title="Route Map"
        width={780}
        footer={null}
        onCancel={() => setShowRouteModal(false)}
        centered
      >
        <MapCanvas
          center={
            routePoints.length === 2
              ? {
                  lat: (routePoints[0].lat + routePoints[1].lat) / 2,
                  lng: (routePoints[0].lng + routePoints[1].lng) / 2,
                }
              : { lat: 27.671041, lng: 85.307422 }
          }
          zoom={8}
          height={420}
          markers={
            routePoints.length === 2
              ? [
                  { id: "p", lat: routePoints[0].lat, lng: routePoints[0].lng, title: "From", color: color.INFO },
                  { id: "d", lat: routePoints[1].lat, lng: routePoints[1].lng, title: "To", color: color.SUCCESS },
                ]
              : []
          }
          routePoints={routePoints}
        />
      </Modal>
    </div>
  );
}

export default TripFormView;
