"use client";

import React, { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Input,
  Row,
  Spin,
  Tabs,
} from "antd";
import { LockOutlined, SaveOutlined, UserOutlined } from "@ant-design/icons";
import Link from "next/link";
import { getPrimaryRoleCode } from "@/core/auth/rbac";
import type { UserProfile } from "@/core/contracts/auth";
import { useAppStore } from "@/core/store/useAppStore";
import { color } from "@/core/theme/tokens";
import { validatePasswordStrength } from "@/features/auth/utils/validation";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { appMessage as message } from "@/core/theme/feedback";

interface ProfileFormValues {
  firstName: string;
  middleName?: string;
  lastName: string;
  address?: string;
  companyName?: string;
  panNumber?: string;
}

interface PasswordFormValues {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export function MyProfileView() {
  const storeProfile = useAppStore((s) => s.userProfile);
  const setStoreProfile = useAppStore((s) => s.setUserProfile);

  const [profileForm] = Form.useForm<ProfileFormValues>();
  const [passwordForm] = Form.useForm<PasswordFormValues>();

  const [loading, setLoading] = useState(!storeProfile);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (storeProfile) {
      profileForm.setFieldsValue({
        firstName: storeProfile.user.firstName,
        middleName: storeProfile.user.middleName ?? "",
        lastName: storeProfile.user.lastName,
        address: storeProfile.user.address ?? "",
        companyName: storeProfile.user.company?.companyName ?? "",
        panNumber: storeProfile.user.company?.panNumber ?? "",
      });
      return;
    }

    let active = true;
    void (async () => {
      try {
        const res = await bffProxy<UserProfile>("auth/profile");
        if (active && res.success && res.data) {
          setStoreProfile(res.data);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [storeProfile, setStoreProfile, profileForm]);

  const handleSaveProfile = async (values: ProfileFormValues) => {
    setSavingProfile(true);
    try {
      const res = await bffProxy<UserProfile>("users/profile", {
        method: "PUT",
        body: {
          firstName: values.firstName.trim(),
          middleName: values.middleName?.trim() || null,
          lastName: values.lastName.trim(),
          address: values.address?.trim() || "",
          company: values.companyName
            ? {
                ...(storeProfile?.user.company ?? {}),
                companyName: values.companyName.trim(),
                panNumber: values.panNumber?.trim(),
              }
            : undefined,
        },
      });

      if (!res.success || !res.data) {
        message.error(res.error?.message || "Failed to update profile.");
        return;
      }

      setStoreProfile(res.data);
      message.success("Profile updated successfully.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (values: PasswordFormValues) => {
    if (values.oldPassword === values.newPassword) {
      setPasswordError("New password cannot be the same as current password.");
      return;
    }

    setSavingPassword(true);
    setPasswordError(null);
    try {
      const res = await bffProxy("auth/password", {
        method: "PUT",
        body: {
          oldPassword: values.oldPassword,
          password: values.newPassword,
        },
      });

      if (!res.success) {
        setPasswordError(res.error?.message || "Failed to change password.");
        return;
      }

      passwordForm.resetFields();
      message.success("Password updated successfully.");
    } finally {
      setSavingPassword(false);
    }
  };

  const roleCode = getPrimaryRoleCode(storeProfile);
  const onboardingHref =
    roleCode === "VEHICLE_OWNER"
      ? "/additional-information-vehicle-owner"
      : "/additional-information";

  return (
    <Spin spinning={loading && !storeProfile}>
    <div>
      <PageHeader
        title="My Profile"
        subtitle="Update your profile details or change your account password"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Profile Information", href: "/user-profile" },
          { title: "My Profile" },
        ]}
        extra={
          (roleCode === "SHIPPER" || roleCode === "VEHICLE_OWNER") && (
            <Link href={onboardingHref}>
              <Button>Open Onboarding Wizard</Button>
            </Link>
          )
        }
      />

      <Card style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}>
        <Tabs
          items={[
            {
              key: "profile",
              forceRender: true,
              label: (
                <span>
                  <UserOutlined /> Profile Details
                </span>
              ),
              children: (
                <Form
                  form={profileForm}
                  layout="vertical"
                  onFinish={(vals) => void handleSaveProfile(vals)}
                  style={{ maxWidth: 720, marginTop: 8 }}
                >
                  <Row gutter={16}>
                    <Col xs={24} sm={8}>
                      <Form.Item
                        name="firstName"
                        label="First Name"
                        rules={[{ required: true, message: "First name is required" }]}
                      >
                        <Input size="large" />
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={8}>
                      <Form.Item name="middleName" label="Middle Name">
                        <Input size="large" />
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={8}>
                      <Form.Item
                        name="lastName"
                        label="Last Name"
                        rules={[{ required: true, message: "Last name is required" }]}
                      >
                        <Input size="large" />
                      </Form.Item>
                    </Col>
                  </Row>

                  <Row gutter={16}>
                    <Col xs={24} sm={12}>
                      <Form.Item name="companyName" label="Company Name">
                        <Input size="large" placeholder="Optional" />
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={12}>
                      <Form.Item name="panNumber" label="PAN / VAT Number">
                        <Input size="large" placeholder="Optional" />
                      </Form.Item>
                    </Col>
                  </Row>

                  <Form.Item name="address" label="Address">
                    <Input size="large" placeholder="Street, City, District" />
                  </Form.Item>

                  <Form.Item style={{ marginBottom: 0 }}>
                    <Button
                      type="primary"
                      htmlType="submit"
                      size="large"
                      icon={<SaveOutlined />}
                      loading={savingProfile}
                    >
                      Save Profile
                    </Button>
                  </Form.Item>
                </Form>
              ),
            },
            {
              key: "password",
              forceRender: true,
              label: (
                <span>
                  <LockOutlined /> Change Password
                </span>
              ),
              children: (
                <div style={{ maxWidth: 520, marginTop: 8 }}>
                  {passwordError && (
                    <Alert
                      type="error"
                      showIcon
                      message={passwordError}
                      style={{ marginBottom: 16, borderRadius: 8 }}
                    />
                  )}
                  <Form
                    form={passwordForm}
                    layout="vertical"
                    onFinish={(vals) => void handleChangePassword(vals)}
                  >
                    <Form.Item
                      name="oldPassword"
                      label="Current Password"
                      rules={[{ required: true, message: "Please input your current password!" }]}
                    >
                      <Input.Password size="large" placeholder="Current password" />
                    </Form.Item>

                    <Form.Item
                      name="newPassword"
                      label="New Password"
                      rules={[
                        {
                          validator: async (_, val: string) => {
                            const err = validatePasswordStrength(val);
                            if (err) throw new Error(err);
                          },
                        },
                      ]}
                    >
                      <Input.Password size="large" placeholder="New password" />
                    </Form.Item>

                    <Form.Item
                      name="confirmPassword"
                      label="Confirm New Password"
                      dependencies={["newPassword"]}
                      rules={[
                        { required: true, message: "Please confirm your new password!" },
                        ({ getFieldValue }) => ({
                          validator(_, value) {
                            if (!value || getFieldValue("newPassword") === value) {
                              return Promise.resolve();
                            }
                            return Promise.reject(new Error("Passwords do not match."));
                          },
                        }),
                      ]}
                    >
                      <Input.Password size="large" placeholder="Confirm new password" />
                    </Form.Item>

                    <Form.Item style={{ marginBottom: 0 }}>
                      <Button
                        type="primary"
                        htmlType="submit"
                        size="large"
                        loading={savingPassword}
                      >
                        Update Password
                      </Button>
                    </Form.Item>
                  </Form>
                </div>
              ),
            },
          ]}
        />
      </Card>
    </div>
    </Spin>
  );
}

export default MyProfileView;
