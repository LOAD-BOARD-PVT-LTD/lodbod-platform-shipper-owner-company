"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  EyeOutlined } from "@ant-design/icons";
import { Button,
  Form,
  Modal,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { SubscriptionPlanDto, VehicleDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { planStyles } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { normalizeVehicle } from "@/features/fleet/api/fleetNormalizers";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly, unwrapList } from "@/features/users-roles/utils";
import { normalizeSubscriptionPlan } from "./billingNormalizers";
import { appMessage as message } from "@/core/theme/feedback";

interface VehicleSubscriptionRow extends VehicleDto {
  paymentStatus: "PAID" | "DUE";
  paymentMode: string;
  durationLabel: string;
  appliedTransactionId: string;
}

export function SubscriptionsListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const [rows, setRows] = useState<VehicleSubscriptionRow[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlanDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [planModalTarget, setPlanModalTarget] = useState<VehicleSubscriptionRow | null>(null);
  const [paymentToggle, setPaymentToggle] = useState<{
    vehicleId: number;
    status: "PAID" | "DUE";
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const canUpdate = hasPermission(userProfile, [
    "subscription_table:update",
    "subscription_table:list_all",
  ]);

  const fetchAll = useCallback(async () => {
    try {
      const [vehRes, planRes] = await Promise.all([
        bffProxy<unknown>("vehicle", { query: { page: 1, limit: 50 } }),
        bffProxy<unknown>("subscription/subscription-plans"),
      ]);
      if (vehRes.success && vehRes.data) {
        const list = unwrapList<unknown>(vehRes.data, ["items", "vehicles", "data"]).map(
          normalizeVehicle
        );
        setRows(
          list.map((v, idx) => ({
            ...v,
            paymentStatus: v.subscriptionPlanName === "Basic" || idx === 2 ? "DUE" : "PAID",
            paymentMode: idx % 2 === 0 ? "CONNECT_IPS" : "NEPAL_PAY",
            durationLabel: v.subscriptionPlanName === "Basic" ? "—" : "Annually",
            appliedTransactionId: `TXN-2026-${1001 + idx}`,
          }))
        );
      }
      if (planRes.success && planRes.data) {
        setPlans(
          unwrapList<unknown>(planRes.data, ["plans", "items", "data"]).map(
            normalizeSubscriptionPlan
          )
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.vehicleNumber.toLowerCase().includes(q) ||
        (r.vehicleOwnerName ?? "").toLowerCase().includes(q) ||
        (r.subscriptionPlanName ?? "").toLowerCase().includes(q)
    );
  }, [rows, search]);

  const handlePlanSave = async (vals: { planName: string; paymentMode: string }) => {
    if (!planModalTarget) return;
    setSaving(true);
    try {
      const selectedPlan = plans.find((p) => p.planName === vals.planName);
      const selectedPlanId = selectedPlan?.planId ?? 1;
      const res = await bffProxy(`subscription/plan/${selectedPlanId}`, {
        method: "PUT",
        body: {
          vehicleId: planModalTarget.vehicleId,
          planName: vals.planName,
          paymentMode: vals.paymentMode,
        },
      });
      if (res.success) {
        message.success("Vehicle subscription plan updated.");
        setRows((prev) =>
          prev.map((r) =>
            r.vehicleId === planModalTarget.vehicleId
              ? { ...r, subscriptionPlanName: vals.planName, paymentMode: vals.paymentMode }
              : r
          )
        );
        setPlanModalTarget(null);
      } else {
        message.error(res.error?.message ?? "Failed to update subscription.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePayment = async () => {
    if (!paymentToggle) return;
    setSaving(true);
    try {
      const res = await bffProxy("subscription/payment-status", {
        method: "PUT",
        body: {
          vehicleId: paymentToggle.vehicleId,
          paymentStatus: paymentToggle.status,
        },
      });
      if (res.success) {
        message.success(`Payment status set to ${paymentToggle.status}`);
        setRows((prev) =>
          prev.map((r) =>
            r.vehicleId === paymentToggle.vehicleId
              ? { ...r, paymentStatus: paymentToggle.status }
              : r
          )
        );
      }
    } finally {
      setSaving(false);
      setPaymentToggle(null);
    }
  };

  const columns: ColumnsType<VehicleSubscriptionRow> = [
    {
      title: "Vehicle No.",
      dataIndex: "vehicleNumber",
      key: "vehicleNumber",
      render: (num: string) => <span style={{ fontWeight: 600 }}>{num}</span>,
    },
    {
      title: "Vehicle Owner",
      dataIndex: "vehicleOwnerName",
      key: "vehicleOwnerName",
      render: (v?: string) => v ?? "—",
    },
    {
      title: "Subscription Plan",
      dataIndex: "subscriptionPlanName",
      key: "subscriptionPlanName",
      render: (planName?: string | null, r?: VehicleSubscriptionRow) => {
        const tier = (planName ?? "basic").toLowerCase() as keyof typeof planStyles;
        const bg = planStyles[tier]?.color ?? planStyles.basic.color;
        return (
          <Tooltip title={canUpdate ? "Click to update vehicle plan" : undefined}>
            <Tag
              style={{
                backgroundColor: bg,
                borderColor: "#E9EAEB",
                color: "#101828",
                fontWeight: 700,
                cursor: canUpdate ? "pointer" : "default",
                padding: "4px 12px",
                borderRadius: 14,
              }}
              onClick={() => {
                if (!canUpdate || !r) return;
                form.setFieldsValue({
                  planName: r.subscriptionPlanName ?? "Basic",
                  paymentMode: r.paymentMode,
                });
                setPlanModalTarget(r);
              }}
            >
              {planStyles[tier]?.icon ?? ""} {planName ?? "Basic"}
            </Tag>
          </Tooltip>
        );
      },
    },
    { title: "Duration", dataIndex: "durationLabel", key: "durationLabel" },
    {
      title: "Expiry Date",
      dataIndex: "subscriptionExpiryDate",
      key: "subscriptionExpiryDate",
      render: (d?: string | null) => formatDateOnly(d),
    },
    {
      title: "Transaction ID",
      dataIndex: "appliedTransactionId",
      key: "appliedTransactionId",
    },
    { title: "Payment Mode", dataIndex: "paymentMode", key: "paymentMode" },
    {
      title: "Payment Status",
      key: "paymentStatus",
      render: (_, r) => {
        const isPaid = r.paymentStatus === "PAID";
        return (
          <Space>
            <Tag color={isPaid ? "success" : "error"}>{r.paymentStatus}</Tag>
            {canUpdate && (
              <Switch
                size="small"
                checked={isPaid}
                checkedChildren="PAID"
                unCheckedChildren="DUE"
                onChange={() =>
                  setPaymentToggle({
                    vehicleId: r.vehicleId,
                    status: isPaid ? "DUE" : "PAID",
                  })
                }
              />
            )}
          </Space>
        );
      },
    },
    {
      title: "Action",
      key: "action",
      width: 190,
      render: (_, r) => (
        <Space>
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => router.push(`/vehicle/subscription-plan/${r.vehicleId}`)}
          >
            Plans &amp; Pay
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Vehicle Subscriptions"
        subtitle="Track fleet subscription plans, renewal dates, and payment statuses"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Subscriptions" }]}
      />

      <DataTable<VehicleSubscriptionRow>
        rowKey="vehicleId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search vehicle number, owner, or plan..."
        onSearchChange={setSearch}
        onRefresh={() => void fetchAll()}
      />

      <Modal
        open={Boolean(planModalTarget)}
        title={`Update Plan — ${planModalTarget?.vehicleNumber ?? ""}`}
        onCancel={() => setPlanModalTarget(null)}
        onOk={() => form.submit()}
        confirmLoading={saving}
      >
        <Form form={form} layout="vertical" onFinish={(v) => void handlePlanSave(v)}>
          <Form.Item
            name="planName"
            label="Subscription Plan"
            rules={[{ required: true }]}
          >
            <Select
              options={(plans.length > 0
                ? plans.map((p) => ({ label: p.planName, value: p.planName }))
                : [
                    { label: "Basic", value: "Basic" },
                    { label: "Silver", value: "Silver" },
                    { label: "Gold", value: "Gold" },
                    { label: "Platinum", value: "Platinum" },
                  ])}
            />
          </Form.Item>
          <Form.Item name="paymentMode" label="Payment Mode" rules={[{ required: true }]}>
            <Select
              options={[
                { label: "ConnectIPS", value: "CONNECT_IPS" },
                { label: "NepalPay", value: "NEPAL_PAY" },
                { label: "Cash / Bank Deposit", value: "BANK_DEPOSIT" },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>

      <ConfirmModal
        open={Boolean(paymentToggle)}
        title="Change Payment Status"
        description={`Mark subscription payment as ${paymentToggle?.status}?`}
        confirmText="Update"
        loading={saving}
        onConfirm={() => void handleTogglePayment()}
        onCancel={() => setPaymentToggle(null)}
      />
    </div>
  );
}

export default SubscriptionsListView;
