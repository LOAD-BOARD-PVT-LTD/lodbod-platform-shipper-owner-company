"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Col, Form, Input, Row, Select, Space, Spin, Switch } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission, isShipper, isStaff } from "@/core/auth/rbac";
import type { UserEntity } from "@/core/contracts/auth";
import type { RoleDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { unwrapList } from "./utils";
import { appMessage as message } from "@/core/theme/feedback";

export function UserFormView({ userId }: { userId?: string }) {
  const router = useRouter();
  const isEdit = Boolean(userId);
  const userProfile = useAppStore((s) => s.userProfile);
  const staffMode = isShipper(userProfile) || isStaff(userProfile);
  const canAccess = hasPermission(userProfile, isEdit ? "user:update" : "user:create");

  const [form] = Form.useForm();
  const [roles, setRoles] = useState<RoleDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!canAccess) return;
    let active = true;
    const loadInitial = async () => {
      try {
        const [rolesRes, userRes] = await Promise.all([
          bffProxy<RoleDto[]>("roles", { query: { page: 1, limit: 50 } }),
          isEdit ? bffProxy<UserEntity>(`users/${userId}`) : Promise.resolve(null),
        ]);
        if (!active) return;
        if (rolesRes.success && rolesRes.data) {
          setRoles(unwrapList<RoleDto>(rolesRes.data, ["roles"]));
        }
        if (userRes?.success && userRes.data) {
          const u = userRes.data;
          form.setFieldsValue({
            firstName: u.firstName,
            middleName: u.middleName ?? "",
            lastName: u.lastName,
            email: u.email,
            contactNumber: u.contactNumber,
            address: u.address ?? "",
            roleId: u.roles?.[0]?.roleId,
            designation: u.staff?.designation ?? "",
            shipperTripAccess: u.staff?.shipperTripAccess ?? false,
            isApproved: u.isApproved ?? true,
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadInitial();
    return () => {
      active = false;
    };
  }, [canAccess, isEdit, userId, form]);

  const handleSubmit = async (values: Record<string, unknown>) => {
    setSubmitting(true);
    try {
      const res = await bffProxy(isEdit ? `users/${userId}` : "users", {
        method: isEdit ? "PUT" : "POST",
        body: values,
      });
      if (res.success) {
        message.success(
          isEdit ? "User updated successfully." : "User created successfully."
        );
        router.push("/users");
      } else {
        message.error(res.error?.message ?? "Unable to save user.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!canAccess) {
    return (
      <AccessRestrictedCard
        subtitle={`You do not have permission (${isEdit ? "user:update" : "user:create"}) to ${
          isEdit ? "edit" : "create"
        } users.`}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={isEdit ? `Edit ${staffMode ? "Staff" : "User"}` : `Create ${staffMode ? "Staff" : "User"}`}
        subtitle="Enter personal details, contact credentials, and assigned role"
        showBack
        backHref="/users"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: staffMode ? "Staff" : "Users", href: "/users" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Spin spinning={loading}><Card style={{ maxWidth: 860, borderRadius: 10 }}>
        <Form
          form={form}
          layout="vertical"
          onFinish={(vals) => void handleSubmit(vals)}
          initialValues={{ isApproved: true, shipperTripAccess: true }}
        >
          <Row gutter={16}>
            <Col xs={24} md={8}>
              <Form.Item
                name="firstName"
                label="First Name"
                rules={[{ required: true, message: "First name is required" }]}
              >
                <Input placeholder="Enter first name" />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="middleName" label="Middle Name">
                <Input placeholder="Optional middle name" />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item
                name="lastName"
                label="Last Name"
                rules={[{ required: true, message: "Last name is required" }]}
              >
                <Input placeholder="Enter last name" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="email"
                label="Email Address"
                rules={[
                  { required: true, message: "Email is required" },
                  { type: "email", message: "Enter a valid email address" },
                ]}
              >
                <Input placeholder="user@lodbod.com" />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="contactNumber"
                label="Contact Number"
                rules={[
                  { required: true, message: "Contact number is required" },
                  { pattern: /^[0-9]{10}$/, message: "Enter a 10-digit Nepal mobile number" },
                ]}
              >
                <Input placeholder="98XXXXXXXX" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="roleId"
                label="Assigned Role"
                rules={[{ required: true, message: "Please select a role" }]}
              >
                <Select
                  placeholder="Select role"
                  options={roles.map((r) => ({
                    label: `${r.roleName} (${r.roleCode})`,
                    value: r.roleId,
                  }))}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="address" label="Address">
                <Input placeholder="Street / City / District" />
              </Form.Item>
            </Col>
          </Row>

          {staffMode && (
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item name="designation" label="Staff Designation">
                  <Input placeholder="e.g. Dispatch Officer" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="shipperTripAccess"
                  label="Live Trip Tracking Access"
                  valuePropName="checked"
                >
                  <Switch checkedChildren="Enabled" unCheckedChildren="Disabled" />
                </Form.Item>
              </Col>
            </Row>
          )}

          <Form.Item name="isApproved" label="Account Active & Approved" valuePropName="checked">
            <Switch checkedChildren="Approved" unCheckedChildren="Pending" />
          </Form.Item>

          <Space>
            <Button onClick={() => router.push("/users")}>Cancel</Button>
            <Button type="primary" htmlType="submit" loading={submitting}>
              {isEdit ? "Update User" : "Create User"}
            </Button>
          </Space>
        </Form>
      </Card></Spin>
    </div>
  );
}

export default UserFormView;
