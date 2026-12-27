"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BellOutlined,
  CopyOutlined,
  EditOutlined,
  EyeOutlined,
  MailOutlined,
  MessageOutlined,
  PlusOutlined,
  } from "@ant-design/icons";
import {
  Button,
  Checkbox,
  Form,
  Modal,
  Select,
  Space,
  Switch,
  Tabs,
  Tooltip,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission, isPlatformAdmin, isVehicleOwner } from "@/core/auth/rbac";
import type { PromotionCodeDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly, unwrapList } from "@/features/users-roles/utils";
import { appMessage as message } from "@/core/theme/feedback";
import { normalizePromotion } from "./promotionUtils";

export function PromotionsListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const adminMode = isPlatformAdmin(userProfile);
  const ownerMode = isVehicleOwner(userProfile);

  const [activeTab, setActiveTab] = useState<string>(
    adminMode ? "all" : ownerMode ? "applicable" : "applied"
  );
  const [rows, setRows] = useState<PromotionCodeDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [toggleTarget, setToggleTarget] = useState<{
    promo: PromotionCodeDto;
    active: boolean;
  } | null>(null);
  const [alertTarget, setAlertTarget] = useState<PromotionCodeDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [alertForm] = Form.useForm();

  const canCreate = hasPermission(userProfile, "promotion_code:create");
  const canUpdate = hasPermission(userProfile, "promotion_code:update");

  const fetchPromos = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("promotion/promo-code", {
        query: { scope: activeTab },
      });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, ["promotions", "items"]);
        setRows(list.map((item) => normalizePromotion(item)));
      }
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    void fetchPromos();
  }, [fetchPromos]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (p) =>
        (p.code ?? "").toLowerCase().includes(q) ||
        (p.title ?? "").toLowerCase().includes(q)
    );
  }, [rows, search]);

  const copyCode = (code: string) => {
    void navigator.clipboard?.writeText(code);
    message.success(`Copied promo code: ${code}`);
  };

  const handleToggleStatus = async () => {
    if (!toggleTarget) return;
    setSaving(true);
    try {
      const nextStatus = toggleTarget.active ? "ACTIVE" : "INACTIVE";
      const res = await bffProxy(`promotion/promo-code/${toggleTarget.promo.promotionId}`, {
        method: "PUT",
        body: { status: nextStatus, isActive: toggleTarget.active },
      });
      if (res.success) {
        setRows((prev) =>
          prev.map((p) =>
            p.promotionId === toggleTarget.promo.promotionId
              ? { ...p, status: nextStatus }
              : p
          )
        );
        message.success(`Promotion ${toggleTarget.active ? "activated" : "deactivated"}.`);
      }
    } finally {
      setSaving(false);
      setToggleTarget(null);
    }
  };

  const handleSendAlert = async (vals: {
    channels: string[];
    audience: string;
    customMessage?: string;
  }) => {
    if (!alertTarget) return;
    setSaving(true);
    try {
      const res = await bffProxy(`promotion/send-promo-code/${alertTarget.promotionId}`, {
        method: "POST",
        body: {
          promotionId: alertTarget.promotionId,
          code: alertTarget.code,
          channels: vals.channels,
          audience: vals.audience,
          message: vals.customMessage,
        },
      });
      if (res.success) {
        message.success(
          `Promo alert for ${alertTarget.code} queued via ${vals.channels.join(", ")}.`
        );
        setAlertTarget(null);
        alertForm.resetFields();
      } else {
        message.error(res.error?.message ?? "Failed to send promotion alert.");
      }
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnsType<PromotionCodeDto> = [
    {
      title: "S.N.",
      key: "sn",
      width: 60,
      render: (_, __, idx) => idx + 1,
    },
    {
      title: "Promotion Title",
      dataIndex: "title",
      key: "title",
      render: (t: string) => <span style={{ fontWeight: 600 }}>{t}</span>,
    },
    {
      title: "Promo Code",
      dataIndex: "code",
      key: "code",
      render: (code: string) => (
        <Space>
          <code
            style={{
              backgroundColor: "#f5f5f5",
              padding: "3px 8px",
              borderRadius: 4,
              border: "1px solid #e4e4e4",
              fontWeight: 600,
            }}
          >
            {code}
          </code>
          <Tooltip title="Copy code">
            <CopyOutlined
              style={{ color: color.PRIMARY, cursor: "pointer" }}
              onClick={() => copyCode(code)}
            />
          </Tooltip>
        </Space>
      ),
    },
    {
      title: "Discount",
      key: "discount",
      render: (_, r) =>
        r.discountType === "PERCENTAGE"
          ? `${Number(r.discountValue ?? 0)}%${r.maxDiscount ? ` (Max NPR ${r.maxDiscount.toLocaleString()})` : ""}`
          : `NPR ${Number(r.discountValue ?? 0).toLocaleString()}`,
    },
    {
      title: "Min Order",
      dataIndex: "minOrderAmount",
      key: "minOrderAmount",
      render: (v?: number) => (v ? `NPR ${v.toLocaleString()}` : "None"),
    },
    {
      title: "Validity",
      key: "validity",
      render: (_, r) => `${formatDateOnly(r.validFrom)} → ${formatDateOnly(r.validTo)}`,
    },
    {
      title: "Usage",
      key: "usage",
      render: (_, r) => `${r.usedCount} / ${r.usageLimit ?? "∞"}`,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    ...(activeTab === "all" && canUpdate
      ? [
          {
            title: "Active",
            key: "switch",
            render: (_: unknown, r: PromotionCodeDto) => (
              <Switch
                size="small"
                checked={r.status === "ACTIVE"}
                disabled={r.status === "EXPIRED"}
                onChange={(checked) => setToggleTarget({ promo: r, active: checked })}
              />
            ),
          },
        ]
      : []),
    {
      title: "Action",
      key: "action",
      width: 240,
      render: (_, r) => (
        <Space>
          <Button
            type="text"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => router.push(`/promotion/view/${r.promotionId}`)}
          >
            View
          </Button>
          {canUpdate && activeTab === "all" && (
            <>
              <Button
                type="text"
                size="small"
                icon={<EditOutlined />}
                onClick={() => router.push(`/promotion/update/${r.promotionId}`)}
              >
                Edit
              </Button>
              <Button
                type="primary"
                size="small"
                icon={<BellOutlined />}
                disabled={r.status !== "ACTIVE"}
                onClick={() => {
                  alertForm.setFieldsValue({
                    channels: ["notification", "sms"],
                    audience: "ALL_USERS",
                  });
                  setAlertTarget(r);
                }}
              >
                Send
              </Button>
            </>
          )}
        </Space>
      ),
    },
  ];

  const tabItems = [
    ...(adminMode || canCreate ? [{ key: "all", label: "All Promotions" }] : []),
    { key: "applicable", label: "Applicable Promo Codes" },
    { key: "applied", label: "Applied Promo Codes" },
  ];

  return (
    <div>
      <PageHeader
        title="Promotions & Discount Codes"
        subtitle="Create promo campaigns, preview discounts, and broadcast alerts to shippers or carriers"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Promotions" }]}
        extra={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/promotion/create")}
            >
              Create Promotion
            </Button>
          )
        }
      />

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={tabItems}
      />

      <DataTable<PromotionCodeDto>
        rowKey="promotionId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search promo code or title..."
        onSearchChange={setSearch}
        onRefresh={() => void fetchPromos()}
      />

      <ConfirmModal
        open={Boolean(toggleTarget)}
        title={`${toggleTarget?.active ? "Activate" : "Deactivate"} Promotion`}
        description={`Are you sure you want to ${
          toggleTarget?.active ? "activate" : "deactivate"
        } promo code ${toggleTarget?.promo.code}?`}
        confirmText="Update Status"
        loading={saving}
        onConfirm={() => void handleToggleStatus()}
        onCancel={() => setToggleTarget(null)}
      />

      <Modal
        open={Boolean(alertTarget)}
        title={`Send Promo Code to Users — ${alertTarget?.code ?? ""}`}
        onCancel={() => setAlertTarget(null)}
        onOk={() => alertForm.submit()}
        confirmLoading={saving}
        okText="Send Alert"
        forceRender
      >
        <Form
          form={alertForm}
          layout="vertical"
          onFinish={(v) => void handleSendAlert(v)}
        >
          <Form.Item
            name="audience"
            label="Target Users"
            rules={[{ required: true }]}
          >
            <Select
              options={[
                { label: "All Active Shippers & Vehicle Owners", value: "ALL_USERS" },
                { label: "Shippers Only", value: "SHIPPERS" },
                { label: "Vehicle Owners Only", value: "VEHICLE_OWNERS" },
                { label: "High-Volume Corridor Accounts", value: "FREQUENT_ACCOUNTS" },
              ]}
            />
          </Form.Item>
          <Form.Item
            name="channels"
            label="Notification Channels"
            rules={[{ required: true, message: "Select at least one channel" }]}
          >
            <Checkbox.Group
              options={[
                {
                  label: (
                    <Space size={4}>
                      <BellOutlined /> App Notification
                    </Space>
                  ),
                  value: "notification",
                },
                {
                  label: (
                    <Space size={4}>
                      <MessageOutlined /> SMS
                    </Space>
                  ),
                  value: "sms",
                },
                {
                  label: (
                    <Space size={4}>
                      <MailOutlined /> Email
                    </Space>
                  ),
                  value: "email",
                },
              ]}
            />
          </Form.Item>
          <Form.Item name="customMessage" label="Optional Custom Note">
            <InputTextAreaCompat />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

function InputTextAreaCompat(props: {
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
}) {
  return (
    <textarea
      rows={3}
      value={props.value ?? ""}
      onChange={props.onChange}
      placeholder="Use promo code at checkout to claim your freight discount..."
      style={{
        width: "100%",
        padding: 8,
        borderRadius: 6,
        border: "1px solid #d9d9d9",
      }}
    />
  );
}

export default PromotionsListView;
