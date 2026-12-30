"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Col, Form, Input, Row, Select, Space, Spin } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission, isShipper, isStaff } from "@/core/auth/rbac";
import type { RoleDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { normalizePlatformUser } from "./normalizers";
import { formatUserSaveError, isUniqueCheckDuplicate } from "./userValidationHelpers";
import { unwrapList } from "./utils";

export function UserFormView({ userId }: { userId?: string }) {
  const router = useRouter();
  const isEdit = Boolean(userId);
  const userProfile = useAppStore((s) => s.userProfile);
  const staffMode = isShipper(userProfile) || isStaff(userProfile);
  const canAccess = hasPermission(userProfile, isEdit ? "user:update" : "user:create");

  const [form] = Form.useForm();
  const [roles, setRoles] = useState<RoleDto[]>([]);
  const [loading, setLoading] = useState(canAccess);
  const [submitting, setSubmitting] = useState(false);
  const [initialEmail, setInitialEmail] = useState<string>("");
  const [initialContact, setInitialContact] = useState<string>("");

  useEffect(() => {
    if (!canAccess) return;
    let active = true;
    const loadInitial = async () => {
      try {
        const [rolesRes, userRes] = await Promise.all([
          bffProxy<unknown>("roles/created", { query: { page: 1, limit: 100 } }),
          isEdit ? bffProxy<unknown>(`users/platform-admin/${userId}`) : Promise.resolve(null),
        ]);
        if (!active) return;

        if (rolesRes.success && rolesRes.data) {
          const list = unwrapList<RoleDto>(rolesRes.data, ["roles", "data", "items"]);
          setRoles(list);
        }

        let rawUser: unknown = userRes?.success && userRes.data ? userRes.data : null;
        if (isEdit && !rawUser) {
          const fallbackRes = await bffProxy<unknown>(`users/get-user/${userId}`);
          if (active && fallbackRes.success && fallbackRes.data) {
            rawUser = fallbackRes.data;
          }
        }
        if (isEdit && !rawUser) {
          const listRes = await bffProxy<unknown>("users/new-user", {
            query: { page: 1, limit: 100 },
          });
          if (active && listRes.success && listRes.data) {
            const all = unwrapList<unknown>(listRes.data, ["users", "data", "items"]).map(
              normalizePlatformUser
            );
            rawUser = all.find((u) => String(u.userId) === String(userId)) ?? null;
          }
        }

        if (rawUser) {
          const u = normalizePlatformUser(rawUser);
          setInitialEmail(u.email ?? "");
          setInitialContact(u.contactNumber ?? "");
          form.setFieldsValue({
            firstName: u.firstName,
            middleName: u.middleName ?? "",
            lastName: u.lastName,
            email: u.email,
            contactNumber: u.contactNumber,
            roleId: (u.roles ?? []).map((r) => r.roleId),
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

  const checkUniqueEmail = async (email: string): Promise<boolean> => {
    const val = email.trim();
    if (!val || (isEdit && val === initialEmail)) return true;
    const res = await bffProxy<unknown>("users/unique-email", {
      method: "PUT",
      body: { email: val },
    });
    const check = isUniqueCheckDuplicate(res, "This email address is already registered.");
    if (check.duplicate) {
      form.setFields([{ name: "email", errors: [check.message!] }]);
      return false;
    }
    form.setFields([{ name: "email", errors: [] }]);
    return true;
  };

  const checkUniqueContact = async (contactNumber: string): Promise<boolean> => {
    const val = contactNumber.trim();
    if (!val || !/^[0-9]{10}$/.test(val) || (isEdit && val === initialContact)) return true;
    const res = await bffProxy<unknown>("users/unique-contact-number", {
      method: "PUT",
      body: { contactNumber: val },
    });
    const check = isUniqueCheckDuplicate(
      res,
      "This contact number is already registered to an active account."
    );
    if (check.duplicate) {
      form.setFields([{ name: "contactNumber", errors: [check.message!] }]);
      return false;
    }
    form.setFields([{ name: "contactNumber", errors: [] }]);
    return true;
  };

  const handleSubmit = async (values: {
    firstName: string;
    middleName?: string;
    lastName: string;
    email: string;
    contactNumber: string;
    roleId: number[];
  }) => {
    setSubmitting(true);
    try {
      if (!isEdit) {
        const [contactOk, emailOk] = await Promise.all([
          checkUniqueContact(values.contactNumber),
          checkUniqueEmail(values.email),
        ]);
        if (!contactOk || !emailOk) {
          message.error(
            !contactOk
              ? "This contact number is already registered to an active account."
              : "This email address is already registered to an active account."
          );
          return;
        }
      }
      const payload = {
        firstName: values.firstName.trim(),
        middleName: values.middleName?.trim() || "",
        lastName: values.lastName.trim(),
        email: values.email.trim(),
        contactNumber: values.contactNumber.trim(),
        roleId: Array.isArray(values.roleId) ? values.roleId : [values.roleId],
      };

      const res = isEdit
        ? await bffProxy(`users/new-user/${userId}`, {
            method: "PUT",
            body: payload,
          })
        : await bffProxy("users/new-user", {
            method: "POST",
            body: payload,
          });

      if (res.success) {
        message.success(
          isEdit ? "Users edited successfully." : "User created successfully."
        );
        router.push("/users");
      } else {
        const formatted = formatUserSaveError(res.error?.message, "Unable to save user.");
        if (formatted.field) {
          form.setFields([{ name: formatted.field, errors: [formatted.message] }]);
        }
        message.error(formatted.message);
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
        title={
          isEdit
            ? staffMode
              ? "Edit Staff"
              : "Edit User"
            : staffMode
            ? "Create Staff"
            : "Create Platform Admin"
        }
        subtitle={`Track, manage and ${isEdit ? "edit" : "create"} ${
          staffMode ? "staff" : "users"
        }.`}
        showBack
        backHref="/users"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: staffMode ? "Staff" : "Users", href: "/users" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Spin spinning={loading}>
        <Card style={{ maxWidth: 820, borderRadius: 12 }}>
          <Form
            form={form}
            layout="vertical"
            onFinish={(vals) => void handleSubmit(vals)}
            initialValues={{ middleName: "" }}
          >
            <Row gutter={16}>
              <Col xs={24} md={8}>
                <Form.Item
                  name="firstName"
                  label="First Name"
                  rules={[{ required: true, message: "Please input your first name!" }]}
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
                  rules={[{ required: true, message: "Please input your last name!" }]}
                >
                  <Input placeholder="Enter last name" />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="email"
                  label="Email"
                  rules={[
                    { required: true, message: "Please input your Email!" },
                    { type: "email", message: "Please enter a valid email address" },
                  ]}
                >
                  <Input
                    placeholder="user@lodbod.com"
                    onBlur={(e) => void checkUniqueEmail(e.target.value)}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="contactNumber"
                  label="Contact Number"
                  rules={[
                    { required: true, message: "Please input your contact number!" },
                    {
                      pattern: /^(97|98)[0-9]{8}$|^[0-9]{10}$/,
                      message: "Enter a valid 10-digit mobile number",
                    },
                  ]}
                >
                  <Input
                    placeholder="98XXXXXXXX"
                    onBlur={(e) => void checkUniqueContact(e.target.value)}
                  />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="roleId"
                  label="Choose Roles"
                  rules={[{ required: true, message: "Please select at least one role!" }]}
                >
                  <Select
                    mode="multiple"
                    optionFilterProp="label"
                    placeholder="Select roles"
                    options={roles.map((r) => ({
                      label: r.roleName,
                      value: r.roleId,
                    }))}
                  />
                </Form.Item>
              </Col>
            </Row>

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
              <Space>
                <Button onClick={() => router.push("/users")}>Cancel</Button>
                <Button type="primary" htmlType="submit" loading={submitting}>
                  Submit
                </Button>
              </Space>
            </div>
          </Form>
        </Card>
      </Spin>
    </div>
  );
}

export default UserFormView;
