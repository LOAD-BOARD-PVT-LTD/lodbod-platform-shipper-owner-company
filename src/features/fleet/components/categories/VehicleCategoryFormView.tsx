"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Form, Input, Space, Spin } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import PageHeader from "@/features/shared/components/PageHeader";
import { fleetApi } from "../../api/fleetApi";
import { normalizeVehicleCategory } from "../../api/fleetNormalizers";
import AccessRestrictedCard from "../AccessRestrictedCard";

export function VehicleCategoryFormView({ categoryId }: { categoryId?: string }) {
  const router = useRouter();
  const [form] = Form.useForm();
  const isEdit = Boolean(categoryId);
  const userProfile = useAppStore((s) => s.userProfile);
  const canAccess = hasPermission(
    userProfile,
    isEdit ? "vehicle_category:update" : "vehicle_category:create"
  );
  const [loading, setLoading] = useState(isEdit && canAccess);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!canAccess || !categoryId) return;
    let active = true;
    const load = async () => {
      try {
        const res = await fleetApi.getVehicleCategory(categoryId);
        if (active && res.success && res.data) {
          const cat = normalizeVehicleCategory(res.data);
          form.setFieldsValue({
            categoryName: cat.name,
            description: cat.description,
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
  }, [canAccess, categoryId, form]);

  if (!canAccess) {
    return (
      <AccessRestrictedCard
        subtitle={`You do not have permission to ${isEdit ? "edit" : "create"} vehicle categories.`}
      />
    );
  }

  const handleFinish = async (values: {
    categoryName: string;
    description?: string;
  }) => {
    setSubmitting(true);
    try {
      const payload = isEdit
        ? {
            name: values.categoryName,
            categoryName: values.categoryName,
            description: values.description ?? "",
          }
        : {
            name: values.categoryName,
            categoryName: values.categoryName,
            description: values.description ?? "",
          };
      const res = isEdit
        ? await fleetApi.updateVehicleCategory(categoryId!, payload)
        : await fleetApi.createVehicleCategory(payload);
      if (res.success) {
        message.success(
          isEdit ? "Vehicle Category edit success" : "Vehicle Category Created Successfully"
        );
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
        title={isEdit ? "Edit Vehicle Category" : "Create New Vehicle Category"}
        subtitle="Track, manage and create vehicle category."
        backHref="/vehicle-category"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicle Category", href: "/vehicle-category" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Spin spinning={loading}>
        <Card
          title="Vehicle Category Details"
          style={{ maxWidth: 680, borderRadius: 12, borderColor: color.BORDER_GREY }}
        >
          <Form
            form={form}
            layout="vertical"
            onFinish={(vals) => void handleFinish(vals)}
          >
            <Form.Item
              name="categoryName"
              label="Category Name"
              rules={[{ required: true, message: "Please input your category name!" }]}
            >
              <Input disabled={isEdit} placeholder="e.g. Heavy Commercial Truck" />
            </Form.Item>

            <Form.Item name="description" label="Description">
              <Input.TextArea rows={4} placeholder="Describe cargo types and axle classes..." />
            </Form.Item>

            <Space style={{ display: "flex", justifyContent: "flex-end" }}>
              <Button onClick={() => router.push("/vehicle-category")}>Cancel</Button>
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

export default VehicleCategoryFormView;
