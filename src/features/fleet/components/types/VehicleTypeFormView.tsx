"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Col, Form, Input, InputNumber, Row, Select, Space, Spin } from "antd";
import { useRouter } from "next/navigation";
import type { UnitOption, VehicleCategory } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import PageHeader from "@/features/shared/components/PageHeader";
import { unwrapList } from "@/features/users-roles/utils";
import { fleetApi } from "../../api/fleetApi";
import { normalizeVehicleCategory, normalizeVehicleType } from "../../api/fleetNormalizers";
import { appMessage as message } from "@/core/theme/feedback";

export function VehicleTypeFormView({ typeId }: { typeId?: string }) {
  const router = useRouter();
  const [form] = Form.useForm();
  const isEdit = Boolean(typeId);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [units, setUnits] = useState<UnitOption[]>([]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [catRes, unitRes, typeRes] = await Promise.all([
          fleetApi.listVehicleCategories({ page: 1, limit: 100 }),
          fleetApi.listUnits(),
          typeId ? fleetApi.getVehicleType(typeId) : Promise.resolve(null),
        ]);
        if (!active) return;
        if (catRes.success && catRes.data) {
          setCategories(
            unwrapList<unknown>(catRes.data, ["items", "categories", "data"]).map(
              normalizeVehicleCategory
            )
          );
        }
        if (unitRes.success && unitRes.data) {
          setUnits(unwrapList<UnitOption>(unitRes.data, ["items", "units", "data"]));
        }

        if (typeRes && typeRes.success && typeRes.data) {
          form.setFieldsValue(normalizeVehicleType(typeRes.data));
        } else {
          form.setFieldsValue({ status: "ACTIVE", unitName: "Ton" });
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [typeId, form]);

  const handleFinish = async (values: Record<string, unknown>) => {
    setSubmitting(true);
    try {
      const cat = categories.find((c) => c.vehicleCategoryId === values.vehicleCategoryId);
      const unit = units.find((u) => u.unitId === values.unitId);
      const payload = {
        ...values,
        categoryName: cat?.name,
        unitName: unit?.name || (values.unitName as string) || "Ton",
      };
      const res = isEdit
        ? await fleetApi.updateVehicleType(typeId!, payload)
        : await fleetApi.createVehicleType(payload);
      if (res.success) {
        message.success(isEdit ? "Vehicle type updated" : "Vehicle type created");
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
        title={isEdit ? "Edit Vehicle Type" : "Create Vehicle Type"}
        subtitle="Specify category, capacity, axle count, and dimensions"
        backHref="/vehicle-type"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicle Types", href: "/vehicle-type" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Spin spinning={loading}><Card
        style={{ maxWidth: 760, borderRadius: 10, borderColor: color.BORDER_GREY }}
      >
        <Form form={form} layout="vertical" onFinish={(vals) => void handleFinish(vals)}>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="vehicleCategoryId"
                label="Vehicle Category"
                rules={[{ required: true, message: "Select a category" }]}
              >
                <Select
                  placeholder="Select category"
                  options={categories.map((c) => ({
                    label: c.name,
                    value: c.vehicleCategoryId,
                  }))}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="name"
                label="Type Name"
                rules={[{ required: true, message: "Type name is required" }]}
              >
                <Input placeholder="e.g. 10-Wheeler Open Truck (18 Ton)" />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item
                name="capacity"
                label="Capacity"
                rules={[{ required: true, message: "Enter payload capacity" }]}
              >
                <InputNumber style={{ width: "100%" }} min={0.5} step={0.5} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="unitId" label="Weight Unit">
                <Select
                  placeholder="Select unit"
                  options={units.map((u) => ({
                    label: `${u.name} (${u.symbol})`,
                    value: u.unitId,
                  }))}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="axleCount" label="Number of Axles">
                <InputNumber style={{ width: "100%" }} min={2} max={10} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="lengthFt" label="Length (ft)">
                <InputNumber style={{ width: "100%" }} min={1} step={0.5} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="widthFt" label="Width (ft)">
                <InputNumber style={{ width: "100%" }} min={1} step={0.5} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="heightFt" label="Height (ft)">
                <InputNumber style={{ width: "100%" }} min={1} step={0.5} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="status" label="Status">
                <Select
                  options={[
                    { label: "Active", value: "ACTIVE" },
                    { label: "Inactive", value: "INACTIVE" },
                  ]}
                />
              </Form.Item>
            </Col>
          </Row>

          <Space style={{ display: "flex", justifyContent: "flex-end" }}>
            <Button onClick={() => router.push("/vehicle-type")}>Cancel</Button>
            <Button type="primary" htmlType="submit" loading={submitting}>
              {isEdit ? "Update Type" : "Create Type"}
            </Button>
          </Space>
        </Form>
      </Card></Spin>
    </div>
  );
}

export default VehicleTypeFormView;
