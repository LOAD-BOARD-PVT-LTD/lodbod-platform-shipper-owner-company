"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Col,
  Divider,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
} from "antd";
import { useRouter } from "next/navigation";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import {
  buildPromotionPayload,
  normalizePromotion,
  type BackendPromotionType,
  type PromotionFormInput,
  type UsageLimitType,
} from "./promotionUtils";

export function PromotionFormView({ promoId }: { promoId?: string }) {
  const router = useRouter();
  const isEdit = Boolean(promoId);
  const [form] = Form.useForm<PromotionFormInput>();
  const [validFrom, setValidFrom] = useState<string | null>("2026-12-25");
  const [validTo, setValidTo] = useState<string | null>("2027-03-31");
  const [previewOrderAmount, setPreviewOrderAmount] = useState<number>(50000);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const promotionType: BackendPromotionType =
    Form.useWatch("promotionType", form) ?? "percentage";
  const discountValue = Form.useWatch("discountValue", form) ?? 10;
  const maxDiscountAmount = Form.useWatch("maxDiscountAmount", form);
  const minTransactionAmount = Form.useWatch("minTransactionAmount", form) ?? 0;
  const usageLimitType: UsageLimitType =
    Form.useWatch("usageLimitType", form) ?? "multiple";
  const promoCode = Form.useWatch("code", form) ?? "PROMO";

  useEffect(() => {
    if (!isEdit) return;
    const load = async () => {
      setLoading(true);
      try {
        const res = await bffProxy<unknown>(`promotion/promo-code/${promoId}`);
        if (res.success && res.data) {
          const p = normalizePromotion(res.data);
          form.setFieldsValue({
            code: p.code,
            promotionName: p.title,
            promotionType: p.discountType === "PERCENTAGE" ? "percentage" : "fixed_amount",
            discountValue: p.discountValue,
            maxDiscountAmount: p.maxDiscount,
            minTransactionAmount: p.minOrderAmount,
            usageLimitType: p.usageLimitType,
            perUserLimit: p.perUserLimit ?? 1,
            appliedTo: p.appliedTo.length > 0 ? p.appliedTo : ["subscription_fee", "transaction_fee"],
            notifyThrow: p.notifyThrow.length > 0 ? p.notifyThrow : ["notification", "sms"],
            isActive: p.isActive,
          });
          setValidFrom(p.validFrom || null);
          setValidTo(p.validTo || null);
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [isEdit, promoId, form]);

  const previewSummary = useMemo(() => {
    const eligible = previewOrderAmount >= Number(minTransactionAmount || 0);
    if (!eligible) {
      return {
        eligible: false,
        discount: 0,
        finalAmount: previewOrderAmount,
      };
    }
    let discount =
      promotionType === "percentage"
        ? Math.round((previewOrderAmount * Number(discountValue || 0)) / 100)
        : Number(discountValue || 0);
    if (
      promotionType === "percentage" &&
      maxDiscountAmount &&
      Number(maxDiscountAmount) > 0
    ) {
      discount = Math.min(discount, Number(maxDiscountAmount));
    }
    discount = Math.min(discount, previewOrderAmount);
    return {
      eligible: true,
      discount,
      finalAmount: Math.max(0, previewOrderAmount - discount),
    };
  }, [previewOrderAmount, promotionType, discountValue, maxDiscountAmount, minTransactionAmount]);

  const handleSubmit = async (vals: PromotionFormInput) => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const body = buildPromotionPayload({
        ...vals,
        startDate: validFrom ?? "2026-12-25",
        endDate: validTo ?? "2027-03-31",
      });
      const res = isEdit
        ? await bffProxy(`promotion/promo-code/${promoId}`, { method: "PUT", body })
        : await bffProxy("promotion/promo-code", { method: "POST", body });
      if (res.success) {
        message.success(
          isEdit ? "Promotion updated successfully." : "Promotion created successfully."
        );
        router.push("/promotions");
      } else {
        const msg = res.error?.message ?? "Failed to save promotion.";
        setErrorMsg(msg);
        message.error(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={isEdit ? "Update Promotion" : "Create Promotion"}
        subtitle="Configure discount rules, AD/BS validity window, and preview checkout savings"
        showBack
        backHref="/promotions"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Promotions", href: "/promotions" },
          { title: isEdit ? "Update" : "Create" },
        ]}
      />

      <Row gutter={[20, 20]}>
        <Col xs={24} lg={15}>
          <Spin spinning={loading}>
            <Card style={{ borderRadius: 10 }}>
              {errorMsg && (
                <Alert
                  type="error"
                  showIcon
                  closable
                  onClose={() => setErrorMsg(null)}
                  message={errorMsg}
                  style={{ marginBottom: 16 }}
                />
              )}
              <Form<PromotionFormInput>
                form={form}
                layout="vertical"
                initialValues={{
                  promotionType: "percentage",
                  discountValue: 10,
                  minTransactionAmount: 20000,
                  usageLimitType: "multiple",
                  perUserLimit: 1,
                  appliedTo: ["subscription_fee", "transaction_fee"],
                  notifyThrow: ["notification", "sms"],
                  isActive: true,
                }}
                onFinish={(v) => void handleSubmit(v)}
              >
                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name="code"
                      label="Promotion Code"
                      rules={[{ required: true, message: "Promotion code is required" }]}
                    >
                      <Input
                        placeholder="DASHAIN20"
                        style={{ textTransform: "uppercase" }}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name="promotionName"
                      label="Promotion Name"
                      rules={[{ required: true, message: "Promotion name is required" }]}
                    >
                      <Input placeholder="Festive Corridor Discount" />
                    </Form.Item>
                  </Col>
                </Row>

                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name="promotionType"
                      label="Promotion Type"
                      rules={[{ required: true, message: "Promotion type is required" }]}
                    >
                      <Select
                        options={[
                          { label: "Percentage", value: "percentage" },
                          { label: "Fixed Amount", value: "fixed_amount" },
                        ]}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name="discountValue"
                      label="Discount Value"
                      rules={[{ required: true, type: "number", min: 1 }]}
                    >
                      <InputNumber
                        min={1}
                        max={promotionType === "percentage" ? 100 : undefined}
                        addonAfter={promotionType === "percentage" ? "%" : "NPR"}
                        style={{ width: "100%" }}
                      />
                    </Form.Item>
                  </Col>
                </Row>

                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item name="maxDiscountAmount" label="Maximum Discount Amount">
                      <InputNumber
                        min={0}
                        addonAfter="NPR"
                        style={{ width: "100%" }}
                        placeholder="Optional"
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="minTransactionAmount" label="Minimum Transaction Amount">
                      <InputNumber min={0} addonAfter="NPR" style={{ width: "100%" }} />
                    </Form.Item>
                  </Col>
                </Row>

                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item label="Promotion Period — Start Date (AD / BS)" required>
                      <NepaliDateInput value={validFrom} onChange={(ad) => setValidFrom(ad)} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item label="Promotion Period — End Date (AD / BS)" required>
                      <NepaliDateInput value={validTo} onChange={(ad) => setValidTo(ad)} />
                    </Form.Item>
                  </Col>
                </Row>

                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name="usageLimitType"
                      label="Usage Limit Type"
                      rules={[{ required: true, message: "Usage limit type is required" }]}
                    >
                      <Select
                        options={[
                          { label: "Single Use", value: "single" },
                          { label: "Multiple Use", value: "multiple" },
                          { label: "Unlimited", value: "unlimited" },
                        ]}
                      />
                    </Form.Item>
                  </Col>
                  {usageLimitType === "multiple" && (
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="perUserLimit"
                        label="Limit Per User"
                        rules={[{ required: true, type: "number", min: 1 }]}
                      >
                        <InputNumber min={1} style={{ width: "100%" }} />
                      </Form.Item>
                    </Col>
                  )}
                </Row>

                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item name="isActive" label="Active Status" valuePropName="checked">
                      <Switch checkedChildren="Active" unCheckedChildren="Inactive" />
                    </Form.Item>
                  </Col>
                </Row>

                <Form.Item
                  name="appliedTo"
                  label="Applied To"
                  rules={[{ required: true, message: "Select at least one fee type" }]}
                >
                  <Checkbox.Group
                    options={[
                      { label: "Subscription Fee", value: "subscription_fee" },
                      { label: "Transaction Fee", value: "transaction_fee" },
                    ]}
                  />
                </Form.Item>

                <Form.Item
                  name="notifyThrow"
                  label="Notification Channels"
                  rules={[{ required: true, message: "Select at least one notification channel" }]}
                >
                  <Checkbox.Group
                    options={[
                      { label: "Notification", value: "notification" },
                      { label: "SMS", value: "sms" },
                      { label: "Email", value: "email" },
                    ]}
                  />
                </Form.Item>

                <Space>
                  <Button onClick={() => router.push("/promotions")}>Cancel</Button>
                  <Button type="primary" htmlType="submit" loading={submitting}>
                    {isEdit ? "Update Promotion" : "Create Promotion"}
                  </Button>
                </Space>
              </Form>
            </Card>
          </Spin>
        </Col>

        <Col xs={24} lg={9}>
          <Card title="Discount Preview Simulator" style={{ borderRadius: 10 }}>
            <Typography.Paragraph style={{ color: "#475467", fontSize: 13 }}>
              Test how <Tag color="orange">{String(promoCode).toUpperCase()}</Tag> applies to a
              sample freight transaction.
            </Typography.Paragraph>
            <div style={{ marginBottom: 14 }}>
              <Typography.Text strong>Sample Order Amount (NPR)</Typography.Text>
              <InputNumber
                min={0}
                step={5000}
                value={previewOrderAmount}
                onChange={(v) => setPreviewOrderAmount(Number(v ?? 0))}
                style={{ width: "100%", marginTop: 6 }}
              />
            </div>

            <Card size="small" style={{ backgroundColor: "#F7F8F9" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <span>Order Subtotal</span>
                <strong>NPR {previewOrderAmount.toLocaleString()}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <span>Promo Discount</span>
                <strong style={{ color: previewSummary.eligible ? color.SUCCESS : "#dd283d" }}>
                  {previewSummary.eligible
                    ? `- NPR ${previewSummary.discount.toLocaleString()}`
                    : `Min NPR ${Number(minTransactionAmount || 0).toLocaleString()} required`}
                </strong>
              </div>
              <Divider style={{ margin: "8px 0" }} />
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 16 }}>
                <strong>Final Payable</strong>
                <strong style={{ color: color.PRIMARY }}>
                  NPR {previewSummary.finalAmount.toLocaleString()}
                </strong>
              </div>
            </Card>
          </Card>
        </Col>
      </Row>
    </div>
  );
}

export default PromotionFormView;
