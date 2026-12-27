"use client";

import React, { useState } from "react";
import { Button, Card, Form, Input, Select, Space } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission, isShipper, isStaff } from "@/core/auth/rbac";
import type { RoleDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { appMessage as message } from "@/core/theme/feedback";

export function RoleCreateView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canCreate = hasPermission(userProfile, "role:create");
  const staffOrShipper = isShipper(userProfile) || isStaff(userProfile);
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  if (!canCreate) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission (role:create) to create roles." />
    );
  }

  const handleSubmit = async (values: {
    roleName: string;
    roleCode?: string;
    description?: string;
    scope?: string;
  }) => {
    setSubmitting(true);
    try {
      const prefix = values.scope === "STAFF" || staffOrShipper ? "STAFF_" : "CUSTOM_";
      const generatedCode =
        values.roleCode?.trim().toUpperCase().replace(/\s+/g, "_") ||
        `${prefix}${values.roleName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;

      const res = await bffProxy<RoleDto>("roles", {
        method: "POST",
        body: {
          roleName: values.roleName.trim(),
          roleCode: generatedCode,
          description: values.description ?? "",
          permissions: ["profile:update"],
        },
      });
      if (res.success && res.data) {
        message.success("Role created! Configure its permission matrix now.");
        router.push(`/roles/permissions/${res.data.roleId}`);
      } else {
        message.error(res.error?.message ?? "Failed to create role.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Create New Role"
        subtitle="Define a custom role name and scope, then assign granular permissions"
        showBack
        backHref="/roles"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Roles", href: "/roles" },
          { title: "Create" },
        ]}
      />

      <Card style={{ maxWidth: 680, borderRadius: 10 }}>
        <Form
          form={form}
          layout="vertical"
          onFinish={(v) => void handleSubmit(v)}
          initialValues={{ scope: staffOrShipper ? "STAFF" : "PLATFORM" }}
        >
          <Form.Item
            name="roleName"
            label="Role Name"
            rules={[{ required: true, message: "Please enter a role name" }]}
          >
            <Input placeholder="e.g. Fleet Compliance Reviewer" />
          </Form.Item>

          <Form.Item
            name="roleCode"
            label="Role Code (Optional)"
            tooltip="Auto-generated uppercase code if left blank"
          >
            <Input placeholder="e.g. CUSTOM_COMPLIANCE_REVIEWER" />
          </Form.Item>

          {!staffOrShipper && (
            <Form.Item name="scope" label="Role Scope">
              <Select
                options={[
                  { label: "Platform Role", value: "PLATFORM" },
                  { label: "Shipper Staff Role", value: "STAFF" },
                ]}
              />
            </Form.Item>
          )}

          <Form.Item name="description" label="Description">
            <Input.TextArea rows={3} placeholder="Describe the responsibilities of this role..." />
          </Form.Item>

          <Space>
            <Button onClick={() => router.push("/roles")}>Cancel</Button>
            <Button type="primary" htmlType="submit" loading={submitting}>
              Create &amp; Assign Permissions
            </Button>
          </Space>
        </Form>
      </Card>
    </div>
  );
}

export default RoleCreateView;
