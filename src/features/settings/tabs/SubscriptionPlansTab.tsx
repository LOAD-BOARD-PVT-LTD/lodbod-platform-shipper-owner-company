"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Button, Card, Modal, Select, Space, Table, Tag } from "antd";
import { useRouter } from "next/navigation";
import type { SubscriptionPlanDto } from "@/core/contracts/domain";
import { appMessage as message } from "@/core/theme/feedback";
import { normalizeSubscriptionPlan } from "@/features/billing-refunds/billingNormalizers";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";

export function SubscriptionPlansTab({ canUpdate }: { canUpdate: boolean }) {
  const router = useRouter();
  const [plans, setPlans] = useState<SubscriptionPlanDto[]>([]);
  const [allFeatures, setAllFeatures] = useState<Array<{ label: string; value: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [featureModalPlan, setFeatureModalPlan] = useState<SubscriptionPlanDto | null>(null);
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [planRes, featRes] = await Promise.all([
        bffProxy<unknown>("subscription/subscription-plans"),
        bffProxy<unknown>("subscription/plan-features"),
      ]);
      if (planRes.success && planRes.data) {
        setPlans(
          unwrapList<unknown>(planRes.data, ["plans", "items", "data"]).map(
            normalizeSubscriptionPlan
          )
        );
      }
      if (featRes.success && featRes.data) {
        const list = unwrapList<Record<string, unknown>>(featRes.data, [
          "features",
          "items",
          "data",
        ]);
        const options = new Map<string, string>();
        for (const item of list) {
          if (Array.isArray(item.features)) {
            for (const f of item.features) {
              if (typeof f === "string") options.set(f, f);
            }
          } else if (typeof item.featureDescription === "string") {
            options.set(item.featureDescription, item.featureDescription);
          } else if (typeof item.name === "string") {
            options.set(item.name, item.name);
          }
        }
        setAllFeatures(
          Array.from(options.entries()).map(([v, l]) => ({ label: l, value: v }))
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveFeatures = async () => {
    if (!featureModalPlan) return;
    setSaving(true);
    try {
      const res = await bffProxy(`subscription/plan-feature/${featureModalPlan.planId}`, {
        method: "PUT",
        body: { planId: featureModalPlan.planId, features: selectedFeatures },
      });
      if (res.success) {
        setPlans((prev) =>
          prev.map((p) =>
            p.planId === featureModalPlan.planId ? { ...p, features: selectedFeatures } : p
          )
        );
        message.success("Plan features updated.");
        setFeatureModalPlan(null);
      } else {
        message.error(res.error?.message ?? "Failed to update plan features.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Subscription Plans" style={{ borderRadius: 10 }}>
      <Table<SubscriptionPlanDto>
        rowKey="planId"
        loading={loading}
        dataSource={plans}
        pagination={false}
        scroll={{ x: 900 }}
        columns={[
          { title: "S.N", key: "sn", width: 65, render: (_, __, i) => i + 1 },
          { title: "Plan", dataIndex: "planName", key: "planName" },
          {
            title: "Feature",
            key: "features",
            render: (_, p) => (
              <Space wrap size={4}>
                {p.features.length > 0
                  ? p.features.map((f) => (
                      <Tag key={f} color="orange">
                        {f}
                      </Tag>
                    ))
                  : "No Features"}
              </Space>
            ),
          },
          {
            title: "Plan Prices",
            key: "prices",
            render: (_, p) =>
              p.planName.toLowerCase() === "basic"
                ? "-"
                : p.prices.map((pr) => `${pr.duration}: Rs. ${pr.price}`).join(" | "),
          },
          {
            title: "Action",
            key: "action",
            width: 240,
            render: (_, p) => (
              <Space size={4}>
                {canUpdate && (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => {
                      setSelectedFeatures(p.features);
                      setFeatureModalPlan(p);
                    }}
                  >
                    Update Feature
                  </Button>
                )}
                {canUpdate && p.planName.toLowerCase() !== "basic" && (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => router.push(`/subscription-plans/details/${p.planId}`)}
                  >
                    Update Plan Price
                  </Button>
                )}
              </Space>
            ),
          },
        ]}
      />

      <Modal
        open={Boolean(featureModalPlan)}
        title={`Update Features — ${featureModalPlan?.planName ?? ""}`}
        onCancel={() => setFeatureModalPlan(null)}
        onOk={() => void handleSaveFeatures()}
        confirmLoading={saving}
      >
        <Select
          mode="tags"
          style={{ width: "100%" }}
          value={selectedFeatures}
          onChange={setSelectedFeatures}
          options={allFeatures}
          placeholder="Select or add plan features"
        />
      </Modal>
    </Card>
  );
}

/* ─── 10. Cancellation Policy ────────────────────────────────────────────── */

