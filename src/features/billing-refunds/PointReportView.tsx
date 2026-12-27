"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  PlusOutlined,
  UndoOutlined } from "@ant-design/icons";
import {
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Row,
  Space,
  Statistic,
  Tag,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import type { PaymentTransactionDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateTime, unwrapList } from "@/features/users-roles/utils";
import { appMessage as message } from "@/core/theme/feedback";

interface PointLedgerRow {
  pointTransactionId: number;
  amount: number;
  pointValue: number;
  updatedPointValue: number;
  transactionType: "purchased" | "deduct" | "refund";
  paymentMethod?: string;
  transactionId: string;
  createdAt: string;
}

export function PointReportView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const currentBalance = userProfile?.user?.points ?? 1250;

  const [rows, setRows] = useState<PointLedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [purchaseForm] = Form.useForm();
  const [refundForm] = Form.useForm();

  const fetchPoints = useCallback(async () => {
    try {
      const res = await bffProxy<PaymentTransactionDto[]>("payment/point-transaction");
      if (res.success && res.data) {
        const list = unwrapList<PaymentTransactionDto>(res.data, ["pointTransactions", "payments"]);
        setRows(
          list.map((p, idx) => ({
            pointTransactionId: p.paymentId ?? idx + 1,
            amount: p.totalAmount ?? p.amount,
            pointValue: Math.round((p.amount ?? 1000) / 10),
            updatedPointValue: currentBalance - idx * 50,
            transactionType: p.paymentType === "POINT_PURCHASE" ? "purchased" : "deduct",
            paymentMethod: p.partner,
            transactionId: p.txnId ?? p.validationTraceId,
            createdAt: p.createdAt,
          }))
        );
      }
    } finally {
      setLoading(false);
    }
  }, [currentBalance]);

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
      const entityId = userProfile?.user?.userId ?? 1;
      const res = await bffProxy(`payment/point-refund-request/${entityId}`, {
        method: "POST",
        body: vals,
      });
      if (res.success) {
        message.success("Point refund request submitted for admin review.");
        setRefundOpen(false);
        refundForm.resetFields();
      } else {
        message.error(res.error?.message ?? "Failed to submit refund request.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const columns: ColumnsType<PointLedgerRow> = [
    {
      title: "S.N.",
      key: "sn",
      width: 65,
      render: (_, __, idx) => idx + 1,
    },
    {
      title: "Amount (NPR)",
      dataIndex: "amount",
      key: "amount",
      render: (amt: number, r) => (
        <span style={{ color: r.transactionType === "deduct" ? "#dd283d" : "#1a9c46", fontWeight: 600 }}>
          NPR {amt.toLocaleString()}
        </span>
      ),
    },
    {
      title: "Points",
      dataIndex: "pointValue",
      key: "pointValue",
      render: (pts: number, r) => (
        <Tag color={r.transactionType === "deduct" ? "error" : "success"}>
          {r.transactionType === "deduct" ? `-${pts}` : `+${pts}`} pts
        </Tag>
      ),
    },
    {
      title: "Updated Balance",
      dataIndex: "updatedPointValue",
      key: "updatedPointValue",
      render: (val: number) => `${val.toLocaleString()} pts`,
    },
    {
      title: "Transaction ID",
      dataIndex: "transactionId",
      key: "transactionId",
    },
    {
      title: "Type / Method",
      key: "type",
      render: (_, r) => (
        <Space>
          <StatusTag status={r.transactionType === "purchased" ? "COMPLETED" : "PENDING"} />
          <span>{r.paymentMethod ?? "WALLET"}</span>
        </Space>
      ),
    },
    {
      title: "Transaction Date",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (d: string) => formatDateTime(d),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Points & Wallet Ledger"
        subtitle="Purchase LODBOD points, view deductions, or request point refunds"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Point Report" }]}
        extra={
          <Space>
            <Button icon={<UndoOutlined />} onClick={() => setRefundOpen(true)}>
              Refund Points
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setPurchaseOpen(true)}
            >
              Purchase Points
            </Button>
          </Space>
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
              title="Equivalent Credit Value"
              value={currentBalance * 10}
              prefix="NPR"
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card size="small" style={{ borderRadius: 10 }}>
            <Statistic title="Ledger Entries" value={rows.length} />
          </Card>
        </Col>
      </Row>

      <DataTable<PointLedgerRow>
        rowKey="pointTransactionId"
        columns={columns}
        dataSource={rows}
        loading={loading}
        onRefresh={() => void fetchPoints()}
      />

      <Modal
        open={purchaseOpen}
        title="Purchase LODBOD Points"
        onCancel={() => setPurchaseOpen(false)}
        onOk={() => purchaseForm.submit()}
        confirmLoading={submitting}
        forceRender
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
        forceRender
      >
        <Form
          form={refundForm}
          layout="vertical"
          initialValues={{ points: 100 }}
          onFinish={(v) => void handleRefund(v)}
        >
          <Form.Item
            name="points"
            label="Points to Refund"
            rules={[{ required: true, type: "number", min: 10, max: currentBalance }]}
          >
            <InputNumber min={10} max={currentBalance} style={{ width: "100%" }} />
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
