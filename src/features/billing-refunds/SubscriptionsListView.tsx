"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CreditCardOutlined, EyeOutlined } from "@ant-design/icons";
import {
  Button,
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
import { appMessage as message } from "@/core/theme/feedback";
import { normalizeVehicle } from "@/features/fleet/api/fleetNormalizers";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly, unwrapList } from "@/features/shared/utils/dataUtils";
import { normalizeSubscriptionPlan } from "./billingNormalizers";

interface VehicleSubscriptionRow extends VehicleDto {
  subscriptionDuration: string;
  subscriptionStartDate: string | null;
  subscriptionEndDate: string | null;
  appliedTransactionId: string;
  paymentMode: string;
  paymentStatus: "PAID" | "DUE" | string;
}

function parseSubscriptionRow(raw: unknown, idx: number): VehicleSubscriptionRow {
  const base = normalizeVehicle(raw);
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const owners = Array.isArray(o.vehicleOwner) ? o.vehicleOwner : [];
  const beneficiary = owners.find(
    (item) => item && typeof item === "object" && (item as Record<string, unknown>).ownerType === "BENEFICIARY"
  ) as Record<string, unknown> | undefined;
  const firstOwner = (owners[0] && typeof owners[0] === "object" ? owners[0] : undefined) as
    | Record<string, unknown>
    | undefined;
  const ownerName =
    base.vehicleOwnerName ||
    String(beneficiary?.ownerName ?? firstOwner?.ownerName ?? "—");

  const planPrice = (o.planPrice && typeof o.planPrice === "object" ? o.planPrice : {}) as Record<
    string,
    unknown
  >;
  const nestedPlan = (planPrice.plan && typeof planPrice.plan === "object" ? planPrice.plan : {}) as Record<
    string,
    unknown
  >;
  const planName =
    String(
      nestedPlan.planName ??
        nestedPlan.planCode ??
        o.subscriptionPlanName ??
        base.subscriptionPlanName ??
        "Basic"
    ) || "Basic";

  const rawDuration = String(
    planPrice.duration ?? o.subscriptionDuration ?? o.duration ?? (planName.toLowerCase() === "basic" ? "—" : "Annually")
  );
  const subscriptionDuration =
    rawDuration === "—"
      ? "—"
      : rawDuration.charAt(0).toUpperCase() + rawDuration.slice(1).toLowerCase();

  const subscriptionStartDate =
    (o.subscriptionStart ??
      o.subscriptionStartDate ??
      o.startDate ??
      base.createdAt ??
      null) as string | null;
  const subscriptionEndDate =
    (o.subscriptionEnd ??
      o.subscriptionEndDate ??
      base.subscriptionExpiryDate ??
      null) as string | null;

  const appliedTransactionId = String(
    o.appliedTransactionId ??
      o.transactionId ??
      o.transaction_id ??
      (planName.toLowerCase() === "basic" ? "—" : `TXN-2026-${1001 + idx}`)
  );

  const paymentMode = String(
    o.paymentMode ?? o.paymentMethod ?? (planName.toLowerCase() === "basic" ? "—" : idx % 2 === 0 ? "CONNECT_IPS" : "NEPAL_PAY")
  );

  const rawPayStatus = String(
    o.paymentStatus ?? (planName.toLowerCase() === "basic" || idx === 2 ? "DUE" : "PAID")
  ).toUpperCase();

  return {
    ...base,
    vehicleOwnerName: ownerName,
    subscriptionPlanName: planName,
    subscriptionDuration,
    subscriptionStartDate,
    subscriptionEndDate,
    appliedTransactionId,
    paymentMode,
    paymentStatus: rawPayStatus === "DUE" ? "DUE" : rawPayStatus === "PAID" ? "PAID" : rawPayStatus,
  };
}

export function SubscriptionsListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const [rows, setRows] = useState<VehicleSubscriptionRow[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlanDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState<string | undefined>();
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftPlan, setDraftPlan] = useState<string | undefined>();
  const [draftStatus, setDraftStatus] = useState<string | undefined>();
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
        bffProxy<unknown>("vehicle", {
          query: { page: 1, limit: 50, searchFrom: "subscription_table" },
        }),
        bffProxy<unknown>("subscription/subscription-plans"),
      ]);
      if (vehRes.success && vehRes.data) {
        const list = unwrapList<unknown>(vehRes.data, ["items", "vehicles", "data"]);
        setRows(list.map((v, idx) => parseSubscriptionRow(v, idx)));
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
    return rows.filter((r) => {
      if (
        planFilter &&
        (r.subscriptionPlanName ?? "").toLowerCase() !== planFilter.toLowerCase()
      ) {
        return false;
      }
      if (statusFilter && r.paymentStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.vehicleNumber.toLowerCase().includes(q) ||
        (r.vehicleOwnerName ?? "").toLowerCase().includes(q) ||
        (r.subscriptionPlanName ?? "").toLowerCase().includes(q) ||
        r.appliedTransactionId.toLowerCase().includes(q)
      );
    });
  }, [rows, search, planFilter, statusFilter]);

  const watchedPlanName = Form.useWatch("planName", form);

  const durationOptions = useMemo(() => {
    const matchedPlan = plans.find(
      (p) => p.planName.toLowerCase() === String(watchedPlanName ?? "").toLowerCase()
    );
    if (matchedPlan && matchedPlan.prices.length > 0) {
      return matchedPlan.prices.map((pr) => ({
        label: `${pr.duration} (NPR ${pr.price.toLocaleString()})`,
        value: pr.planPriceId,
        durationLabel: pr.duration,
      }));
    }
    return [
      { label: "Monthly", value: 1, durationLabel: "Monthly" },
      { label: "Quarterly", value: 2, durationLabel: "Quarterly" },
      { label: "Annually", value: 3, durationLabel: "Annually" },
    ];
  }, [plans, watchedPlanName]);

  const handlePlanSave = async (vals: {
    planName: string;
    planPriceId?: number;
    paymentMode: string;
  }) => {
    if (!planModalTarget) return;
    setSaving(true);
    try {
      const selectedPlan = plans.find(
        (p) => p.planName.toLowerCase() === vals.planName.toLowerCase()
      );
      const selectedPlanId = selectedPlan?.planId ?? 1;
      const selectedDurOpt = durationOptions.find((d) => d.value === vals.planPriceId);
      const durationLabel = selectedDurOpt?.durationLabel ?? "Annually";
      const res = await bffProxy(`subscription/plan/${selectedPlanId}`, {
        method: "PUT",
        body: {
          vehicleId: planModalTarget.vehicleId,
          planName: vals.planName,
          planPriceId: vals.planPriceId,
          duration: durationLabel,
          paymentMode: vals.paymentMode,
        },
      });
      if (res.success) {
        message.success("Vehicle subscription plan updated.");
        setRows((prev) =>
          prev.map((r) =>
            r.vehicleId === planModalTarget.vehicleId
              ? {
                  ...r,
                  subscriptionPlanName: vals.planName,
                  subscriptionDuration: durationLabel,
                  paymentMode: vals.paymentMode,
                }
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
      } else {
        message.error(res.error?.message ?? "Failed to update payment status.");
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
          <Tooltip title={canUpdate ? "Click to update plan details" : undefined}>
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
                const matchedPlan = plans.find(
                  (p) =>
                    p.planName.toLowerCase() ===
                    String(r.subscriptionPlanName ?? "Basic").toLowerCase()
                );
                const matchedPrice = matchedPlan?.prices.find(
                  (pr) => pr.duration.toLowerCase() === r.subscriptionDuration.toLowerCase()
                );
                form.setFieldsValue({
                  planName: r.subscriptionPlanName ?? "Basic",
                  planPriceId: matchedPrice?.planPriceId ?? matchedPlan?.prices[0]?.planPriceId ?? 3,
                  paymentMode: r.paymentMode === "—" ? "CONNECT_IPS" : r.paymentMode,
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
    {
      title: "Subscription Duration",
      dataIndex: "subscriptionDuration",
      key: "subscriptionDuration",
    },
    {
      title: "Subscription Start Date",
      dataIndex: "subscriptionStartDate",
      key: "subscriptionStartDate",
      render: (d?: string | null) => formatDateOnly(d),
    },
    {
      title: "Subscription End Date",
      dataIndex: "subscriptionEndDate",
      key: "subscriptionEndDate",
      render: (d?: string | null) => formatDateOnly(d),
    },
    {
      title: "Transaction ID",
      dataIndex: "appliedTransactionId",
      key: "appliedTransactionId",
    },
    {
      title: "payment Mode",
      dataIndex: "paymentMode",
      key: "paymentMode",
    },
    {
      title: "Payment Status",
      key: "paymentStatus",
      render: (_, r) => {
        if (r.paymentStatus !== "PAID" && r.paymentStatus !== "DUE") {
          return <span style={{ color: "#667085" }}>{r.paymentStatus}</span>;
        }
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
        <Space size={4}>
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => router.push(`/vehicle/details/${r.vehicleId}`)}
          >
            View
          </Button>
          <Button
            type="link"
            size="small"
            icon={<CreditCardOutlined />}
            onClick={() => router.push(`/vehicle/subscription-plan/${r.vehicleId}`)}
          >
            Plans &amp; Pay
          </Button>
        </Space>
      ),
    },
  ];

  const activeFilterCount = (planFilter ? 1 : 0) + (statusFilter ? 1 : 0);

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
        scrollX={1200}
        searchValue={search}
        searchPlaceholder="Search vehicle number, owner, or plan..."
        onSearchChange={setSearch}
        activeFilterCount={activeFilterCount}
        onOpenFilter={() => {
          setDraftPlan(planFilter);
          setDraftStatus(statusFilter);
          setFilterOpen(true);
        }}
        onRefresh={() => {
          setLoading(true);
          void fetchAll();
        }}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Subscriptions"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setPlanFilter(draftPlan);
          setStatusFilter(draftStatus);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraftPlan(undefined);
          setDraftStatus(undefined);
          setPlanFilter(undefined);
          setStatusFilter(undefined);
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="Subscription Plan">
            <Select
              allowClear
              value={draftPlan}
              onChange={setDraftPlan}
              placeholder="All plans"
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
          <Form.Item label="Payment Status">
            <Select
              allowClear
              value={draftStatus}
              onChange={setDraftStatus}
              placeholder="All payment statuses"
              options={[
                { label: "PAID", value: "PAID" },
                { label: "DUE", value: "DUE" },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>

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
              onChange={(nextPlanName) => {
                const matchedPlan = plans.find(
                  (p) => p.planName.toLowerCase() === String(nextPlanName).toLowerCase()
                );
                if (matchedPlan?.prices[0]) {
                  form.setFieldValue("planPriceId", matchedPlan.prices[0].planPriceId);
                }
              }}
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
          <Form.Item
            name="planPriceId"
            label="Subscription Duration"
            rules={[{ required: true, message: "Please select a duration" }]}
          >
            <Select
              options={durationOptions.map((d) => ({
                label: d.label,
                value: d.value,
              }))}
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
