"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Card,
  Col,
  Divider,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  Tabs,
  Typography,
} from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import { useRouter } from "next/navigation";
import type {
  VehicleCategory,
  VehicleDto,
  VehicleOwnerDto,
  VehicleType,
} from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import FileUploadField from "@/features/shared/components/FileUploadField";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { normalizeVehicleOwner } from "@/features/users-roles/normalizers";
import { unwrapList } from "@/features/users-roles/utils";
import { fleetApi } from "../../api/fleetApi";
import {
  normalizeVehicle,
  normalizeVehicleCategory,
  normalizeVehicleType,
} from "../../api/fleetNormalizers";
import {
  EMBOSSED_STATES,
  formatPlateParts,
  NEPAL_PROVINCES,
  NEPAL_ZONES,
  PLATE_SYMBOLS,
  type PlateType,
} from "../../utils/plateNumber";
import { appMessage as message } from "@/core/theme/feedback";

interface PlateColorOption {
  id: number;
  key: string;
  value: string;
}

export function VehicleFormView({ vehicleId }: { vehicleId?: string }) {
  const router = useRouter();
  const [form] = Form.useForm();
  const isEdit = Boolean(vehicleId);

  const [activeTab, setActiveTab] = useState("details");
  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);

  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>([]);
  const [plateColors, setPlateColors] = useState<PlateColorOption[]>([]);
  const [owners, setOwners] = useState<VehicleOwnerDto[]>([]);

  const [selectedCategoryId, setSelectedCategoryId] = useState<number | undefined>();
  const [plateType, setPlateType] = useState<PlateType>("PROVINCIAL");
  const [plateError, setPlateError] = useState<string | null>(null);
  const [checkingUnique, setCheckingUnique] = useState(false);
  const uniqueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [blueBookFiles, setBlueBookFiles] = useState<UploadFile[]>([]);
  const [insuranceFiles, setInsuranceFiles] = useState<UploadFile[]>([]);
  const [routePermitFiles, setRoutePermitFiles] = useState<UploadFile[]>([]);
  const [fitnessFiles, setFitnessFiles] = useState<UploadFile[]>([]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [catRes, typeRes, colorRes, ownRes, vehRes] = await Promise.all([
          fleetApi.listVehicleCategories({ page: 1, limit: 100 }),
          fleetApi.listVehicleTypes({ page: 1, limit: 100 }),
          fleetApi.getReference<PlateColorOption[]>("plate-colors"),
          fleetApi.listVehicleOwners({ page: 1, limit: 100 }),
          vehicleId ? fleetApi.getVehicle(vehicleId) : Promise.resolve(null),
        ]);
        if (!active) return;

        if (catRes.success && catRes.data) {
          setCategories(
            unwrapList<unknown>(catRes.data, ["items", "categories", "data"]).map(
              normalizeVehicleCategory
            )
          );
        }
        if (typeRes.success && typeRes.data) {
          setVehicleTypes(
            unwrapList<unknown>(typeRes.data, ["items", "vehicleTypes", "data"]).map(
              normalizeVehicleType
            )
          );
        }
        if (colorRes.success && colorRes.data) {
          setPlateColors(unwrapList<PlateColorOption>(colorRes.data, ["items", "plateColors", "data"]));
        }
        if (ownRes.success && ownRes.data) {
          setOwners(
            unwrapList<unknown>(ownRes.data, ["vehicleOwners", "data", "items"]).map(
              normalizeVehicleOwner
            )
          );
        }

        if (vehRes && vehRes.success && vehRes.data) {
          const v = normalizeVehicle(vehRes.data);
          setSelectedCategoryId(v.vehicleCategoryId);
          setPlateType(v.plateType || "PROVINCIAL");
          form.setFieldsValue({
            vehicleCategoryId: v.vehicleCategoryId,
            vehicleTypeId: v.vehicleTypeId,
            capacity: v.capacity,
            unitName: v.unitName || "Ton",
            plateType: v.plateType,
            plateColor: v.plateColor || "Black",
            vehicleNumber: v.vehicleNumber,
            vehicleOwnerId: v.vehicleOwnerId,
            isContractVehicle: Boolean(v.isContractVehicle),
            blueBookExpiry: v.blueBookExpiry ?? null,
            insuranceExpiry: v.insuranceExpiry ?? null,
            routePermitExpiry: v.routePermitExpiry ?? null,
            fitnessExpiry: v.fitnessExpiry ?? null,
          });
        } else {
          form.setFieldsValue({
            plateType: "PROVINCIAL",
            plateColor: "Black",
            unitName: "Ton",
            isContractVehicle: false,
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
  }, [vehicleId, form]);

  const filteredTypes = useMemo(() => {
    if (!selectedCategoryId) return vehicleTypes;
    return vehicleTypes.filter((t) => t.vehicleCategoryId === selectedCategoryId);
  }, [vehicleTypes, selectedCategoryId]);

  const handleCategoryChange = (catId: number) => {
    setSelectedCategoryId(catId);
    form.setFieldsValue({ vehicleTypeId: undefined, capacity: undefined });
  };

  const handleTypeChange = (typeId: number) => {
    const found = vehicleTypes.find((t) => t.vehicleTypeId === typeId);
    if (found) {
      form.setFieldsValue({
        capacity: found.capacity ?? 10,
        unitName: found.unitName ?? "Ton",
      });
    }
  };

  const triggerUniqueCheck = (candidateNumber: string) => {
    if (uniqueTimerRef.current) clearTimeout(uniqueTimerRef.current);
    const trimmed = candidateNumber.trim();
    if (trimmed.length < 4) {
      setPlateError(null);
      return;
    }
    uniqueTimerRef.current = setTimeout(async () => {
      setCheckingUnique(true);
      try {
        const isUnique = await fleetApi.checkVehicleNumberUnique(
          trimmed,
          vehicleId ? Number(vehicleId) : undefined
        );
        setPlateError(isUnique ? null : "Vehicle number already exists in LODBOD registry");
      } finally {
        setCheckingUnique(false);
      }
    }, 450);
  };

  const handlePlateBuilderChange = () => {
    const vals = form.getFieldsValue([
      "plateType",
      "province",
      "registeredOffice",
      "lotNumber",
      "symbol",
      "plateDigits",
      "zonalCode",
      "state",
      "vehicleTypeInPlate",
      "embossedVAIC",
    ]);
    const built = formatPlateParts(vals.plateType || plateType, {
      province: vals.province,
      registeredOffice: vals.registeredOffice,
      lotNumber: vals.lotNumber,
      symbol: vals.symbol,
      number: vals.plateDigits,
      zonalCode: vals.zonalCode,
      state: vals.state,
      vehicleTypeInPlate: vals.vehicleTypeInPlate,
      embossedVAIC: vals.embossedVAIC,
    });
    if (built) {
      form.setFieldValue("vehicleNumber", built);
      triggerUniqueCheck(built);
    }
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      const vehicleNumber = String(values.vehicleNumber ?? "").trim();
      if (!vehicleNumber) {
        message.error("Vehicle number is required");
        setActiveTab("details");
        return;
      }

      const isUnique = await fleetApi.checkVehicleNumberUnique(
        vehicleNumber,
        vehicleId ? Number(vehicleId) : undefined
      );
      if (!isUnique) {
        setPlateError("Vehicle number already exists in LODBOD registry");
        setActiveTab("details");
        message.error("Vehicle number must be unique");
        return;
      }

      setSubmitting(true);
      const owner = owners.find((o) => o.vehicleOwnerId === values.vehicleOwnerId);
      const cat = categories.find((c) => c.vehicleCategoryId === values.vehicleCategoryId);
      const vType = vehicleTypes.find((t) => t.vehicleTypeId === values.vehicleTypeId);

      const documents = [
        ...blueBookFiles.map((f, idx) => ({
          documentId: 100 + idx,
          type: "BLUEBOOK",
          fileUrl:
            (f.response as { fileUrl?: string } | undefined)?.fileUrl ||
            "/images/vehicleImg.png",
          expiryDate: values.blueBookExpiry || null,
        })),
        ...insuranceFiles.map((f, idx) => ({
          documentId: 200 + idx,
          type: "INSURANCE",
          fileUrl:
            (f.response as { fileUrl?: string } | undefined)?.fileUrl ||
            "/images/vehicleImg.png",
          expiryDate: values.insuranceExpiry || null,
        })),
        ...routePermitFiles.map((f, idx) => ({
          documentId: 300 + idx,
          type: "ROUTE_PERMIT",
          fileUrl:
            (f.response as { fileUrl?: string } | undefined)?.fileUrl ||
            "/images/vehicleImg.png",
          expiryDate: values.routePermitExpiry || null,
        })),
        ...fitnessFiles.map((f, idx) => ({
          documentId: 400 + idx,
          type: "FITNESS",
          fileUrl:
            (f.response as { fileUrl?: string } | undefined)?.fileUrl ||
            "/images/vehicleImg.png",
          expiryDate: values.fitnessExpiry || null,
        })),
      ];

      const payload: Partial<VehicleDto> & Record<string, unknown> = {
        vehicleNumber,
        plateType: values.plateType,
        plateColor: values.plateColor,
        vehicleCategoryId: values.vehicleCategoryId,
        vehicleCategoryName: cat?.name,
        vehicleTypeId: values.vehicleTypeId,
        vehicleTypeName: vType?.name,
        capacity: Number(values.capacity ?? vType?.capacity ?? 10),
        unitName: values.unitName || vType?.unitName || "Ton",
        vehicleOwnerId: values.vehicleOwnerId ?? owners[0]?.vehicleOwnerId ?? 201,
        vehicleOwnerName: owner?.companyName || owner?.fullName || "Narayani Freight Carriers",
        isContractVehicle: Boolean(values.isContractVehicle),
        blueBookExpiry: values.blueBookExpiry || null,
        insuranceExpiry: values.insuranceExpiry || null,
        routePermitExpiry: values.routePermitExpiry || null,
        fitnessExpiry: values.fitnessExpiry || null,
        ...(documents.length > 0 ? { documents } : {}),
      };

      const res = isEdit
        ? await fleetApi.updateVehicle(vehicleId!, payload)
        : await fleetApi.createVehicle(payload);

      if (res.success) {
        message.success(
          isEdit ? "Vehicle updated successfully" : "Vehicle created successfully"
        );
        router.push("/vehicle");
      } else {
        message.error(res.error?.message || "Failed to save vehicle");
      }
    } catch {
      message.error("Please review highlighted fields across tabs");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={isEdit ? "Edit Vehicle" : "Create Vehicle"}
        subtitle="Configure vehicle registration, plate format, owner assignment, and compliance documents"
        backHref="/vehicle"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicles", href: "/vehicle" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Spin spinning={loading}><Card
        style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}
      >
        <Form form={form} layout="vertical">
          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            items={[
              {
                key: "details",
                label: "1. Vehicle Details",
                children: (
                  <div>
                    <Row gutter={16}>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="vehicleCategoryId"
                          label="Vehicle Category"
                          rules={[{ required: true, message: "Select a vehicle category" }]}
                        >
                          <Select
                            placeholder="Select category"
                            onChange={handleCategoryChange}
                            options={categories.map((c) => ({
                              label: c.name,
                              value: c.vehicleCategoryId,
                            }))}
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="vehicleTypeId"
                          label="Vehicle Type"
                          rules={[{ required: true, message: "Select a vehicle type" }]}
                        >
                          <Select
                            placeholder="Select type"
                            onChange={handleTypeChange}
                            options={filteredTypes.map((t) => ({
                              label: t.name,
                              value: t.vehicleTypeId,
                            }))}
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={8}>
                        <Form.Item name="capacity" label="Capacity">
                          <InputNumber style={{ width: "100%" }} min={0.5} step={0.5} />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={8}>
                        <Form.Item name="unitName" label="Unit">
                          <Input disabled />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={8}>
                        <Form.Item
                          name="isContractVehicle"
                          label="Contract Vehicle"
                          valuePropName="checked"
                        >
                          <Switch checkedChildren="Contract" unCheckedChildren="Regular" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="plateType"
                          label="Plate Type"
                          rules={[{ required: true, message: "Select plate type" }]}
                        >
                          <Select
                            onChange={(val: PlateType) => {
                              setPlateType(val);
                              setPlateError(null);
                            }}
                            options={[
                              { label: "Provincial", value: "PROVINCIAL" },
                              { label: "Zonal", value: "ZONAL" },
                              { label: "Embossed", value: "EMBOSSED" },
                            ]}
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item name="plateColor" label="Plate Color">
                          <Select
                            options={
                              plateColors.length > 0
                                ? plateColors.map((c) => ({ label: c.value, value: c.value }))
                                : [
                                    { label: "Black", value: "Black" },
                                    { label: "Yellow", value: "Yellow" },
                                    { label: "White", value: "White" },
                                    { label: "Red", value: "Red" },
                                    { label: "Green", value: "Green" },
                                  ]
                            }
                          />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Divider orientation="left" plain>
                      Plate Number Builder (Optional helper)
                    </Divider>

                    {plateType === "PROVINCIAL" && (
                      <Row gutter={12}>
                        <Col xs={12} md={6}>
                          <Form.Item name="province" label="Province">
                            <Select
                              allowClear
                              placeholder="Province"
                              onChange={handlePlateBuilderChange}
                              options={NEPAL_PROVINCES.map((p) => ({
                                label: p.label,
                                value: p.key,
                              }))}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={12} md={4}>
                          <Form.Item name="registeredOffice" label="Office Code">
                            <Input
                              maxLength={2}
                              placeholder="03"
                              onChange={handlePlateBuilderChange}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={8} md={4}>
                          <Form.Item name="lotNumber" label="Lot">
                            <Input
                              maxLength={3}
                              placeholder="001"
                              onChange={handlePlateBuilderChange}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={8} md={5}>
                          <Form.Item name="symbol" label="Symbol">
                            <Select
                              allowClear
                              placeholder="Kha"
                              onChange={handlePlateBuilderChange}
                              options={PLATE_SYMBOLS.map((s) => ({ label: s, value: s }))}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={8} md={5}>
                          <Form.Item name="plateDigits" label="Number">
                            <Input
                              maxLength={4}
                              placeholder="4821"
                              onChange={handlePlateBuilderChange}
                            />
                          </Form.Item>
                        </Col>
                      </Row>
                    )}

                    {plateType === "ZONAL" && (
                      <Row gutter={12}>
                        <Col xs={12} md={6}>
                          <Form.Item name="zonalCode" label="Zone">
                            <Select
                              allowClear
                              placeholder="NA"
                              onChange={handlePlateBuilderChange}
                              options={NEPAL_ZONES.map((z) => ({ label: z, value: z }))}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={12} md={6}>
                          <Form.Item name="lotNumber" label="Lot">
                            <Input
                              maxLength={3}
                              placeholder="06"
                              onChange={handlePlateBuilderChange}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={12} md={6}>
                          <Form.Item name="symbol" label="Symbol">
                            <Select
                              allowClear
                              placeholder="KHA"
                              onChange={handlePlateBuilderChange}
                              options={PLATE_SYMBOLS.map((s) => ({ label: s, value: s }))}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={12} md={6}>
                          <Form.Item name="plateDigits" label="Number">
                            <Input
                              maxLength={4}
                              placeholder="3319"
                              onChange={handlePlateBuilderChange}
                            />
                          </Form.Item>
                        </Col>
                      </Row>
                    )}

                    {plateType === "EMBOSSED" && (
                      <Row gutter={12}>
                        <Col xs={12} md={8}>
                          <Form.Item name="state" label="State">
                            <Select
                              allowClear
                              placeholder="State-3"
                              onChange={handlePlateBuilderChange}
                              options={EMBOSSED_STATES.map((s) => ({
                                label: s.label,
                                value: s.key,
                              }))}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={12} md={5}>
                          <Form.Item name="vehicleTypeInPlate" label="Lot">
                            <Input
                              maxLength={2}
                              placeholder="01"
                              onChange={handlePlateBuilderChange}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={12} md={5}>
                          <Form.Item name="embossedVAIC" label="VAIC">
                            <Input
                              maxLength={2}
                              placeholder="KA"
                              onChange={handlePlateBuilderChange}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={12} md={6}>
                          <Form.Item name="plateDigits" label="Number">
                            <Input
                              maxLength={4}
                              placeholder="7712"
                              onChange={handlePlateBuilderChange}
                            />
                          </Form.Item>
                        </Col>
                      </Row>
                    )}

                    <Form.Item
                      name="vehicleNumber"
                      label="Full Vehicle Number (Uniqueness Verified)"
                      validateStatus={plateError ? "error" : checkingUnique ? "validating" : undefined}
                      help={plateError || undefined}
                      rules={[
                        { required: true, message: "Vehicle number is required" },
                        { min: 4, message: "Vehicle number must be at least 4 characters" },
                      ]}
                    >
                      <Input
                        placeholder="e.g. Ba Pra-01-004-Kha-9104"
                        onChange={(e) => triggerUniqueCheck(e.target.value)}
                      />
                    </Form.Item>

                    <div style={{ display: "flex", justifyContent: "flex-end" }}>
                      <Button type="primary" onClick={() => setActiveTab("owner")}>
                        Next: Owner Details
                      </Button>
                    </div>
                  </div>
                ),
              },
              {
                key: "owner",
                label: "2. Owner Details",
                children: (
                  <div>
                    <Row gutter={16}>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="vehicleOwnerId"
                          label="Registered Vehicle Owner"
                          rules={[{ required: true, message: "Select a vehicle owner" }]}
                        >
                          <Select
                            showSearch
                            optionFilterProp="label"
                            placeholder="Select vehicle owner"
                            options={owners.map((o) => ({
                              label: `${o.companyName || o.fullName} (${o.contactNumber})`,
                              value: o.vehicleOwnerId,
                            }))}
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item name="paperOwnerName" label="Paper Owner Name (Optional)">
                          <Input placeholder="Legal bluebook holder name" />
                        </Form.Item>
                      </Col>
                    </Row>
                    <Space style={{ display: "flex", justifyContent: "space-between" }}>
                      <Button onClick={() => setActiveTab("details")}>Back</Button>
                      <Button type="primary" onClick={() => setActiveTab("documents")}>
                        Next: Documents & Expiry
                      </Button>
                    </Space>
                  </div>
                ),
              },
              {
                key: "documents",
                label: "3. Documents & Expiry",
                children: (
                  <div>
                    <Typography.Paragraph type="secondary">
                      Track BlueBook, Insurance, Route Permit, and Fitness expiry dates (AD or BS) and upload supporting files.
                    </Typography.Paragraph>

                    <Row gutter={[16, 16]}>
                      <Col xs={24} md={12}>
                        <Form.Item name="blueBookExpiry" label="BlueBook Expiry Date">
                          <NepaliDateInput
                            value={form.getFieldValue("blueBookExpiry")}
                            onChange={(ad) => form.setFieldValue("blueBookExpiry", ad)}
                          />
                        </Form.Item>
                        <Form.Item label="BlueBook Document">
                          <FileUploadField
                            value={blueBookFiles}
                            onChange={setBlueBookFiles}
                            uploadEndpoint="/api/bff/proxy/vehicle/upload"
                            label="Upload BlueBook"
                          />
                        </Form.Item>
                      </Col>

                      <Col xs={24} md={12}>
                        <Form.Item name="insuranceExpiry" label="Insurance Expiry Date">
                          <NepaliDateInput
                            value={form.getFieldValue("insuranceExpiry")}
                            onChange={(ad) => form.setFieldValue("insuranceExpiry", ad)}
                          />
                        </Form.Item>
                        <Form.Item label="Insurance Policy Document">
                          <FileUploadField
                            value={insuranceFiles}
                            onChange={setInsuranceFiles}
                            uploadEndpoint="/api/bff/proxy/vehicle/upload"
                            label="Upload Insurance"
                          />
                        </Form.Item>
                      </Col>

                      <Col xs={24} md={12}>
                        <Form.Item name="routePermitExpiry" label="Route Permit Expiry Date">
                          <NepaliDateInput
                            value={form.getFieldValue("routePermitExpiry")}
                            onChange={(ad) => form.setFieldValue("routePermitExpiry", ad)}
                          />
                        </Form.Item>
                        <Form.Item label="Route Permit Document">
                          <FileUploadField
                            value={routePermitFiles}
                            onChange={setRoutePermitFiles}
                            uploadEndpoint="/api/bff/proxy/vehicle/upload"
                            label="Upload Route Permit"
                          />
                        </Form.Item>
                      </Col>

                      <Col xs={24} md={12}>
                        <Form.Item name="fitnessExpiry" label="Fitness / CheckPass Expiry Date">
                          <NepaliDateInput
                            value={form.getFieldValue("fitnessExpiry")}
                            onChange={(ad) => form.setFieldValue("fitnessExpiry", ad)}
                          />
                        </Form.Item>
                        <Form.Item label="Fitness / CheckPass Document">
                          <FileUploadField
                            value={fitnessFiles}
                            onChange={setFitnessFiles}
                            uploadEndpoint="/api/bff/proxy/vehicle/upload"
                            label="Upload Fitness Certificate"
                          />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Divider />
                    <Space style={{ display: "flex", justifyContent: "space-between" }}>
                      <Button onClick={() => setActiveTab("owner")}>Back</Button>
                      <Space>
                        <Button onClick={() => router.push("/vehicle")}>Cancel</Button>
                        <Button
                          type="primary"
                          loading={submitting}
                          onClick={() => void handleSubmit()}
                        >
                          {isEdit ? "Update Vehicle" : "Submit Vehicle"}
                        </Button>
                      </Space>
                    </Space>
                  </div>
                ),
              },
            ]}
          />
        </Form>
      </Card></Spin>
    </div>
  );
}

export default VehicleFormView;
