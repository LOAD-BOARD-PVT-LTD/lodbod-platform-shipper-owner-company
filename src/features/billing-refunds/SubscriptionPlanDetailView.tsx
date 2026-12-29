"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Divider, InputNumber, Space, Switch, Table, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import { hasPermission } from "@/core/auth/rbac";
import type { SubscriptionPlanDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { normalizeSubscriptionPlan } from "./billingNormalizers";
import { appMessage as message } from "@/core/theme/feedback";

type PriceRow = SubscriptionPlanDto["prices"][number] & { isRefundable?: boolean };

export function SubscriptionPlanDetailView({ planId }: { planId: string }) {
  const userProfile = useAppStore((s) => s.userProfile);
  const canUpdate = hasPermission(userProfile, ["subscription_plan:update", "subscription_table:list_all"]);
  const [plan, setPlan] = useState<SubscriptionPlanDto | null>(null);
  const [edits, setEdits] = useState<Record<number, Partial<PriceRow>>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await bffProxy<unknown>("subscription/subscription-plans");
        if (res.success && res.data) {
          const plans = unwrapList<unknown>(res.data, ["plans", "items", "data"]).map(
            normalizeSubscriptionPlan
          );
          const found =
            plans.find((p) => String(p.planId) === String(planId)) ?? plans[0] ?? null;
          setPlan(found);
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [planId]);

  const updateField = (
    planPriceId: number,
    field: keyof PriceRow,
    value: number | boolean
  ) => {
    setEdits((prev) => ({
      ...prev,
      [planPriceId]: { ...prev[planPriceId], [field]: value },
    }));
  };

  const handleSavePrice = async (row: PriceRow) => {
    const patch = edits[row.planPriceId];
    if (!patch) return;
    setSavingId(row.planPriceId);
    try {
      const res = await bffProxy(`subscription/plan-price/${row.planPriceId}`, {
        method: "PUT",
        body: { ...row, ...patch },
      });
      if (res.success) {
        setPlan((prev) =>
          prev
            ? {
                ...prev,
                prices: prev.prices.map((p) =>
                  p.planPriceId === row.planPriceId ? { ...p, ...patch } : p
                ),
              }
            : prev
        );
        setEdits((prev) => {
          const copy = { ...prev };
          delete copy[row.planPriceId];
          return copy;
        });
        message.success("Plan pricing and VAT updated.");
      } else {
        message.error(res.error?.message ?? "Failed to update pricing.");
      }
    } finally {
      setSavingId(null);
    }
  };

  const priceColumns: ColumnsType<PriceRow> = [
    {
      title: "S.N.",
      key: "sn",
      width: 65,
      render: (_, __, idx) => idx + 1,
    },
    { title: "Duration", dataIndex: "duration", key: "duration" },
    {
      title: "Price (NPR)",
      key: "price",
      render: (_, r) => (
        <InputNumber
          min={0}
          value={edits[r.planPriceId]?.price ?? r.price}
          disabled={!canUpdate}
          onChange={(val) => updateField(r.planPriceId, "price", Number(val ?? 0))}
        />
      ),
    },
    {
      title: "VAT Rate (%)",
      key: "VATRate",
      render: (_, r) => (
        <InputNumber
          min={0}
          max={100}
          value={edits[r.planPriceId]?.VATRate ?? r.VATRate}
          disabled={!canUpdate}
          onChange={(val) => updateField(r.planPriceId, "VATRate", Number(val ?? 0))}
        />
      ),
    },
    {
      title: "Grace Period (Days)",
      key: "gracePeriod",
      render: (_, r) => (
        <InputNumber
          min={0}
          max={365}
          value={edits[r.planPriceId]?.gracePeriod ?? r.gracePeriod}
          disabled={!canUpdate}
          onChange={(val) => updateField(r.planPriceId, "gracePeriod", Number(val ?? 0))}
        />
      ),
    },
    {
      title: "Taxable",
      key: "taxable",
      render: (_, r) => (
        <Switch
          checked={edits[r.planPriceId]?.taxable ?? r.taxable}
          disabled={!canUpdate}
          onChange={(val) => updateField(r.planPriceId, "taxable", val)}
        />
      ),
    },
    {
      title: "Action",
      key: "action",
      render: (_, r) => (
        <Button
          type="primary"
          size="small"
          disabled={!canUpdate || !edits[r.planPriceId]}
          loading={savingId === r.planPriceId}
          onClick={() => void handleSavePrice(r)}
        >
          Save
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={`Subscription Plan: ${plan?.planName ?? `#${planId}`}`}
        subtitle={plan?.description ?? "Manage duration pricing, VAT rate, and grace periods"}
        showBack
        backHref="/settings?tab=subscription"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Settings", href: "/settings?tab=subscription" },
          { title: plan?.planName ?? `Plan #${planId}` },
        ]}
        extra={plan && <Tag color="orange">{plan.tier.toUpperCase()}</Tag>}
      />

      <Card loading={loading} title="Plan Pricing Matrix" style={{ borderRadius: 10 }}>
        <Table<PriceRow>
          rowKey="planPriceId"
          columns={priceColumns}
          dataSource={plan?.prices ?? []}
          pagination={false}
        />

        <Divider />
        <Space direction="vertical" size={6}>
          <strong>Included Features:</strong>
          <Space wrap>
            {(plan?.features ?? []).map((f) => (
              <Tag key={f} color="green">
                {f}
              </Tag>
            ))}
          </Space>
        </Space>
      </Card>
    </div>
  );
}

export default SubscriptionPlanDetailView;
