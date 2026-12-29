"use client";

import React, { useEffect, useState } from "react";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Space, Tag } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly } from "@/features/shared/utils/dataUtils";
import { normalizePromotion, type NormalizedPromotion } from "./promotionUtils";

export function PromotionDetailView({ promoId }: { promoId: string }) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canUpdate = hasPermission(userProfile, "promotion_code:update");
  const [promo, setPromo] = useState<NormalizedPromotion | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await bffProxy<unknown>(`promotion/promo-code/${promoId}`);
        if (res.success && res.data) {
          setPromo(normalizePromotion(res.data));
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [promoId]);

  return (
    <div>
      <PageHeader
        title={promo?.title ?? `Promotion #${promoId}`}
        subtitle={promo ? `Code: ${promo.code}` : undefined}
        showBack
        backHref="/promotions"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Promotions", href: "/promotions" },
          { title: promo?.code ?? `#${promoId}` },
        ]}
        extra={
          canUpdate && (
            <Button
              type="primary"
              icon={<EditOutlined />}
              onClick={() => router.push(`/promotion/update/${promoId}`)}
            >
              Edit Promotion
            </Button>
          )
        }
      />

      <Card loading={loading} style={{ borderRadius: 10, maxWidth: 820 }}>
        {promo && (
          <Descriptions bordered column={{ xs: 1, sm: 2 }}>
            <Descriptions.Item label="Promo Code">
              <Tag color="orange">{promo.code}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Title">{promo.title}</Descriptions.Item>
            <Descriptions.Item label="Discount Type">{promo.discountType}</Descriptions.Item>
            <Descriptions.Item label="Discount Value">
              {promo.discountType === "PERCENTAGE"
                ? `${promo.discountValue}%`
                : `NPR ${promo.discountValue.toLocaleString()}`}
            </Descriptions.Item>
            <Descriptions.Item label="Max Discount">
              {promo.maxDiscount ? `NPR ${promo.maxDiscount.toLocaleString()}` : "Unlimited"}
            </Descriptions.Item>
            <Descriptions.Item label="Min Order Amount">
              {promo.minOrderAmount ? `NPR ${promo.minOrderAmount.toLocaleString()}` : "None"}
            </Descriptions.Item>
            <Descriptions.Item label="Valid From">
              {formatDateOnly(promo.validFrom)}
            </Descriptions.Item>
            <Descriptions.Item label="Valid To">
              {formatDateOnly(promo.validTo)}
            </Descriptions.Item>
            <Descriptions.Item label="Usage Limit Type">
              {promo.usageLimitType.toUpperCase()}
            </Descriptions.Item>
            <Descriptions.Item label="Usage">
              {promo.usedCount} / {promo.perUserLimit ?? promo.usageLimit ?? "∞"}
            </Descriptions.Item>
            <Descriptions.Item label="Applied To">
              <Space wrap size={4}>
                {promo.appliedTo.length > 0
                  ? promo.appliedTo.map((item) => <Tag key={item}>{item}</Tag>)
                  : "—"}
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label="Alert Channels">
              <Space wrap size={4}>
                {promo.notifyThrow.length > 0
                  ? promo.notifyThrow.map((ch) => <Tag key={ch}>{ch}</Tag>)
                  : "—"}
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label="Status">
              <StatusTag status={promo.status} />
            </Descriptions.Item>
          </Descriptions>
        )}
      </Card>
    </div>
  );
}

export default PromotionDetailView;
