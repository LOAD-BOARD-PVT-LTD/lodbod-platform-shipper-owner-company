"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Form, Input, Select, Space, Spin } from "antd";
import { useRouter } from "next/navigation";
import { color } from "@/core/theme/tokens";
import PageHeader from "@/features/shared/components/PageHeader";
import { fleetApi } from "../../api/fleetApi";
import { appMessage as message } from "@/core/theme/feedback";

export function VehicleCategoryFormView({ categoryId }: { categoryId?: string }) {
  const router = useRouter();
  const [form] = Form.useForm();
  const isEdit = Boolean(categoryId);
  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!categoryId) return;
    let active = true;
    const load = async () => {
      try {
        const res = await fleetApi.getVehicleCategory(categoryId);
        if (active && res.success && res.data) {
          form.setFieldsValue({
            name: res.data.name,
            description: res.data.description,
            status: res.data.status || "ACTIVE",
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
  }, [categoryId, form]);

  const handleFinish = async (values: {
    name: string;
    description?: string;
    status: "ACTIVE" | "INACTIVE";
  }) => {
    setSubmitting(true);
    try {
      const res = isEdit
        ? await fleetApi.updateVehicleCategory(categoryId!, values)
        : await fleetApi.createVehicleCategory(values);
      if (res.success) {
        message.success(isEdit ? "Vehicle category updated" : "Vehicle category created");
        router.push("/vehicle-category");
      } else {
        message.error(res.error?.message || "Failed to save vehicle category");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={isEdit ? "Edit Vehicle Category" : "Create Vehicle Category"}
        subtitle="Define vehicle category classification and description"
        backHref="/vehicle-category"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicle Categories", href: "/vehicle-category" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Spin spinning={loading}><Card
        style={{ maxWidth: 680, borderRadius: 10, borderColor: color.BORDER_GREY }}
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ status: "ACTIVE" }}
          onFinish={(vals) => void handleFinish(vals)}
        >
          <Form.Item
            name="name"
            label="Category Name"
            rules={[{ required: true, message: "Category name is required" }]}
          >
            <Input placeholder="e.g. Heavy Commercial Truck" />
          </Form.Item>

          <Form.Item name="description" label="Description">
            <Input.TextArea rows={4} placeholder="Describe cargo types and axle classes..." />
          </Form.Item>

          <Form.Item name="status" label="Status">
            <Select
              options={[
                { label: "Active", value: "ACTIVE" },
                { label: "Inactive", value: "INACTIVE" },
              ]}
            />
          </Form.Item>

          <Space style={{ display: "flex", justifyContent: "flex-end" }}>
            <Button onClick={() => router.push("/vehicle-category")}>Cancel</Button>
            <Button type="primary" htmlType="submit" loading={submitting}>
              {isEdit ? "Update Category" : "Create Category"}
            </Button>
          </Space>
        </Form>
      </Card></Spin>
    </div>
  );
}

export default VehicleCategoryFormView;
