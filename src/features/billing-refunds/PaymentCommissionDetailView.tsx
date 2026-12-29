"use client";

import React, { useEffect, useState } from "react";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Tag } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { normalizePaymentPartner } from "./billingNormalizers";

export interface PaymentPartnerConfig {
  paymentPartnerId: number;
  partnerName: string;
  partnerType: string;
  merchantId: string;
  commissionType: "PERCENTAGE" | "FLAT";
  commissionValue: number;
  applicationOn: string;
  remark: string;
  status: boolean;
}

export const DEFAULT_PAYMENT_PARTNERS: PaymentPartnerConfig[] = [
  {
    paymentPartnerId: 1,
    partnerName: "Connect IPS",
    partnerType: "BANK_GATEWAY",
    merchantId: "CIPS-LODBOD-881",
    commissionType: "PERCENTAGE",
    commissionValue: 1.5,
    applicationOn: "2026-01-01",
    remark: "NCHL ConnectIPS direct bank settlement",
    status: true,
  },
  {
    paymentPartnerId: 2,
    partnerName: "Nepal Pay",
    partnerType: "QR_AND_GATEWAY",
    merchantId: "NPAY-LODBOD-402",
    commissionType: "PERCENTAGE",
    commissionValue: 2.0,
    applicationOn: "2026-01-15",
    remark: "NepalPay QR and mobile wallet checkout",
    status: true,
  },
];

export function PaymentCommissionDetailView({ partnerId }: { partnerId: string }) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canEdit = hasPermission(userProfile, "payment_commission:update");
  const [partner, setPartner] = useState<PaymentPartnerConfig | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await bffProxy<unknown>("payment/payment-partners");
        const list = unwrapList<unknown>(res.data, ["items", "partners", "data"]).map(
          normalizePaymentPartner
        );
        const matched = list.find(
          (p) => String(p.paymentPartnerId) === String(partnerId)
        );
        if (res.success && matched) {
          setPartner(matched);
        } else {
          const fallback =
            DEFAULT_PAYMENT_PARTNERS.find(
              (p) => String(p.paymentPartnerId) === String(partnerId)
            ) ?? DEFAULT_PAYMENT_PARTNERS[0];
          setPartner(fallback);
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [partnerId]);

  return (
    <div>
      <PageHeader
        title={`Payment Partner: ${partner?.partnerName ?? `#${partnerId}`}`}
        subtitle="Commission rules and merchant settlement details"
        showBack
        backHref="/settings?tab=paymentCommission"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Settings", href: "/settings?tab=paymentCommission" },
          { title: partner?.partnerName ?? `#${partnerId}` },
        ]}
        extra={
          canEdit && (
            <Button
              type="primary"
              icon={<EditOutlined />}
              onClick={() => router.push(`/payment-commission/edit/${partnerId}`)}
            >
              Edit Commission
            </Button>
          )
        }
      />

      <Card loading={loading} style={{ borderRadius: 10, maxWidth: 820 }}>
        {partner && (
          <Descriptions bordered column={{ xs: 1, sm: 2 }}>
            <Descriptions.Item label="Partner Name">{partner.partnerName}</Descriptions.Item>
            <Descriptions.Item label="Partner Type">
              <Tag color="blue">{partner.partnerType}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Merchant ID">{partner.merchantId}</Descriptions.Item>
            <Descriptions.Item label="Commission Type">
              {partner.commissionType}
            </Descriptions.Item>
            <Descriptions.Item label="Commission Rate / Value">
              {partner.commissionType === "PERCENTAGE"
                ? `${partner.commissionValue}%`
                : `NPR ${partner.commissionValue}`}
            </Descriptions.Item>
            <Descriptions.Item label="Effective Date">{partner.applicationOn}</Descriptions.Item>
            <Descriptions.Item label="Status">
              <StatusTag status={partner.status ? "ACTIVE" : "INACTIVE"} />
            </Descriptions.Item>
            <Descriptions.Item label="Remarks">{partner.remark}</Descriptions.Item>
          </Descriptions>
        )}
      </Card>
    </div>
  );
}

export default PaymentCommissionDetailView;
