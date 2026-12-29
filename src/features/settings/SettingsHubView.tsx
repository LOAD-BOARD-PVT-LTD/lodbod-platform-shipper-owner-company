"use client";

import React, { useEffect, useState } from "react";
import { PhoneOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Col,
  Collapse,
  Descriptions,
  Form,
  Input,
  Row,
  Space,
  Tabs,
} from "antd";
import type { TabsProps } from "antd";
import { useRouter, useSearchParams } from "next/navigation";
import { getPrimaryRoleCode, hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import PageHeader from "@/features/shared/components/PageHeader";
import PrivacyPolicyView from "@/features/shared/components/PrivacyPolicyView";
import { bffProxy } from "@/features/shared/utils/bffClient";
import {
  CancellationPolicyTab,
  PaymentCommissionTab,
  SocialMediaTab,
  SubscriptionPlansTab,
  TransactionFeeTab,
} from "./SettingsFeeAndPolicyTabs";
import {
  EstimatedPriceTab,
  GenerateHashTab,
  NotificationScheduleTab,
  OrderMatchingCriteriaTab,
  SpeedConfigTab,
  VehicleStatusConfigTab,
  VehicleTypeConfigTab,
} from "./SettingsRuleTables";

const DEFAULT_FAQ = [
  {
    q: "How are freight bids matched on LODBOD?",
    a: "Shippers publish load requirements and review verified carrier bids based on price, vehicle capacity, and compliance status.",
  },
  {
    q: "How does GPS tracking work during trips?",
    a: "Assigned drivers stream telemetry via the LODBOD Driver App or TQMS GPS devices once a trip starts.",
  },
  {
    q: "How are ConnectIPS & NepalPay refunds processed?",
    a: "Approved transaction or subscription refund requests are verified by Finance and settled back to the originating account.",
  },
];

export function SettingsHubView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const userProfile = useAppStore((s) => s.userProfile);
  const setUserProfile = useAppStore((s) => s.setUserProfile);

  const requestedTab = searchParams.get("tab");
  const activeTab = requestedTab || "myProfile";
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [profileForm] = Form.useForm();
  const [passwordForm] = Form.useForm();

  useEffect(() => {
    if (userProfile?.user) {
      profileForm.setFieldsValue({
        firstName: userProfile.user.firstName,
        middleName: userProfile.user.middleName ?? "",
        lastName: userProfile.user.lastName,
        email: userProfile.user.email,
        contactNumber: userProfile.user.contactNumber,
        address: userProfile.user.address ?? "",
      });
    }
  }, [userProfile, profileForm]);

  const handleSaveProfile = async (vals: {
    firstName: string;
    middleName?: string;
    lastName: string;
    address: string;
  }) => {
    setSavingProfile(true);
    try {
      const res = await bffProxy("users/profile", { method: "PUT", body: vals });
      if (res.success && userProfile) {
        setUserProfile({
          ...userProfile,
          user: { ...userProfile.user, ...vals },
        });
        message.success("Profile updated successfully.");
      } else {
        message.error(res.error?.message ?? "Failed to update profile.");
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (vals: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) => {
    if (vals.newPassword !== vals.confirmPassword) {
      message.error("New password and confirmation do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      const res = await bffProxy("auth/password", {
        method: "PUT",
        body: {
          oldPassword: vals.currentPassword,
          password: vals.newPassword,
        },
      });
      if (res.success) {
        message.success("Password updated successfully.");
        passwordForm.resetFields();
      } else {
        message.error(res.error?.message ?? "Password update failed.");
      }
    } finally {
      setSavingPassword(false);
    }
  };

  const roleCode = getPrimaryRoleCode(userProfile) ?? "";
  const can = (perm: string | string[]) => hasPermission(userProfile, perm);
  const hasAuthenticatedUser = Boolean(userProfile?.user);

  const allConfigTabs: Array<{
    key: string;
    label: string;
    forceRender?: boolean;
    children: React.ReactNode;
  }> = [
    {
      key: "myProfile",
      label: "My Profile",
      forceRender: true,
      children: (
        <Card title="My Profile" style={{ borderRadius: 10 }}>
          <Form
            form={profileForm}
            layout="vertical"
            onFinish={(v) => void handleSaveProfile(v)}
            style={{ maxWidth: 640 }}
          >
            <Row gutter={16}>
              <Col xs={24} md={8}>
                <Form.Item name="firstName" label="First Name" rules={[{ required: true }]}>
                  <Input />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item name="middleName" label="Middle Name">
                  <Input />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item name="lastName" label="Last Name" rules={[{ required: true }]}>
                  <Input />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item name="email" label="Email">
                  <Input disabled />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="contactNumber" label="Contact Number">
                  <Input disabled />
                </Form.Item>
              </Col>
            </Row>
            <Form.Item name="address" label="Address">
              <Input />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={savingProfile}>
              Update Profile
            </Button>
          </Form>
        </Card>
      ),
    },
    {
      key: "password",
      label: "Password",
      forceRender: true,
      children: (
        <Card title="Change Password" style={{ borderRadius: 10 }}>
          <Form
            form={passwordForm}
            layout="vertical"
            onFinish={(v) => void handleChangePassword(v)}
            style={{ maxWidth: 460 }}
          >
            <Form.Item
              name="currentPassword"
              label="Current Password"
              rules={[{ required: true, message: "Current password is required" }]}
            >
              <Input.Password />
            </Form.Item>
            <Form.Item
              name="newPassword"
              label="New Password"
              rules={[{ required: true, min: 8, message: "Minimum 8 characters" }]}
            >
              <Input.Password />
            </Form.Item>
            <Form.Item
              name="confirmPassword"
              label="Confirm New Password"
              rules={[{ required: true, message: "Please confirm your new password" }]}
            >
              <Input.Password />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={savingPassword}>
              Update
            </Button>
          </Form>
        </Card>
      ),
    },
    {
      key: "vehicleTypeConfig",
      label: "Vehicle Type Config",
      children: (
        <VehicleTypeConfigTab
          canUpdate={can(["vehicle_type_config:update", "rule:manage"])}
        />
      ),
    },
    {
      key: "vehicleStatusConfig",
      label: "Vehicle Status Config",
      children: (
        <VehicleStatusConfigTab
          canUpdate={can(["vehicle_status_config:update", "rule:manage"])}
        />
      ),
    },
    {
      key: "generateHash",
      label: "Generate Hash",
      children: <GenerateHashTab />,
    },
    {
      key: "speed",
      label: "Speed",
      children: (
        <SpeedConfigTab
          canUpdate={can(["speed_limit:update", "speed_limit:detail", "rule:manage"])}
        />
      ),
    },
    {
      key: "transactionFee",
      label: "Transaction Fee",
      children: <TransactionFeeTab />,
    },
    {
      key: "estimatedPrice",
      label: "Estimated Price",
      children: <EstimatedPriceTab />,
    },
    {
      key: "notificationSchedule",
      label: "Notification Schedule",
      children: (
        <NotificationScheduleTab
          canUpdate={can([
            "document_expiry_day:update",
            "document_expiry_day:list_all",
            "rule:manage",
          ])}
        />
      ),
    },
    {
      key: "subscription",
      label: "Subscription Plans",
      children: (
        <SubscriptionPlansTab
          canUpdate={can(["subscription_plan:update", "subscription:manage"])}
        />
      ),
    },
    {
      key: "orderMatchingCriteria",
      label: "Order Matching Criteria",
      children: (
        <OrderMatchingCriteriaTab
          canUpdate={can([
            "speed_limit:update",
            "matching_criteria:update",
            "matching_criteria:list_all",
            "rule:manage",
          ])}
        />
      ),
    },
    {
      key: "cancellationPolicy",
      label: "Cancellation Policy",
      children: (
        <CancellationPolicyTab
          canUpdate={can(["cancellation_policy:update", "rule:manage"])}
        />
      ),
    },
    {
      key: "paymentCommission",
      label: "Payment Commission",
      children: (
        <PaymentCommissionTab
          canView={can(["payment_commission:detail", "payment:admin"])}
          canUpdate={can(["payment_commission:update", "payment:admin"])}
        />
      ),
    },
    {
      key: "privacyPolicy",
      label: "Privacy Policy",
      children: <PrivacyPolicyView />,
    },
    {
      key: "faq",
      label: "FAQ",
      children: (
        <Card title="Frequently Asked Questions" style={{ borderRadius: 10 }}>
          <Collapse
            items={DEFAULT_FAQ.map((item, idx) => ({
              key: String(idx),
              label: item.q,
              children: <p style={{ margin: 0, color: "#475467" }}>{item.a}</p>,
            }))}
          />
        </Card>
      ),
    },
    {
      key: "socialMedia",
      label: "Social Media",
      children: <SocialMediaTab />,
    },
    {
      key: "customerSupport",
      label: "Customer Support",
      children: (
        <Card title="Customer Support" style={{ borderRadius: 10 }}>
          <Descriptions bordered column={1} style={{ maxWidth: 640 }}>
            <Descriptions.Item label="Support Email">
              <a href="mailto:support@lodbod.com">support@lodbod.com</a>
            </Descriptions.Item>
            <Descriptions.Item label="Helpline">
              <Space>
                <PhoneOutlined /> +977 9766388646
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label="Head Office">
              Bhanimandal-03, Lalitpur, Nepal
            </Descriptions.Item>
            <Descriptions.Item label="Support Hours">
              Sunday – Friday, 09:00 AM – 06:00 PM NST
            </Descriptions.Item>
          </Descriptions>
        </Card>
      ),
    },
  ];

  const visibleTabs: TabsProps["items"] = allConfigTabs.filter((tab) => {
    const alwaysKeys = new Set(["privacyPolicy", "faq", "socialMedia", "customerSupport"]);

    if (alwaysKeys.has(tab.key)) return true;
    if (tab.key === "myProfile") {
      // Hidden ONLY for SUPER_ADMIN
      return hasAuthenticatedUser && roleCode !== "SUPER_ADMIN";
    }
    if (tab.key === "password") {
      return hasAuthenticatedUser;
    }
    if (roleCode === "SHIPPER" || roleCode.startsWith("STAFF_") || roleCode === "VEHICLE_OWNER") {
      return false;
    }
    if (tab.key === "vehicleTypeConfig")
      return can(["vehicle_type_config:update", "vehicle_type_config:list_all", "rule:manage"]);
    if (tab.key === "vehicleStatusConfig")
      return can(["vehicle_status_config:update", "vehicle_status_config:list_all", "rule:manage"]);
    if (tab.key === "generateHash") return can(["tqms_hash:detail", "tqms_hash:update"]);
    if (tab.key === "speed" || tab.key === "estimatedPrice")
      return can(["speed_limit:detail", "speed_limit:update", "rule:manage"]);
    if (tab.key === "transactionFee") return can(["transaction_fee:access", "rule:manage"]);
    if (tab.key === "subscription")
      return can(["subscription_plan:list_all", "subscription_plan:update", "subscription:manage"]);
    if (tab.key === "notificationSchedule")
      return can(["document_expiry_day:list_all", "document_expiry_day:update", "rule:manage"]);
    if (tab.key === "orderMatchingCriteria")
      return can(["matching_criteria:list_all", "matching_criteria:update", "rule:manage"]);
    if (tab.key === "cancellationPolicy")
      return can(["cancellation_policy:update", "cancellation_policy:list_all", "rule:manage"]);
    if (tab.key === "paymentCommission")
      return can(["payment_commission:list_all", "payment_commission:detail", "payment:admin"]);
    return false;
  });

  const isRequestedTabPermitted = visibleTabs.some((t) => t.key === activeTab);
  const fallbackTab =
    visibleTabs.find((t) => t.key === "myProfile")?.key ??
    visibleTabs[0]?.key ??
    "password";
  const effectiveActiveTab = isRequestedTabPermitted ? activeTab : fallbackTab;

  const handleTabChange = (key: string) => {
    router.replace(`/settings?tab=${encodeURIComponent(key)}`);
  };

  return (
    <div>
      <PageHeader
        title="Settings"
        subtitle="Manage account security, platform pricing rules, compliance policies, and support"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Settings" }]}
      />

      {requestedTab && !isRequestedTabPermitted && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="Access Restricted"
          description={`You do not have permission to access the "${requestedTab}" settings tab. Showing ${effectiveActiveTab} instead.`}
        />
      )}

      <Tabs
        tabPosition="left"
        activeKey={effectiveActiveTab}
        onChange={handleTabChange}
        items={visibleTabs}
      />
    </div>
  );
}

export default SettingsHubView;
