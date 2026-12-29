"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Col, Form, Input, InputNumber, Row, Select, Space, Spin, Switch } from "antd";
import { useRouter } from "next/navigation";
import PageHeader from "@/features/shared/components/PageHeader";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { normalizePaymentPartner } from "./billingNormalizers";
import {
  DEFAULT_PAYMENT_PARTNERS,
  type PaymentPartnerConfig,
} from "./PaymentCommissionDetailView";
import { appMessage as message } from "@/core/theme/feedback";

export function PaymentCommissionEditView({ partnerId }: { partnerId: string }) {
  const router = useRouter();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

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
        const data =
          res.success && matched
            ? matched
            : DEFAULT_PAYMENT_PARTNERS.find(
                (p) => String(p.paymentPartnerId) === String(partnerId)
              ) ?? DEFAULT_PAYMENT_PARTNERS[0];
        form.setFieldsValue(data);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [partnerId, form]);

  const handleSave = async (vals: Partial<PaymentPartnerConfig>) => {
    setSaving(true);
    try {
      const res = await bffProxy(`payment/payment-partner/${partnerId}`, {
        method: "PUT",
        body: vals,
      });
      if (res.success) {
        message.success("Payment commission updated.");
        router.push(`/payment-commission/detail/${partnerId}`);
      } else {
        message.error(res.error?.message ?? "Failed to update payment commission.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Edit Payment Commission"
        subtitle="Configure gateway commission type, fee rate, and merchant details"
        showBack
        backHref={`/payment-commission/detail/${partnerId}`}
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Settings", href: "/settings?tab=paymentCommission" },
          { title: "Edit Commission" },
        ]}
      />

      <Spin spinning={loading}><Card style={{ maxWidth: 760, borderRadius: 10 }}>
        <Form form={form} layout="vertical" onFinish={(v) => void handleSave(v)}>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="partnerName"
                label="Partner Name"
                rules={[{ required: true }]}
              >
                <Input />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="merchantId"
                label="Merchant ID"
                rules={[{ required: true }]}
              >
                <Input />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="commissionType"
                label="Commission Type"
                rules={[{ required: true }]}
              >
                <Select
                  options={[
                    { label: "Percentage (%)", value: "PERCENTAGE" },
                    { label: "Flat (NPR)", value: "FLAT" },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="commissionValue"
                label="Commission Value"
                rules={[{ required: true, type: "number", min: 0 }]}
              >
                <InputNumber min={0} step={0.1} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="remark" label="Remarks">
            <Input.TextArea rows={2} />
          </Form.Item>

          <Form.Item name="status" label="Active" valuePropName="checked">
            <Switch checkedChildren="Active" unCheckedChildren="Disabled" />
          </Form.Item>

          <Space>
            <Button onClick={() => router.back()}>Cancel</Button>
            <Button type="primary" htmlType="submit" loading={saving}>
              Save Commission Config
            </Button>
          </Space>
        </Form>
      </Card></Spin>
    </div>
  );
}

export default PaymentCommissionEditView;
