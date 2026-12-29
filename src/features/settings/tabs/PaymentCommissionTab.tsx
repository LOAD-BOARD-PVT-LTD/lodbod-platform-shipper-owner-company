"use client";

import React, { useCallback, useEffect, useState } from "react";
import { EditOutlined, EyeOutlined } from "@ant-design/icons";
import { Button, Card, Space, Switch, Table } from "antd";
import { useRouter } from "next/navigation";
import { appMessage as message } from "@/core/theme/feedback";
import {
  DEFAULT_PAYMENT_PARTNERS,
  type PaymentPartnerConfig,
} from "@/features/billing-refunds/PaymentCommissionDetailView";
import { normalizePaymentPartner } from "@/features/billing-refunds/billingNormalizers";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly, unwrapList } from "@/features/shared/utils/dataUtils";

export function PaymentCommissionTab({
  canView,
  canUpdate,
}: {
  canView: boolean;
  canUpdate: boolean;
}) {
  const router = useRouter();
  const [partners, setPartners] = useState<PaymentPartnerConfig[]>(DEFAULT_PAYMENT_PARTNERS);
  const [loading, setLoading] = useState(true);
  const [statusTarget, setStatusTarget] = useState<{
    id: number;
    checked: boolean;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("payment/payment-partners");
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, ["items", "partners", "data"]).map(
          normalizePaymentPartner
        );
        if (list.length > 0) setPartners(list);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmStatusChange = async () => {
    if (!statusTarget) return;
    setSaving(true);
    try {
      const res = await bffProxy(`payment/payment-partner/status/${statusTarget.id}`, {
        method: "PUT",
        body: { status: statusTarget.checked },
      });
      if (res.success) {
        setPartners((prev) =>
          prev.map((x) =>
            x.paymentPartnerId === statusTarget.id
              ? { ...x, status: statusTarget.checked }
              : x
          )
        );
        message.success("Payment partner status updated.");
      } else {
        message.error(res.error?.message ?? "Failed to update partner status.");
      }
    } finally {
      setSaving(false);
      setStatusTarget(null);
    }
  };

  return (
    <Card title="Payment Commission" style={{ borderRadius: 10 }}>
      <Table<PaymentPartnerConfig>
        rowKey="paymentPartnerId"
        loading={loading}
        dataSource={partners}
        pagination={false}
        scroll={{ x: 1000 }}
        columns={[
          { title: "S.N", key: "sn", width: 65, render: (_, __, i) => i + 1 },
          { title: "Partner Name", dataIndex: "partnerName", key: "partnerName" },
          { title: "Partner Type", dataIndex: "partnerType", key: "partnerType" },
          { title: "Merchant ID", dataIndex: "merchantId", key: "merchantId" },
          { title: "Remarks", dataIndex: "remark", key: "remark" },
          {
            title: "Application Date",
            dataIndex: "applicationOn",
            key: "applicationOn",
            render: (d: string) => (d ? formatDateOnly(d) : "N/A"),
          },
          { title: "Commission Type", dataIndex: "commissionType", key: "commissionType" },
          {
            title: "Status",
            key: "status",
            render: (_, p) => (
              <Space>
                <StatusTag status={p.status ? "ACTIVE" : "INACTIVE"} />
                <Switch
                  size="small"
                  checked={p.status}
                  disabled={!canUpdate}
                  onChange={(checked) =>
                    setStatusTarget({ id: p.paymentPartnerId, checked })
                  }
                />
              </Space>
            ),
          },
          {
            title: "Action",
            key: "action",
            width: 150,
            render: (_, p) => (
              <Space>
                {canView && (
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
                )}
                {canUpdate && (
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
                )}
              </Space>
            ),
          },
        ]}
      />

      <ConfirmModal
        open={Boolean(statusTarget)}
        title="Change Partner Status"
        description="Are you sure you want to change the status?"
        confirmText="Update"
        loading={saving}
        onConfirm={() => void confirmStatusChange()}
        onCancel={() => setStatusTarget(null)}
      />
    </Card>
  );
}

/* ─── 12. Social Media (Read-Only Official Channels matching Legacy) ─────── */

