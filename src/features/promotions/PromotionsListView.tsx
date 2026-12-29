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
  Tag,
  Tooltip,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission, isPlatformAdmin, isVehicleOwner } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import { convertAdToBs } from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly, formatDateTime, unwrapList } from "@/features/shared/utils/dataUtils";
import { normalizePromotion, type NormalizedPromotion } from "./promotionUtils";

export function PromotionsListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const adminMode = isPlatformAdmin(userProfile);
  const ownerMode = isVehicleOwner(userProfile);

  const [activeTab, setActiveTab] = useState<string>(
    adminMode ? "all" : ownerMode ? "applicable" : "applied"
  );
  const [rows, setRows] = useState<NormalizedPromotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState<string | undefined>();
  const [toggleTarget, setToggleTarget] = useState<{
    promo: NormalizedPromotion;
    active: boolean;
  } | null>(null);
  const [alertTarget, setAlertTarget] = useState<NormalizedPromotion | null>(null);
  const [saving, setSaving] = useState(false);
  const [alertForm] = Form.useForm();

  const canCreate = hasPermission(userProfile, "promotion_code:create");
  const canUpdate = hasPermission(userProfile, "promotion_code:update");

  const fetchPromos = useCallback(async () => {
    try {
      const res =
        activeTab === "applied"
          ? await bffProxy<unknown>("promotion/applied-promo-codes")
          : activeTab === "applicable"
          ? await bffProxy<unknown>("promotion/applicable-promo-codes")
          : await bffProxy<unknown>("promotion/promo-code");
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, [
          "promotions",
          "appliedPromoCodes",
          "applicablePromoCodes",
          "items",
          "data",
        ]);
        setRows(list.map((item) => normalizePromotion(item)));
      } else {
        setRows([]);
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
    return rows.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (p.code ?? "").toLowerCase().includes(q) ||
        (p.title ?? "").toLowerCase().includes(q) ||
        (p.appliedBy ?? "").toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const copyCode = (code: string) => {
    void navigator.clipboard?.writeText(code);
    message.success(`Copied: ${code}`);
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
              ? { ...p, status: nextStatus, isActive: toggleTarget.active }
              : p
          )
        );
        message.success(`Promotion ${toggleTarget.active ? "activated" : "deactivated"}.`);
      } else {
        message.error(res.error?.message ?? "Failed to update promotion status.");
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

  const columns: ColumnsType<NormalizedPromotion> = [
    {
      title: "S.N.",
      key: "sn",
      width: 60,
      render: (_, __, idx) => idx + 1,
    },
    {
      title: "Promotion Name",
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
            onClick={() => copyCode(code)}
            style={{
              backgroundColor: "#f5f5f5",
              padding: "3px 8px",
              borderRadius: 4,
              border: "1px solid #e4e4e4",
              fontWeight: 600,
              cursor: "pointer",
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
      title: "Discount Value",
      key: "discountValue",
      render: (_, r) =>
        r.discountType === "PERCENTAGE"
          ? `${Number(r.discountValue ?? 0)}%${r.maxDiscount ? ` (Max NPR ${r.maxDiscount.toLocaleString()})` : ""}`
          : `NPR ${Number(r.discountValue ?? 0).toLocaleString()}`,
    },
    {
      title: "Applied To",
      key: "appliedTo",
      render: (_, r) =>
        r.appliedTo.length > 0 ? (
          <Space wrap size={4}>
            {r.appliedTo.map((item) => (
              <Tag key={item}>
                {item.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
              </Tag>
            ))}
          </Space>
        ) : (
          "All Fees"
        ),
    },
    {
      title: "Usage Limit",
      key: "usageLimit",
      render: (_, r) =>
        r.usageLimitType === "unlimited"
          ? `${r.usedCount} / Unlimited`
          : r.usageLimitType === "single"
          ? `${r.usedCount} / Single`
          : `${r.usedCount} / ${r.perUserLimit ?? r.usageLimit ?? "∞"}`,
    },
    {
      title: "Notify",
      key: "notify",
      render: (_, r) =>
        r.notifyThrow.length > 0 ? (
          <Space wrap size={4}>
            {r.notifyThrow.map((ch) => (
              <Tag key={ch} color="blue">
                {ch.toUpperCase()}
              </Tag>
            ))}
          </Space>
        ) : (
          "—"
        ),
    },
    {
      title: "Valid Date",
      key: "validDate",
      render: (_, r) => {
        if (!r.validFrom || !r.validTo) return "—";
        const fromBs = convertAdToBs(r.validFrom);
        const toBs = convertAdToBs(r.validTo);
        return `${formatDateOnly(r.validFrom)} (${fromBs}) - ${formatDateOnly(r.validTo)} (${toBs})`;
      },
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Active Status",
      key: "activeStatus",
      render: (_, r) => (
        <Tooltip title={r.status === "EXPIRED" ? "Cannot activate expired promotions" : undefined}>
          <Switch
            size="small"
            checked={r.status === "ACTIVE"}
            disabled={!canUpdate || activeTab !== "all" || r.status === "EXPIRED"}
            onChange={(checked) => setToggleTarget({ promo: r, active: checked })}
          />
        </Tooltip>
      ),
    },
    {
      title: "Action",
      key: "action",
      width: 220,
      render: (_, r) => (
        <Space size={4}>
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
                    channels:
                      r.notifyThrow.length > 0 ? r.notifyThrow : ["notification", "sms"],
                    audience: "ALL_USERS",
                  });
                  setAlertTarget(r);
                }}
              >
                Alert
              </Button>
            </>
          )}
        </Space>
      ),
    },
  ];

  const appliedColumns: ColumnsType<NormalizedPromotion> = [
    {
      title: "S.N.",
      key: "sn",
      width: 60,
      render: (_, __, idx) => idx + 1,
    },
    {
      title: "Promotion Name",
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
            onClick={() => copyCode(code)}
            style={{
              backgroundColor: "#f5f5f5",
              padding: "3px 8px",
              borderRadius: 4,
              border: "1px solid #e4e4e4",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {code}
          </code>
        </Space>
      ),
    },
    {
      title: "Applied By",
      key: "appliedBy",
      render: (_, r) =>
        r.appliedBy
          ? r.appliedUserContact
            ? `${r.appliedBy} (${r.appliedUserContact})`
            : r.appliedBy
          : "—",
    },
    {
      title: "Discount Value",
      key: "discountValue",
      render: (_, r) =>
        r.discountAmount !== undefined
          ? `NPR ${r.discountAmount.toLocaleString()}`
          : r.discountType === "PERCENTAGE"
          ? `${Number(r.discountValue ?? 0)}%`
          : `NPR ${Number(r.discountValue ?? 0).toLocaleString()}`,
    },
    {
      title: "Applied Date",
      key: "usedAt",
      render: (_, r) => (r.usedAt ? formatDateTime(r.usedAt) : formatDateOnly(r.validFrom)),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Action",
      key: "action",
      width: 110,
      render: (_, r) => (
        <Button
          type="text"
          size="small"
          icon={<EyeOutlined />}
          onClick={() => router.push(`/promotion/view/${r.promotionId}`)}
        >
          View
        </Button>
      ),
    },
  ];

  const tabItems = [
    ...(adminMode || canCreate ? [{ key: "all", label: "All Promotions" }] : []),
    ...(ownerMode ? [{ key: "applicable", label: "Applicable Promo Codes" }] : []),
    { key: "applied", label: "Applied Promo Codes" },
  ];

  return (
    <div>
      <PageHeader
        title="Promotions"
        subtitle="Create promo campaigns, preview discounts, and broadcast alerts to shippers or carriers"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Promotions" }]}
        extra={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/promotion/create")}
            >
              + Create Promotion
            </Button>
          )
        }
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => {
          setLoading(true);
          setActiveTab(k);
        }}
        items={tabItems}
      />

      <DataTable<NormalizedPromotion>
        rowKey={(r) => `${activeTab}-${r.promotionId}-${r.code}-${r.usedAt ?? ""}`}
        columns={activeTab === "applied" ? appliedColumns : columns}
        dataSource={filtered}
        loading={loading}
        scrollX={1380}
        searchValue={search}
        searchPlaceholder="Search promo code or promotion name..."
        onSearchChange={setSearch}
        activeFilterCount={statusFilter ? 1 : 0}
        onOpenFilter={() => {
          setDraftStatus(statusFilter);
          setFilterOpen(true);
        }}
        onRefresh={() => {
          setLoading(true);
          void fetchPromos();
        }}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Promotions"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setStatusFilter(draftStatus);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraftStatus(undefined);
          setStatusFilter(undefined);
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="Status">
            <Select
              allowClear
              value={draftStatus}
              onChange={setDraftStatus}
              placeholder="All statuses"
              options={[
                { label: "Active", value: "ACTIVE" },
                { label: "Inactive", value: "INACTIVE" },
                { label: "Expired", value: "EXPIRED" },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>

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
        title={`Send Promo Code Alert — ${alertTarget?.code ?? ""}`}
        onCancel={() => setAlertTarget(null)}
        onOk={() => alertForm.submit()}
        confirmLoading={saving}
        okText="Send Alert"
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
            <textarea
              rows={3}
              placeholder="Use promo code at checkout to claim your freight discount..."
              style={{
                width: "100%",
                padding: 8,
                borderRadius: 6,
                border: "1px solid #d9d9d9",
              }}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

export default PromotionsListView;
