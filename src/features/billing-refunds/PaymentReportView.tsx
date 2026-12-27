"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DownloadOutlined,
  EyeOutlined } from "@ant-design/icons";
import { Button,
  Descriptions,
  Modal,
  Tabs,
  Tag,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { hasPermission } from "@/core/auth/rbac";
import type { PaymentTransactionDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { exportRowsToExcel } from "@/features/shared/utils/exportExcel";
import { formatDateTime, unwrapList } from "@/features/users-roles/utils";
import { appMessage as message } from "@/core/theme/feedback";

export function PaymentReportView() {
  const userProfile = useAppStore((s) => s.userProfile);
  const canPoint = hasPermission(userProfile, ["point:list_all", "report:list_all"]);

  const [activeTab, setActiveTab] = useState<"SUBSCRIPTION" | "TRANSACTION" | "POINT_PURCHASE">(
    "SUBSCRIPTION"
  );
  const [rows, setRows] = useState<PaymentTransactionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [receiptTarget, setReceiptTarget] = useState<PaymentTransactionDto | null>(null);

  const fetchPayments = useCallback(async () => {
    try {
      const res = await bffProxy<PaymentTransactionDto[]>("payment/payment-log", {
        query: { paymentType: activeTab },
      });
      if (res.success && res.data) {
        setRows(unwrapList<PaymentTransactionDto>(res.data, ["payments"]));
      }
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    void fetchPayments();
  }, [fetchPayments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((p) => {
      if (
        rows.some((r) => r.paymentType === activeTab) &&
        p.paymentType !== activeTab
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (p.txnId ?? "").toLowerCase().includes(q) ||
        p.validationTraceId.toLowerCase().includes(q) ||
        (p.payerName ?? "").toLowerCase().includes(q) ||
        (p.referenceCode ?? "").toLowerCase().includes(q)
      );
    });
  }, [rows, activeTab, search]);

  const handleExport = async () => {
    try {
      await exportRowsToExcel(
        filtered.map((p) => ({
          "Transaction ID": p.txnId ?? p.validationTraceId,
          "Trace ID": p.validationTraceId,
          Reference: p.referenceCode ?? "—",
          Payer: p.payerName ?? "—",
          Partner: p.partner,
          Amount: p.amount,
          Tax: p.taxAmount,
          Total: p.totalAmount,
          Status: p.status,
          Date: formatDateTime(p.createdAt),
        })),
        `payment_report_${activeTab.toLowerCase()}`
      );
    } catch (err) {
      message.warning(err instanceof Error ? err.message : "Export failed");
    }
  };

  const columns: ColumnsType<PaymentTransactionDto> = [
    {
      title: "Transaction ID",
      key: "txn",
      render: (_, r) => r.txnId ?? r.validationTraceId,
    },
    {
      title: activeTab === "SUBSCRIPTION" ? "Vehicle / Plan Ref" : "Order / Ref Code",
      dataIndex: "referenceCode",
      key: "referenceCode",
      render: (v?: string) => v ?? "—",
    },
    {
      title: "Payer",
      dataIndex: "payerName",
      key: "payerName",
      render: (v?: string) => v ?? "—",
    },
    {
      title: "Gateway",
      dataIndex: "partner",
      key: "partner",
      render: (p: string) => <Tag color="blue">{p}</Tag>,
    },
    {
      title: "Amount (NPR)",
      dataIndex: "totalAmount",
      key: "totalAmount",
      render: (amt: number) => <strong>NPR {amt.toLocaleString()}</strong>,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Transaction Time",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (d: string) => formatDateTime(d),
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
          onClick={() => setReceiptTarget(r)}
        >
          Receipt
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Payment Report"
        subtitle="Audit ConnectIPS and NepalPay transactions across subscriptions, bids, and points"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Payment Report" }]}
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => {
          setActiveTab(k as typeof activeTab);
          setSearch("");
        }}
        items={[
          { key: "SUBSCRIPTION", label: "Subscription Payment" },
          { key: "TRANSACTION", label: "Transaction Payment" },
          ...(canPoint ? [{ key: "POINT_PURCHASE", label: "Point Payment" }] : []),
        ]}
      />

      <DataTable<PaymentTransactionDto>
        rowKey="paymentId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search TXN ID, reference, or payer..."
        onSearchChange={setSearch}
        onRefresh={() => void fetchPayments()}
        toolbarExtra={
          <Button icon={<DownloadOutlined />} onClick={() => void handleExport()}>
            Export Excel
          </Button>
        }
      />

      <Modal
        open={Boolean(receiptTarget)}
        title="Payment Receipt Summary"
        onCancel={() => setReceiptTarget(null)}
        footer={[
          <Button key="close" type="primary" onClick={() => setReceiptTarget(null)}>
            Close
          </Button>,
        ]}
      >
        {receiptTarget && (
          <Descriptions bordered column={1} size="small">
            <Descriptions.Item label="Transaction ID">
              {receiptTarget.txnId ?? receiptTarget.validationTraceId}
            </Descriptions.Item>
            <Descriptions.Item label="Trace ID">
              {receiptTarget.validationTraceId}
            </Descriptions.Item>
            <Descriptions.Item label="Payer">
              {receiptTarget.payerName ?? "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Partner">{receiptTarget.partner}</Descriptions.Item>
            <Descriptions.Item label="Subtotal">
              NPR {receiptTarget.amount.toLocaleString()}
            </Descriptions.Item>
            <Descriptions.Item label="VAT / Tax">
              NPR {receiptTarget.taxAmount.toLocaleString()}
            </Descriptions.Item>
            <Descriptions.Item label="Total Paid">
              <strong>NPR {receiptTarget.totalAmount.toLocaleString()}</strong>
            </Descriptions.Item>
            <Descriptions.Item label="Status">
              <StatusTag status={receiptTarget.status} />
            </Descriptions.Item>
            <Descriptions.Item label="Date">
              {formatDateTime(receiptTarget.createdAt)}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </div>
  );
}

export default PaymentReportView;
