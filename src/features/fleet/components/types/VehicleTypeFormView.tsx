"use client";

import React, { useEffect, useMemo, useState } from "react";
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
  Typography,
} from "antd";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { VehicleCategory } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import PageHeader from "@/features/shared/components/PageHeader";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { fleetApi } from "../../api/fleetApi";
import { normalizeVehicleCategory, normalizeVehicleType } from "../../api/fleetNormalizers";
import AccessRestrictedCard from "../AccessRestrictedCard";

interface RawUnit {
  unitId?: number;
  id?: number;
  unitName?: string;
  name?: string;
  symbol?: string;
  unitType?: string;
}

export function VehicleTypeFormView({ typeId }: { typeId?: string }) {
  const router = useRouter();
  const [form] = Form.useForm();
  const isEdit = Boolean(typeId);
  const userProfile = useAppStore((s) => s.userProfile);
  const canAccess = hasPermission(
    userProfile,
    isEdit ? "vehicle_type:update" : "vehicle_type:create"
  );
  const [loading, setLoading] = useState(canAccess);
  const [submitting, setSubmitting] = useState(false);
  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [units, setUnits] = useState<RawUnit[]>([]);

  useEffect(() => {
    if (!canAccess) return;
    let active = true;
    const load = async () => {
      try {
        const [catRes, unitRes, typeRes] = await Promise.all([
          fleetApi.listVehicleCategories({ page: 1, limit: 100 }),
          fleetApi.getReference<RawUnit[]>("units"),
          typeId ? fleetApi.getVehicleType(typeId) : Promise.resolve(null),
        ]);
        if (!active) return;

        if (catRes.success && catRes.data) {
          setCategories(
            unwrapList<unknown>(catRes.data, ["items", "vehicleCategories", "categories", "data"]).map(
              normalizeVehicleCategory
            )
          );
        }

        let unitItems = unwrapList<RawUnit>(unitRes.data, ["items", "units", "data"]);
        if (unitItems.length === 0) {
          const directUnitRes = await fleetApi.listUnits();
          if (directUnitRes.success && directUnitRes.data) {
            unitItems = unwrapList<RawUnit>(directUnitRes.data, ["items", "units", "data"]);
          }
        }
        setUnits(unitItems);

        if (typeRes && typeRes.success && typeRes.data) {
          const t = normalizeVehicleType(typeRes.data);
          form.setFieldsValue({
            vehicleCategoryId: t.vehicleCategoryId,
            typeName: t.name,
            tiresNumber: t.tireCount ?? t.axleCount,
            vehicleCapacityValue: t.capacity,
            vehicleCapacityUnit: t.unitId ?? t.unitName ?? "Ton",
            length: t.lengthFt,
            breadth: t.widthFt,
            height: t.heightFt,
            dimensionUnit: t.dimensionUnitId ?? t.dimensionUnitName ?? "ft",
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
  }, [canAccess, typeId, form]);

  const weightUnits = useMemo(() => {
    const filtered = units.filter(
      (u) => !u.unitType || u.unitType.toLowerCase() === "weight"
    );
    return filtered.length > 0 ? filtered : units;
  }, [units]);

  const dimensionUnits = useMemo(() => {
    const filtered = units.filter(
      (u) => !u.unitType || u.unitType.toLowerCase() === "dimension"
    );
    return filtered.length > 0 ? filtered : units;
  }, [units]);

  if (!canAccess) {
    return (
      <AccessRestrictedCard
        subtitle={`You do not have permission to ${isEdit ? "edit" : "create"} vehicle types.`}
      />
    );
  }

  const handleFinish = async (values: Record<string, unknown>) => {
    setSubmitting(true);
    try {
      const cat = categories.find(
        (c) => c.vehicleCategoryId === Number(values.vehicleCategoryId)
      );
      const capUnitObj = units.find(
        (u) =>
          (u.unitId ?? u.id) === values.vehicleCapacityUnit ||
          (u.unitName ?? u.name) === values.vehicleCapacityUnit
      );
      const dimUnitObj = units.find(
        (u) =>
          (u.unitId ?? u.id) === values.dimensionUnit ||
          (u.unitName ?? u.name) === values.dimensionUnit
      );

      const payload = {
        vehicleCategory: Number(values.vehicleCategoryId),
        vehicleCategoryId: Number(values.vehicleCategoryId),
        categoryName: cat?.name,
        typeName: String(values.typeName ?? ""),
        name: String(values.typeName ?? ""),
        tiresNumber: Number(values.tiresNumber ?? 6),
        axleCount: Number(values.tiresNumber ?? 6),
        vehicleCapacityValue: Number(values.vehicleCapacityValue ?? 10),
        capacity: Number(values.vehicleCapacityValue ?? 10),
        vehicleCapacityUnit: capUnitObj?.unitId ?? capUnitObj?.id ?? values.vehicleCapacityUnit,
        unitId: capUnitObj?.unitId ?? capUnitObj?.id,
        unitName:
          capUnitObj?.unitName ??
          capUnitObj?.name ??
          (typeof values.vehicleCapacityUnit === "string" ? values.vehicleCapacityUnit : "Ton"),
        length: Number(values.length ?? 1),
        breadth: Number(values.breadth ?? 1),
        height: Number(values.height ?? 1),
        lengthFt: Number(values.length ?? 1),
        widthFt: Number(values.breadth ?? 1),
        heightFt: Number(values.height ?? 1),
        dimensionUnit: dimUnitObj?.unitId ?? dimUnitObj?.id ?? values.dimensionUnit,
        dimensionUnitName:
          dimUnitObj?.unitName ??
          dimUnitObj?.name ??
          (typeof values.dimensionUnit === "string" ? values.dimensionUnit : "ft"),
      };

      const res = isEdit
        ? await fleetApi.updateVehicleType(typeId!, payload)
        : await fleetApi.createVehicleType(payload);
      if (res.success) {
        message.success(
          isEdit ? "Vehicle Type edit success" : "Vehicle Type Created Successfully"
        );
        router.push("/vehicle-type");
      } else {
        message.error(res.error?.message || "Failed to save vehicle type");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={isEdit ? "Edit Vehicle Type" : "Vehicles Type"}
        subtitle="Track, manage and create vehicle type."
        backHref="/vehicle-type"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicle Type", href: "/vehicle-type" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Spin spinning={loading}>
        <Card
          title="Vehicle Type Details"
          style={{ maxWidth: 780, borderRadius: 12, borderColor: color.BORDER_GREY }}
        >
          <Form form={form} layout="vertical" onFinish={(vals) => void handleFinish(vals)}>
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="vehicleCategoryId"
                  label="Vehicle Category"
                  rules={[{ required: true, message: "Please input your vehicle category !" }]}
                >
                  <Select
                    showSearch
                    optionFilterProp="label"
                    placeholder="Select category"
                    options={categories.map((c) => ({
                      label: c.name,
                      value: c.vehicleCategoryId,
                    }))}
                  />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="typeName"
                  label="Type Name"
                  rules={[{ required: true, message: "Please input your Type Name!" }]}
                >
                  <Input placeholder="e.g. 10-Wheeler Open Truck (18 Ton)" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="tiresNumber"
                  label="No. of Tires"
                  rules={[{ required: true, message: "Please input your no. of tyres !" }]}
                >
                  <InputNumber style={{ width: "100%" }} min={2} max={24} />
                </Form.Item>
              </Col>

              <Col xs={24} md={12}>
                <Form.Item
                  name="vehicleCapacityValue"
                  label="Vehicle Capacity"
                  rules={[{ required: true, message: "Please fill vehicle capacity!" }]}
                >
                  <InputNumber style={{ width: "100%" }} min={0.5} step={0.5} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="vehicleCapacityUnit"
                  label="Unit"
                  rules={[{ required: true, message: "Please fill unit!" }]}
                >
                  <Select
                    placeholder="Select unit"
                    options={
                      weightUnits.length > 0
                        ? weightUnits.map((u) => ({
                            label: u.unitName || u.name || u.symbol || "Ton",
                            value: u.unitId ?? u.id ?? u.unitName ?? u.name ?? "Ton",
                          }))
                        : [
                            { label: "Ton", value: "Ton" },
                            { label: "Kg", value: "Kg" },
                          ]
                    }
                  />
                </Form.Item>
              </Col>
            </Row>

            <Divider orientation="left" plain>
              <Typography.Text strong>Dimensions</Typography.Text>
            </Divider>

            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="length"
                  label="Length"
                  rules={[{ required: true, message: "Please input the length!" }]}
                >
                  <InputNumber style={{ width: "100%" }} min={1} step={0.5} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="breadth"
                  label="Breadth"
                  rules={[{ required: true, message: "Please input the breadth!" }]}
                >
                  <InputNumber style={{ width: "100%" }} min={1} step={0.5} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="height"
                  label="Height"
                  rules={[{ required: true, message: "Please input the height!" }]}
                >
                  <InputNumber style={{ width: "100%" }} min={1} step={0.5} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="dimensionUnit"
                  label="Unit"
                  rules={[{ required: true, message: "Please fill unit!" }]}
                >
                  <Select
                    placeholder="Select unit"
                    options={
                      dimensionUnits.length > 0
                        ? dimensionUnits.map((u) => ({
                            label: u.unitName || u.name || u.symbol || "ft",
                            value: u.unitId ?? u.id ?? u.unitName ?? u.name ?? "ft",
                          }))
                        : [
                            { label: "Feet (ft)", value: "ft" },
                            { label: "Meter (m)", value: "m" },
                          ]
                    }
                  />
                </Form.Item>
              </Col>
            </Row>

            <Space style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
              <Button onClick={() => router.push("/vehicle-type")}>Cancel</Button>
              <Button type="primary" htmlType="submit" loading={submitting}>
                {isEdit ? "Update" : "Submit"}
              </Button>
            </Space>
          </Form>
        </Card>
      </Spin>
    </div>
  );
}

export default VehicleTypeFormView;
