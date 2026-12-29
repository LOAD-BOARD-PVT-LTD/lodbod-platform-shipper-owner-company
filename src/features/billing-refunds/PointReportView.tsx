"use client";

import React, { useCallback, useEffect, useState } from "react";
import { EyeOutlined, PlusOutlined, UndoOutlined } from "@ant-design/icons";
import {
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Row,
  Statistic,
  Tag,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateTime, unwrapList } from "@/features/shared/utils/dataUtils";

interface PointLedgerRow {
  pointTransactionId: number;
  amount: number;
  pointValue: number;
  updatedPointValue: number;
  transactionType: "purchased" | "deduct" | "refund";
  remarks: string;
  invoiceNumber: string;
  createdAt: string;
}

export function PointReportView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const userId = userProfile?.user?.userId ?? 1;
  const currentBalance = userProfile?.user?.points ?? 1250;

  const [rows, setRows] = useState<PointLedgerRow[]>([]);
  const [refundablePoints, setRefundablePoints] = useState<number>(currentBalance);
  const [loading, setLoading] = useState(true);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [invoiceTarget, setInvoiceTarget] = useState<PointLedgerRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [purchaseForm] = Form.useForm();
  const [refundForm] = Form.useForm();

  const fetchPoints = useCallback(async () => {
    try {
      const [pointRes, refundableRes] = await Promise.all([
        bffProxy<unknown>(`payment/point/${userId}`),
        bffProxy<Record<string, unknown>>("payment/refundable-point"),
      ]);
      if (refundableRes.success && refundableRes.data) {
        const refPts = Number(
          refundableRes.data.refundablePoints ??
            refundableRes.data.points ??
            currentBalance
        );
        if (Number.isFinite(refPts) && refPts >= 0) {
          setRefundablePoints(refPts);
        }
      }
      if (pointRes.success && pointRes.data) {
        const list = unwrapList<unknown>(pointRes.data, [
          "pointTransactions",
          "payments",
          "items",
          "data",
        ]);
        setRows(
          list.map((raw, idx) => {
            const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
            const rawType = String(p.transactionType ?? "purchased").toLowerCase();
            const transactionType: PointLedgerRow["transactionType"] =
              rawType === "deduct"
                ? "deduct"
                : rawType === "refund"
                ? "refund"
                : "purchased";
            const amount = Number(p.totalAmount ?? p.amount ?? 0);
            const pointValue = Number(p.pointValue ?? Math.round(amount / 10));
            return {
              pointTransactionId: Number(p.pointTransactionId ?? p.id ?? idx + 1),
              amount,
              pointValue,
              updatedPointValue: Number(
                p.updatedPointValue ?? p.updatedValue ?? currentBalance - idx * 50
              ),
              transactionType,
              remarks:
                String(
                  p.remarks ??
                    `${transactionType.toUpperCase()} (${String(p.paymentMethod ?? p.pointUsage ?? "WALLET")})`
                ),
              invoiceNumber: String(
                p.invoiceNumber ?? p.transactionId ?? p.validationTraceId ?? `INV-PT-${idx + 1}`
              ),
              createdAt: String(
                p.transactionDate ?? p.createdAt ?? p.created_at ?? new Date().toISOString()
              ),
            };
          })
        );
      }
    } finally {
      setLoading(false);
    }
  }, [userId, currentBalance]);

  useEffect(() => {
    void fetchPoints();
  }, [fetchPoints]);

  const handlePurchase = async (vals: {
    points: number;
    partner: "CONNECT_IPS" | "NEPAL_PAY";
  }) => {
    setSubmitting(true);
    try {
      const amount = vals.points * 10;
      const res = await bffProxy<{ validationTraceId?: string }>("payment/point", {
        method: "POST",
        body: { points: vals.points, amount, partner: vals.partner },
      });
      if (res.success) {
        const traceId = res.data?.validationTraceId ?? `TRACE-${Date.now()}`;
        message.success("Point purchase initiated! Redirecting to verification...");
        setPurchaseOpen(false);
        router.push(`/point/payment-completed?validationTraceId=${encodeURIComponent(traceId)}`);
      } else {
        message.error(res.error?.message ?? "Failed to initiate purchase.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefund = async (vals: { points: number; reason: string }) => {
    setSubmitting(true);
    try {
      const res = await bffProxy("payment/refund-request", {
        method: "POST",
        body: {
          userId,
          points: vals.points,
          amount: vals.points * 10,
          reason: vals.reason,
        },
      });
      if (res.success) {
        message.success("Point refund request submitted for admin review.");
        setRefundOpen(false);
        refundForm.resetFields();
        void fetchPoints();
      } else {
        message.error(res.error?.message ?? "Failed to submit refund request.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const columns: ColumnsType<PointLedgerRow> = [
    {
      title: "Amount",
      dataIndex: "amount",
      key: "amount",
      render: (amt: number, r) => (
        <span
          style={{
            color:
              r.transactionType === "deduct"
                ? "#B42318"
                : r.transactionType === "refund"
                ? "#0159B7"
                : "#027A48",
            fontWeight: 600,
          }}
        >
          NPR {amt.toLocaleString()}
        </span>
      ),
    },
    {
      title: "Point Value",
      dataIndex: "pointValue",
      key: "pointValue",
      render: (pts: number, r) => (
        <Tag
          color={
            r.transactionType === "deduct"
              ? "error"
              : r.transactionType === "refund"
              ? "blue"
              : "success"
          }
        >
          {r.transactionType === "deduct" ? `-${pts}` : `+${pts}`} pts
        </Tag>
      ),
    },
    {
      title: "Updated Value",
      dataIndex: "updatedPointValue",
      key: "updatedPointValue",
      render: (val: number) => `${val.toLocaleString()} pts`,
    },
    {
      title: "Transaction Date",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (d: string) => formatDateTime(d),
    },
    {
      title: "Remarks",
      dataIndex: "remarks",
      key: "remarks",
    },
    {
      title: "Invoice",
      key: "invoice",
      width: 110,
      render: (_, r) => (
        <Button
          type="link"
          size="small"
          icon={<EyeOutlined />}
          onClick={() => setInvoiceTarget(r)}
        >
          View
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Points"
        subtitle="Add, list and manage your points"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Point Report" }]}
        extra={
          <Row gutter={8}>
            <Col>
              <Button icon={<UndoOutlined />} onClick={() => setRefundOpen(true)}>
                Refund Points
              </Button>
            </Col>
            <Col>
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => setPurchaseOpen(true)}
              >
                Purchase Points
              </Button>
            </Col>
          </Row>
        }
      />

      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={8}>
          <Card size="small" style={{ borderRadius: 10 }}>
            <Statistic title="Available Points Balance" value={currentBalance} suffix="pts" />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card size="small" style={{ borderRadius: 10 }}>
            <Statistic
              title="Refundable Points"
              value={refundablePoints}
              suffix="pts"
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card size="small" style={{ borderRadius: 10 }}>
            <Statistic
              title="Equivalent Credit Value"
              value={currentBalance * 10}
              prefix="NPR"
            />
          </Card>
        </Col>
      </Row>

      <DataTable<PointLedgerRow>
        rowKey="pointTransactionId"
        columns={columns}
        dataSource={rows}
        loading={loading}
        onRefresh={() => {
          setLoading(true);
          void fetchPoints();
        }}
      />

      <Modal
        open={Boolean(invoiceTarget)}
        title={`Point Invoice — ${invoiceTarget?.invoiceNumber ?? ""}`}
        onCancel={() => setInvoiceTarget(null)}
        footer={[
          <Button key="close" type="primary" onClick={() => setInvoiceTarget(null)}>
            Close
          </Button>,
        ]}
      >
        {invoiceTarget && (
          <Descriptions bordered column={1} size="small">
            <Descriptions.Item label="Invoice Number">
              {invoiceTarget.invoiceNumber}
            </Descriptions.Item>
            <Descriptions.Item label="Amount">
              NPR {invoiceTarget.amount.toLocaleString()}
            </Descriptions.Item>
            <Descriptions.Item label="Point Value">
              {invoiceTarget.pointValue} pts
            </Descriptions.Item>
            <Descriptions.Item label="Updated Balance">
              {invoiceTarget.updatedPointValue} pts
            </Descriptions.Item>
            <Descriptions.Item label="Remarks">{invoiceTarget.remarks}</Descriptions.Item>
            <Descriptions.Item label="Transaction Date">
              {formatDateTime(invoiceTarget.createdAt)}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Modal>

      <Modal
        open={purchaseOpen}
        title="Purchase LODBOD Points"
        onCancel={() => setPurchaseOpen(false)}
        onOk={() => purchaseForm.submit()}
        confirmLoading={submitting}
      >
        <Form
          form={purchaseForm}
          layout="vertical"
          initialValues={{ points: 500, partner: "CONNECT_IPS" }}
          onFinish={(v) => void handlePurchase(v)}
        >
          <Form.Item
            name="points"
            label="Points to Purchase (1 Point = NPR 10)"
            rules={[{ required: true, type: "number", min: 50 }]}
          >
            <InputNumber min={50} step={50} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item name="partner" label="Payment Gateway" rules={[{ required: true }]}>
            <Radio.Group>
              <Radio.Button value="CONNECT_IPS">ConnectIPS</Radio.Button>
              <Radio.Button value="NEPAL_PAY">NepalPay</Radio.Button>
            </Radio.Group>
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={refundOpen}
        title="Request Point Refund"
        onCancel={() => setRefundOpen(false)}
        onOk={() => refundForm.submit()}
        confirmLoading={submitting}
      >
        <Form
          form={refundForm}
          layout="vertical"
          initialValues={{ points: Math.min(100, Math.max(10, refundablePoints)) }}
          onFinish={(v) => void handleRefund(v)}
        >
          <Form.Item
            name="points"
            label="Points to Refund"
            rules={[{ required: true, type: "number", min: 10, max: Math.max(10, refundablePoints) }]}
          >
            <InputNumber min={10} max={Math.max(10, refundablePoints)} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item
            name="reason"
            label="Reason"
            rules={[{ required: true, message: "Please provide a reason" }]}
          >
            <Input.TextArea rows={3} placeholder="Explain why you are requesting a point refund" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

export default PointReportView;
