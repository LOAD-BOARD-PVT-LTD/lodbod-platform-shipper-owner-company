"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Button, Card, Input, InputNumber, Space, Table, Tabs } from "antd";
import type { ColumnsType } from "antd/es/table";
import { appMessage as message } from "@/core/theme/feedback";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly, unwrapList } from "@/features/shared/utils/dataUtils";

function unwrapInnerObj(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return {};
  const obj = payload as Record<string, unknown>;
  if (obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)) {
    return obj.data as Record<string, unknown>;
  }
  return obj;
}

interface CancellationPolicyRow {
  policyId: number;
  userType: string;
  planName?: string;
  duration?: string;
  price?: number;
  timeBeforePickup: string;
  refundPercentage: number;
  updatedAt: string;
  isMinimumEligibleThreshold?: boolean;
}

function normalizeSubscriptionPolicies(raw: unknown): CancellationPolicyRow[] {
  const flatList = unwrapList<Record<string, unknown>>(raw, ["policies", "items", "data"]);
  if (flatList.length > 0) {
    return flatList.map((p, idx) => {
      const planPrice =
        p.planPrice && typeof p.planPrice === "object"
          ? (p.planPrice as Record<string, unknown>)
          : {};
      const planObj =
        planPrice.plan && typeof planPrice.plan === "object"
          ? (planPrice.plan as Record<string, unknown>)
          : {};
      const rawPlanName = String(
        p.planName ?? planObj.planName ?? planObj.planCode ?? "Silver"
      );
      const rawDuration = String(
        p.duration ?? planPrice.duration ?? "Monthly"
      );
      return {
        policyId: Number(p.policyId ?? p.id ?? idx + 1),
        userType: String(p.userType ?? "VEHICLE_OWNER"),
        planName: rawPlanName.charAt(0).toUpperCase() + rawPlanName.slice(1).toLowerCase(),
        duration: rawDuration.charAt(0).toUpperCase() + rawDuration.slice(1).toLowerCase(),
        price: Number(p.price ?? planPrice.price ?? 0),
        timeBeforePickup: String(p.timeBeforeExpiry ?? p.timeBeforePickup ?? "24:00"),
        refundPercentage: Number(p.refundPercentage ?? 80),
        updatedAt: String(p.updated_at ?? p.updatedAt ?? ""),
        isMinimumEligibleThreshold: Boolean(p.isMinimumEligibleThreshold ?? false),
      };
    });
  }

  // Handle plan-keyed object response: { SILVER: { monthly: [...], quarterly: [...], annually: [...] } }
  const container = unwrapInnerObj(raw);
  const rows: CancellationPolicyRow[] = [];
  for (const [planKey, durationsVal] of Object.entries(container)) {
    if (!durationsVal || typeof durationsVal !== "object" || Array.isArray(durationsVal)) {
      continue;
    }
    for (const [durKey, arrVal] of Object.entries(durationsVal as Record<string, unknown>)) {
      if (!Array.isArray(arrVal)) continue;
      for (const item of arrVal) {
        if (!item || typeof item !== "object") continue;
        const p = item as Record<string, unknown>;
        const planPrice =
          p.planPrice && typeof p.planPrice === "object"
            ? (p.planPrice as Record<string, unknown>)
            : {};
        const planObj =
          planPrice.plan && typeof planPrice.plan === "object"
            ? (planPrice.plan as Record<string, unknown>)
            : {};
        const rawPlanName = String(planObj.planName ?? planKey);
        const rawDuration = String(planPrice.duration ?? durKey);
        rows.push({
          policyId: Number(p.policyId ?? p.id ?? rows.length + 1),
          userType: String(p.userType ?? "VEHICLE_OWNER"),
          planName: rawPlanName.charAt(0).toUpperCase() + rawPlanName.slice(1).toLowerCase(),
          duration: rawDuration.charAt(0).toUpperCase() + rawDuration.slice(1).toLowerCase(),
          price: Number(planPrice.price ?? p.price ?? 0),
          timeBeforePickup: String(p.timeBeforeExpiry ?? p.timeBeforePickup ?? "0"),
          refundPercentage: Number(p.refundPercentage ?? 0),
          updatedAt: String(p.updated_at ?? p.updatedAt ?? ""),
          isMinimumEligibleThreshold: Boolean(p.isMinimumEligibleThreshold ?? false),
        });
      }
    }
  }
  return rows;
}

export function CancellationPolicyTab({ canUpdate }: { canUpdate: boolean }) {
  const [policyTypeTab, setPolicyTypeTab] = useState("transaction");
  const [userTypeTab, setUserTypeTab] = useState("VEHICLE_OWNER");
  const [txPolicies, setTxPolicies] = useState<CancellationPolicyRow[]>([]);
  const [subPolicies, setSubPolicies] = useState<CancellationPolicyRow[]>([]);
  const [coolingPeriods, setCoolingPeriods] = useState<
    Array<{ id: number; userType: string; coolingHours: number }>
  >([]);
  const [coolingHoursDraft, setCoolingHoursDraft] = useState<Record<string, number>>({});
  const [edits, setEdits] = useState<
    Record<number, { timeBeforePickup?: string; refundPercentage?: number }>
  >({});
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [txRes, subRes, coolRes] = await Promise.all([
        bffProxy<unknown>("order/transaction-policy"),
        bffProxy<unknown>("subscription/subscription-policy"),
        bffProxy<unknown>("users/cooling-period"),
      ]);
      if (txRes.success && txRes.data) {
        const list = unwrapList<Record<string, unknown>>(txRes.data, ["policies", "items", "data"]);
        setTxPolicies(
          list.map((p, idx) => ({
            policyId: Number(p.policyId ?? p.id ?? idx + 1),
            userType: String(p.userType ?? "VEHICLE_OWNER"),
            timeBeforePickup: String(p.timeBeforePickup ?? "12:00").slice(0, 5),
            refundPercentage: Number(p.refundPercentage ?? 85),
            updatedAt: String(p.updated_at ?? p.updatedAt ?? ""),
          }))
        );
      }
      if (subRes.success && subRes.data) {
        setSubPolicies(normalizeSubscriptionPolicies(subRes.data));
      }
      if (coolRes.success && coolRes.data) {
        const list = unwrapList<Record<string, unknown>>(coolRes.data, ["items", "data"]);
        const mapped = list.map((c, idx) => ({
          id: Number(c.coolingPeriodId ?? c.id ?? idx + 1),
          userType: String(c.userRole ?? c.userType ?? "VEHICLE_OWNER"),
          coolingHours: Number(c.coolingHours ?? c.value ?? 24),
        }));
        setCoolingPeriods(mapped);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const matchedCooling = coolingPeriods.find((c) => c.userType === userTypeTab);
  const coolingHours =
    coolingHoursDraft[userTypeTab] ?? matchedCooling?.coolingHours ?? 24;

  const saveTxPolicy = async (row: CancellationPolicyRow) => {
    const patch = edits[row.policyId] ?? {};
    const res = await bffProxy(`order/transaction-policy/${row.policyId}`, {
      method: "PUT",
      body: {
        timeBeforePickup: patch.timeBeforePickup ?? row.timeBeforePickup,
        refundPercentage: patch.refundPercentage ?? row.refundPercentage,
      },
    });
    if (res.success) {
      message.success("Transaction policy updated.");
      await load();
    } else {
      message.error(res.error?.message ?? "Failed to update transaction policy.");
    }
  };

  const saveSubPolicy = async (row: CancellationPolicyRow) => {
    const patch = edits[row.policyId] ?? {};
    const res = await bffProxy(`subscription/subscription-policy/${row.policyId}`, {
      method: "PUT",
      body: {
        timeBeforeExpiry: patch.timeBeforePickup ?? row.timeBeforePickup,
        refundPercentage: patch.refundPercentage ?? row.refundPercentage,
      },
    });
    if (res.success) {
      message.success("Subscription cancellation policy updated.");
      await load();
    } else {
      message.error(res.error?.message ?? "Failed to update subscription policy.");
    }
  };

  const saveCooling = async () => {
    const matched = coolingPeriods.find((c) => c.userType === userTypeTab);
    const id = matched?.id ?? 1;
    const res = await bffProxy(`users/cooling-period/${id}`, {
      method: "PUT",
      body: { coolingHours, value: coolingHours },
    });
    if (res.success) {
      message.success("Cooling period updated successfully.");
      await load();
    } else {
      message.error(res.error?.message ?? "Failed to update cooling period.");
    }
  };

  const filteredTx = txPolicies.filter((p) => p.userType === userTypeTab);

  const txPolicyColumns: ColumnsType<CancellationPolicyRow> = [
    { title: "S.N.", key: "sn", width: 65, render: (_, __, idx) => idx + 1 },
    { title: "User Type", dataIndex: "userType", key: "userType" },
    {
      title: "Time Before Pickup (HH:mm)",
      key: "timeBeforePickup",
      render: (_, r) => (
        <Input
          style={{ width: 110 }}
          disabled={!canUpdate}
          value={edits[r.policyId]?.timeBeforePickup ?? r.timeBeforePickup}
          onChange={(e) =>
            setEdits((prev) => ({
              ...prev,
              [r.policyId]: { ...prev[r.policyId], timeBeforePickup: e.target.value },
            }))
          }
        />
      ),
    },
    {
      title: "Refund Percentage",
      key: "refundPercentage",
      render: (_, r) => (
        <InputNumber
          min={0}
          max={100}
          disabled={!canUpdate}
          addonAfter="%"
          value={edits[r.policyId]?.refundPercentage ?? r.refundPercentage}
          onChange={(v) =>
            setEdits((prev) => ({
              ...prev,
              [r.policyId]: { ...prev[r.policyId], refundPercentage: Number(v ?? 0) },
            }))
          }
        />
      ),
    },
    {
      title: "Last Updated",
      dataIndex: "updatedAt",
      key: "updatedAt",
      render: (d: string) => formatDateOnly(d),
    },
    {
      title: "Actions",
      key: "actions",
      width: 100,
      render: (_, r) =>
        canUpdate ? (
          <Button type="primary" size="small" onClick={() => void saveTxPolicy(r)}>
            Save
          </Button>
        ) : (
          "—"
        ),
    },
  ];

  const subPolicyColumns: ColumnsType<CancellationPolicyRow> = [
    { title: "S.N.", key: "sn", width: 65, render: (_, __, idx) => idx + 1 },
    {
      title: "Plan Name",
      dataIndex: "planName",
      key: "planName",
      render: (v?: string) => v || "—",
    },
    {
      title: "Duration",
      dataIndex: "duration",
      key: "duration",
      render: (v?: string) => v || "—",
    },
    {
      title: "Price",
      dataIndex: "price",
      key: "price",
      render: (v?: number) => (v !== undefined && v > 0 ? `NPR ${v.toLocaleString()}` : "—"),
    },
    {
      title: "Time Before Expiry",
      key: "timeBeforeExpiry",
      render: (_, r) => (
        <Input
          style={{ width: 110 }}
          disabled={!canUpdate}
          value={edits[r.policyId]?.timeBeforePickup ?? r.timeBeforePickup}
          onChange={(e) =>
            setEdits((prev) => ({
              ...prev,
              [r.policyId]: { ...prev[r.policyId], timeBeforePickup: e.target.value },
            }))
          }
        />
      ),
    },
    {
      title: "Refund Percentage",
      key: "refundPercentage",
      render: (_, r) =>
        r.isMinimumEligibleThreshold ? (
          <span>Minimum Eligible Threshold</span>
        ) : (
          <InputNumber
            min={0}
            max={100}
            disabled={!canUpdate}
            addonAfter="%"
            value={edits[r.policyId]?.refundPercentage ?? r.refundPercentage}
            onChange={(v) =>
              setEdits((prev) => ({
                ...prev,
                [r.policyId]: { ...prev[r.policyId], refundPercentage: Number(v ?? 0) },
              }))
            }
          />
        ),
    },
    {
      title: "Last Updated",
      dataIndex: "updatedAt",
      key: "updatedAt",
      render: (d: string) => formatDateOnly(d),
    },
    {
      title: "Actions",
      key: "actions",
      width: 100,
      render: (_, r) =>
        canUpdate ? (
          <Button type="primary" size="small" onClick={() => void saveSubPolicy(r)}>
            Save
          </Button>
        ) : (
          "—"
        ),
    },
  ];

  return (
    <Card title="Cancellation Policy" style={{ borderRadius: 10 }}>
      <Tabs
        activeKey={policyTypeTab}
        onChange={setPolicyTypeTab}
        items={[
          {
            key: "transaction",
            label: "Transaction Cancellation Policy",
            children: (
              <Space direction="vertical" size={16} style={{ width: "100%" }}>
                <Tabs
                  size="small"
                  activeKey={userTypeTab}
                  onChange={setUserTypeTab}
                  items={[
                    { key: "VEHICLE_OWNER", label: "Vehicle Owner" },
                    { key: "SHIPPER", label: "Shipper" },
                  ]}
                />
                <Card size="small" style={{ backgroundColor: "#F8FAFC" }}>
                  <Space wrap>
                    <span>Cooling Period (Hours):</span>
                    <InputNumber
                      min={1}
                      max={720}
                      disabled={!canUpdate}
                      value={coolingHours}
                      onChange={(v) =>
                        setCoolingHoursDraft((prev) => ({
                          ...prev,
                          [userTypeTab]: Number(v ?? 24),
                        }))
                      }
                    />
                    {canUpdate && (
                      <Button type="primary" size="small" onClick={() => void saveCooling()}>
                        Save Cooling Period
                      </Button>
                    )}
                  </Space>
                </Card>
                <Table<CancellationPolicyRow>
                  rowKey="policyId"
                  loading={loading}
                  pagination={false}
                  scroll={{ x: 800 }}
                  dataSource={filteredTx.length > 0 ? filteredTx : txPolicies}
                  columns={txPolicyColumns}
                />
              </Space>
            ),
          },
          {
            key: "subscription",
            label: "Subscription Cancellation Policy",
            children: (
              <Table<CancellationPolicyRow>
                rowKey="policyId"
                loading={loading}
                pagination={false}
                scroll={{ x: 960 }}
                dataSource={subPolicies}
                columns={subPolicyColumns}
              />
            ),
          },
        ]}
      />
    </Card>
  );
}

/* ─── 11. Payment Commission ─────────────────────────────────────────────── */

