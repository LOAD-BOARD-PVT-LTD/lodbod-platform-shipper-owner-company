"use client";

import React, { useEffect, useState } from "react";
import {
  CopyOutlined,
  EditOutlined,
  EyeOutlined,
  KeyOutlined,
  PhoneOutlined,
  } from "@ant-design/icons";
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
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { TabsProps } from "antd";
import { useRouter, useSearchParams } from "next/navigation";
import {
  getPrimaryRoleCode,
  hasPermission,
  isCustomCreatedRole,
} from "@/core/auth/rbac";
import type { SubscriptionPlanDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import {
  normalizePaymentPartner,
  normalizeSubscriptionPlan,
} from "@/features/billing-refunds/billingNormalizers";
import {
  DEFAULT_PAYMENT_PARTNERS,
  type PaymentPartnerConfig,
} from "@/features/billing-refunds/PaymentCommissionDetailView";
import PageHeader from "@/features/shared/components/PageHeader";
import PrivacyPolicyView from "@/features/shared/components/PrivacyPolicyView";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/users-roles/utils";
import RuleFormTab from "./RuleFormTab";
import { appMessage as message } from "@/core/theme/feedback";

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
  const [rules, setRules] = useState<Record<string, unknown>>({});
  const [plans, setPlans] = useState<SubscriptionPlanDto[]>([]);
  const [partners, setPartners] = useState<PaymentPartnerConfig[]>(DEFAULT_PAYMENT_PARTNERS);
  const [generatedHash, setGeneratedHash] = useState<string>("TQMS-SHA256-9F8A2C41E7B0");
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [profileForm] = Form.useForm();
  const [passwordForm] = Form.useForm();

  useEffect(() => {
    if (userProfile?.user) {
      profileForm.setFieldsValue({
        firstName: userProfile.user.firstName,
        lastName: userProfile.user.lastName,
        email: userProfile.user.email,
        contactNumber: userProfile.user.contactNumber,
        address: userProfile.user.address ?? "",
      });
    }
  }, [userProfile, profileForm]);

  useEffect(() => {
    const loadSettingsData = async () => {
      const [ruleRes, planRes, partnerRes] = await Promise.all([
        bffProxy<Record<string, unknown>>("rule/active"),
        bffProxy<unknown>("subscription/subscription-plans"),
        bffProxy<unknown>("payment/payment-partners"),
      ]);
      if (ruleRes.success && ruleRes.data) {
        setRules(ruleRes.data);
      }
      if (planRes.success && planRes.data) {
        setPlans(
          unwrapList<unknown>(planRes.data, ["plans", "items", "data"]).map(
            normalizeSubscriptionPlan
          )
        );
      }
      if (partnerRes.success && partnerRes.data) {
        const list = unwrapList<unknown>(partnerRes.data, ["items", "partners", "data"]).map(
          normalizePaymentPartner
        );
        if (list.length > 0) setPartners(list);
      }
    };
    void loadSettingsData();
  }, []);

  const handleSaveProfile = async (vals: {
    firstName: string;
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

  const handleGenerateHash = async () => {
    const res = await bffProxy<{ hash?: string }>("users/tqms-hash", {
      method: "POST",
      body: { regenerate: true },
    });
    const nextHash =
      res.data?.hash ??
      `TQMS-${Math.random().toString(36).slice(2, 10).toUpperCase()}-${Date.now()
        .toString(36)
        .toUpperCase()}`;
    setGeneratedHash(nextHash);
    message.success("New TQMS verification hash generated.");
  };

  const roleCode = getPrimaryRoleCode(userProfile) ?? "";
  const createdRole = isCustomCreatedRole(userProfile);
  const can = (perm: string | string[]) => hasPermission(userProfile, perm);

  const allConfigTabs: Array<{ key: string; label: string; forceRender?: boolean; children: React.ReactNode }> = [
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
              <Col xs={24} md={12}>
                <Form.Item name="firstName" label="First Name" rules={[{ required: true }]}>
                  <Input />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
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
              Update Password
            </Button>
          </Form>
        </Card>
      ),
    },
    {
      key: "vehicleTypeConfig",
      label: "Vehicle Type Config",
      children: (
        <RuleFormTab
          title="Vehicle Type Configuration"
          description="Configure default axle bounds, maximum payload tolerances, and dimension rules."
          endpoint="rule/vehicle-type"
          method="PUT"
          initialValues={{
            maxAxleCount: Number(rules.maxAxleCount ?? 6),
            defaultWeightUnit: String(rules.defaultWeightUnit ?? "Ton"),
            requireDimensions: Boolean(rules.requireDimensions ?? true),
          }}
          fields={[
            { name: "maxAxleCount", label: "Maximum Allowed Axles", type: "number", min: 2, max: 10 },
            { name: "defaultWeightUnit", label: "Default Weight Unit", type: "text" },
            { name: "requireDimensions", label: "Enforce Length/Width/Height", type: "switch" },
          ]}
        />
      ),
    },
    {
      key: "vehicleStatusConfig",
      label: "Vehicle Status Config",
      children: (
        <RuleFormTab
          title="Vehicle Status Configuration"
          description="Configure automatic idle / off-duty thresholds and telemetry heartbeat timeouts."
          endpoint="rule/status"
          method="POST"
          initialValues={{
            idleThresholdMinutes: Number(rules.idleThresholdMinutes ?? 30),
            offlineTimeoutMinutes: Number(rules.offlineTimeoutMinutes ?? 15),
            autoMarkParked: Boolean(rules.autoMarkParked ?? true),
          }}
          fields={[
            {
              name: "idleThresholdMinutes",
              label: "Idle Detection Threshold",
              type: "number",
              min: 5,
              addonAfter: "min",
            },
            {
              name: "offlineTimeoutMinutes",
              label: "GPS Offline Timeout",
              type: "number",
              min: 1,
              addonAfter: "min",
            },
            { name: "autoMarkParked", label: "Auto-Park Idle Vehicles", type: "switch" },
          ]}
        />
      ),
    },
    {
      key: "generateHash",
      label: "Generate Hash",
      children: (
        <Card title="TQMS Integration Hash" style={{ borderRadius: 10 }}>
          <Typography.Paragraph style={{ color: "#475467" }}>
            Use this cryptographic verification hash to authenticate bidirectional TQMS webhook
            syncs.
          </Typography.Paragraph>
          <Space.Compact style={{ width: "100%", maxWidth: 520, marginBottom: 16 }}>
            <Input value={generatedHash} readOnly prefix={<KeyOutlined />} />
            <Button
              icon={<CopyOutlined />}
              onClick={() => {
                void navigator.clipboard?.writeText(generatedHash);
                message.success("Hash copied to clipboard");
              }}
            >
              Copy
            </Button>
          </Space.Compact>
          <div>
            <Button type="primary" onClick={() => void handleGenerateHash()}>
              Generate New Hash
            </Button>
          </div>
        </Card>
      ),
    },
    {
      key: "speed",
      label: "Speed",
      children: (
        <RuleFormTab
          title="Overspeed Limit"
          description="Set the platform-wide speed threshold used for real-time driver and owner overspeed alerts."
          endpoint="vehicle/speed-limit"
          method="POST"
          initialValues={{ speedLimitKmph: Number(rules.speedLimitKmph ?? 65) }}
          fields={[
            {
              name: "speedLimitKmph",
              label: "Maximum Speed Limit",
              type: "number",
              min: 20,
              max: 140,
              addonAfter: "km/h",
            },
          ]}
        />
      ),
    },
    {
      key: "transactionFee",
      label: "Transaction Fee",
      children: (
        <RuleFormTab
          title="Transaction Fee & Tax"
          description="Configure marketplace service fee percentage and applicable Nepal VAT rate."
          endpoint="payment/tax-rate"
          method="PUT"
          initialValues={{
            transactionFeePercent: Number(rules.transactionFeePercent ?? 2.5),
            taxRatePercent: Number(rules.taxRatePercent ?? 13),
          }}
          fields={[
            {
              name: "transactionFeePercent",
              label: "Platform Fee",
              type: "number",
              min: 0,
              max: 50,
              addonAfter: "%",
            },
            {
              name: "taxRatePercent",
              label: "VAT Rate",
              type: "number",
              min: 0,
              max: 30,
              addonAfter: "%",
            },
          ]}
        />
      ),
    },
    {
      key: "estimatedPrice",
      label: "Estimated Price",
      children: (
        <RuleFormTab
          title="Estimated Freight Price Formula"
          description="Configure base rate per kilometer and tonnage multiplier used in order estimation."
          endpoint="order/apply-estimated-fare"
          method="POST"
          initialValues={{
            baseRatePerKm: Number(rules.baseRatePerKm ?? 85),
            tonnageMultiplier: Number(rules.tonnageMultiplier ?? 1.2),
            minimumFareNpr: Number(rules.minimumFareNpr ?? 4500),
          }}
          fields={[
            { name: "baseRatePerKm", label: "Base Rate per Km", type: "number", min: 10, addonAfter: "NPR" },
            { name: "tonnageMultiplier", label: "Tonnage Multiplier", type: "number", min: 0.5 },
            { name: "minimumFareNpr", label: "Minimum Order Fare", type: "number", min: 500, addonAfter: "NPR" },
          ]}
        />
      ),
    },
    {
      key: "notificationSchedule",
      label: "Notification Schedule",
      children: (
        <RuleFormTab
          title="Document Expiry Notification Schedule"
          description="Configure how many days prior to document expiration automated reminders are dispatched."
          endpoint="vehicle/document-expiry-day"
          method="POST"
          initialValues={{
            bluebookDaysBefore: Number(rules.bluebookDaysBefore ?? 30),
            insuranceDaysBefore: Number(rules.insuranceDaysBefore ?? 15),
            licenseDaysBefore: Number(rules.licenseDaysBefore ?? 30),
          }}
          fields={[
            { name: "bluebookDaysBefore", label: "Bluebook Reminder", type: "number", min: 1, addonAfter: "days" },
            { name: "insuranceDaysBefore", label: "Insurance Reminder", type: "number", min: 1, addonAfter: "days" },
            { name: "licenseDaysBefore", label: "Driver License Reminder", type: "number", min: 1, addonAfter: "days" },
          ]}
        />
      ),
    },
    {
      key: "subscription",
      label: "Subscription Plans",
      children: (
        <Card title="Subscription Plans" style={{ borderRadius: 10 }}>
          <Table<SubscriptionPlanDto>
            rowKey="planId"
            dataSource={plans}
            pagination={false}
            columns={[
              { title: "Plan", dataIndex: "planName", key: "planName" },
              {
                title: "Features",
                key: "features",
                render: (_, p) => (
                  <Space wrap>
                    {p.features.map((f) => (
                      <Tag key={f} color="orange">
                        {f}
                      </Tag>
                    ))}
                  </Space>
                ),
              },
              {
                title: "Pricing",
                key: "prices",
                render: (_, p) =>
                  p.prices.map((pr) => `${pr.duration}: NPR ${pr.price}`).join(" | "),
              },
              {
                title: "Action",
                key: "action",
                render: (_, p) => (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => router.push(`/subscription-plans/details/${p.planId}`)}
                  >
                    Configure Plan
                  </Button>
                ),
              },
            ]}
          />
        </Card>
      ),
    },
    {
      key: "orderMatchingCriteria",
      label: "Order Matching Criteria",
      children: (
        <RuleFormTab
          title="Order Matching Criteria"
          description="Control vehicle proximity radius and capacity match tolerance for load recommendations."
          endpoint="order/matching-criteria/1"
          method="PUT"
          initialValues={{
            orderMatchingRadiusKm: Number(rules.orderMatchingRadiusKm ?? 50),
            capacityTolerancePercent: Number(rules.capacityTolerancePercent ?? 15),
          }}
          fields={[
            { name: "orderMatchingRadiusKm", label: "Search Radius", type: "number", min: 5, addonAfter: "km" },
            { name: "capacityTolerancePercent", label: "Capacity Tolerance", type: "number", min: 0, max: 50, addonAfter: "%" },
          ]}
        />
      ),
    },
    {
      key: "cancellationPolicy",
      label: "Cancellation Policy",
      children: (
        <RuleFormTab
          title="Cancellation Policy"
          description="Configure free cancellation cut-off hours, penalty fees, and cooling-period block thresholds."
          endpoint="order/transaction-policy/1"
          method="PUT"
          initialValues={{
            cancellationPolicyHours: Number(rules.cancellationPolicyHours ?? 12),
            cancellationPenaltyPercent: Number(rules.cancellationPenaltyPercent ?? 10),
            tempBlockThreshold: Number(rules.tempBlockThreshold ?? 3),
            permBlockThreshold: Number(rules.permBlockThreshold ?? 5),
          }}
          fields={[
            { name: "cancellationPolicyHours", label: "Free Cancel Window", type: "number", min: 1, addonAfter: "hrs" },
            { name: "cancellationPenaltyPercent", label: "Late Penalty", type: "number", min: 0, max: 100, addonAfter: "%" },
            { name: "tempBlockThreshold", label: "Temp Block Cancellations", type: "number", min: 1 },
            { name: "permBlockThreshold", label: "Perm Block Cancellations", type: "number", min: 2 },
          ]}
        />
      ),
    },
    {
      key: "paymentCommission",
      label: "Payment Commission",
      children: (
        <Card title="Payment Commission Partners" style={{ borderRadius: 10 }}>
          <Table<PaymentPartnerConfig>
            rowKey="paymentPartnerId"
            dataSource={partners}
            pagination={false}
            columns={[
              { title: "Partner", dataIndex: "partnerName", key: "partnerName" },
              { title: "Merchant ID", dataIndex: "merchantId", key: "merchantId" },
              { title: "Type", dataIndex: "commissionType", key: "commissionType" },
              {
                title: "Rate",
                key: "rate",
                render: (_, p) =>
                  p.commissionType === "PERCENTAGE"
                    ? `${p.commissionValue}%`
                    : `NPR ${p.commissionValue}`,
              },
              {
                title: "Status",
                key: "status",
                render: (_, p) => (
                  <Space>
                    <StatusTag status={p.status ? "ACTIVE" : "INACTIVE"} />
                    <Switch
                      size="small"
                      checked={p.status}
                      onChange={(checked) =>
                        setPartners((prev) =>
                          prev.map((x) =>
                            x.paymentPartnerId === p.paymentPartnerId
                              ? { ...x, status: checked }
                              : x
                          )
                        )
                      }
                    />
                  </Space>
                ),
              },
              {
                title: "Action",
                key: "action",
                render: (_, p) => (
                  <Space>
                    <Button
                      type="text"
                      size="small"
                      icon={<EyeOutlined />}
                      onClick={() =>
                        router.push(`/payment-commission/detail/${p.paymentPartnerId}`)
                      }
                    >
                      View
                    </Button>
                    <Button
                      type="text"
                      size="small"
                      icon={<EditOutlined />}
                      onClick={() =>
                        router.push(`/payment-commission/edit/${p.paymentPartnerId}`)
                      }
                    >
                      Edit
                    </Button>
                  </Space>
                ),
              },
            ]}
          />
        </Card>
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
      children: (
        <RuleFormTab
          title="Social Media Links"
          description="Official LODBOD Nepal social media channels displayed in user portals."
          endpoint="content"
          method="POST"
          initialValues={{
            facebook: "https://facebook.com/lodbodnepal",
            instagram: "https://instagram.com/lodbodnepal",
            linkedin: "https://linkedin.com/company/lodbod",
            youtube: "https://youtube.com/@lodbodnepal",
          }}
          fields={[
            { name: "facebook", label: "Facebook URL", type: "text" },
            { name: "instagram", label: "Instagram URL", type: "text" },
            { name: "linkedin", label: "LinkedIn URL", type: "text" },
            { name: "youtube", label: "YouTube URL", type: "text" },
          ]}
        />
      ),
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
    const alwaysKeys = new Set(["privacyPolicy", "faq", "customerSupport"]);
    const isAdminOrSuper = roleCode === "PLATFORM_ADMIN" || roleCode === "SUPER_ADMIN";

    if (alwaysKeys.has(tab.key)) return true;
    if (isAdminOrSuper) return true;
    if (roleCode === "SHIPPER" || roleCode.startsWith("STAFF_")) {
      return tab.key === "myProfile" || tab.key === "password";
    }
    if (roleCode === "VEHICLE_OWNER") {
      return tab.key === "myProfile" || tab.key === "password";
    }
    if (createdRole) {
      if (tab.key === "password" || tab.key === "myProfile") return true;
      if (tab.key === "vehicleTypeConfig") return can(["vehicle_type_config:update", "vehicle_type_config:list_all"]);
      if (tab.key === "vehicleStatusConfig") return can(["vehicle_status_config:update", "vehicle_status_config:list_all"]);
      if (tab.key === "generateHash") return can("tqms_hash:detail");
      if (tab.key === "speed" || tab.key === "estimatedPrice") return can("speed_limit:detail");
      if (tab.key === "transactionFee") return can("transaction_fee:access");
      if (tab.key === "subscription") return can("subscription_plan:list_all");
      if (tab.key === "notificationSchedule") return can("document_expiry_day:list_all");
      if (tab.key === "orderMatchingCriteria") return can("matching_criteria:list_all");
      if (tab.key === "cancellationPolicy") return can(["cancellation_policy:update", "cancellation_policy:list_all"]);
      if (tab.key === "paymentCommission") return can("payment_commission:list_all");
      if (tab.key === "socialMedia") return can(["social_media:update", "social_media:list_all", "rule:update"]);
    }
    return tab.key === "password";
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
