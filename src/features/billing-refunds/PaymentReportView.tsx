"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { DownloadOutlined, EyeOutlined } from "@ant-design/icons";
import { Button, Descriptions, Form, Modal, Select, Tabs, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import { hasPermission } from "@/core/auth/rbac";
import type { PaymentTransactionDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { exportRowsToExcel } from "@/features/shared/utils/exportExcel";
import { formatDateTime, unwrapList } from "@/features/shared/utils/dataUtils";

type PaymentReportTab = "SP" | "TP" | "PP";

interface PaymentLogRow extends PaymentTransactionDto {
  transactionId: string;
  vehicleNumber: string;
  vehicleOwnerName: string;
  vehicleOwnerContactNumber: string;
  planName: string;
  duration: string;
  paymentMethod: string;
  needNumber: string;
  orderNumber: string;
  pointValue: number;
  updatedPointValue: number;
  transactionType: string;
  remarks: string;
}

function normalizePaymentLogRow(
  raw: unknown,
  tab: PaymentReportTab,
  idx: number
): PaymentLogRow {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const txnId = String(
    o.transactionId ??
      o.transaction_id ??
      o.txnId ??
      o.reference_id ??
      o.validationTraceId ??
      o.validation_trace_id ??
      `TXN-${idx + 1}`
  );
  const amount = Number(o.totalAmount ?? o.transaction_amount ?? o.amount ?? 0);
  const rawPaymentMethod = String(
    o.paymentMethod ?? o.payment_method ?? o.partner ?? "CONNECT_IPS"
  );
  const paymentType: PaymentTransactionDto["paymentType"] =
    tab === "TP" ? "TRANSACTION" : tab === "PP" ? "POINT_PURCHASE" : "SUBSCRIPTION";
  const txTypeRaw = String(o.transactionType ?? o.transaction_type ?? "purchased");
  const pointUsage = String(o.pointUsage ?? o.point_usage ?? "");
  const remarks = String(
    o.remarks ??
      (pointUsage
        ? `${txTypeRaw.toUpperCase()} (${pointUsage})`
        : `${txTypeRaw.toUpperCase()} (${rawPaymentMethod})`)
  );

  return {
    paymentId: Number(o.paymentId ?? o.pointTransactionId ?? o.id ?? idx + 1),
    paymentType:
      (o.paymentType as PaymentTransactionDto["paymentType"]) ?? paymentType,
    partner: (String(o.partner ?? rawPaymentMethod).toUpperCase().includes("NEPAL")
      ? "NEPAL_PAY"
      : "CONNECT_IPS") as PaymentTransactionDto["partner"],
    validationTraceId: String(
      o.validationTraceId ?? o.validation_trace_id ?? txnId
    ),
    txnId,
    transactionId: txnId,
    amount: Number(o.amount ?? amount),
    taxAmount: Number(o.taxAmount ?? 0),
    totalAmount: amount,
    status: (String(o.status ?? "COMPLETED").toUpperCase() as PaymentTransactionDto["status"]),
    referenceCode: String(o.referenceCode ?? o.order_number ?? o.vehicle_number ?? "—"),
    payerName: String(
      o.fullName ??
        o.vehicleOwnerName ??
        o.owner_name ??
        o.bidder_name ??
        o.payerName ??
        "—"
    ),
    createdAt: String(
      o.transaction_time ?? o.createdAt ?? o.created_at ?? new Date().toISOString()
    ),
    vehicleNumber: String(o.vehicleNumber ?? o.vehicle_number ?? "—"),
    vehicleOwnerName: String(
      o.fullName ??
        o.vehicleOwnerName ??
        o.owner_name ??
        o.bidder_name ??
        o.payerName ??
        "—"
    ),
    vehicleOwnerContactNumber: String(
      o.vehicleOwnerContactNumber ?? o.contact_number ?? o.contactNumber ?? "—"
    ),
    planName: String(o.planName ?? o.plan_name ?? "—"),
    duration: String(o.duration ?? "—"),
    paymentMethod: rawPaymentMethod,
    needNumber: String(o.need_number ?? o.needNumber ?? "—"),
    orderNumber: String(o["order-number"] ?? o.orderNumber ?? o.order_number ?? "—"),
    pointValue: Number(o.pointValue ?? o.point_value ?? Math.round(amount / 10)),
    updatedPointValue: Number(o.updatedPointValue ?? o.updated_point_value ?? 0),
    transactionType: txTypeRaw,
    remarks,
  };
}

export function PaymentReportView() {
  const userProfile = useAppStore((s) => s.userProfile);
  const canPoint = hasPermission(userProfile, ["point:list_all", "report:list_all"]);

  const [activeTab, setActiveTab] = useState<PaymentReportTab>("SP");
  const [rows, setRows] = useState<PaymentLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [methodFilter, setMethodFilter] = useState<string | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftMethod, setDraftMethod] = useState<string | undefined>();
  const [receiptTarget, setReceiptTarget] = useState<PaymentLogRow | null>(null);

  const fetchPayments = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("payment/payment-log", {
        query: { table: activeTab, page: 1, limit: 50 },
      });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, [
          "payments",
          "pointTransactions",
          "items",
          "data",
        ]);
        setRows(list.map((item, idx) => normalizePaymentLogRow(item, activeTab, idx)));
      } else {
        setRows([]);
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
      if (methodFilter && !p.paymentMethod.toUpperCase().includes(methodFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        p.transactionId.toLowerCase().includes(q) ||
        p.vehicleNumber.toLowerCase().includes(q) ||
        p.vehicleOwnerName.toLowerCase().includes(q) ||
        p.vehicleOwnerContactNumber.toLowerCase().includes(q) ||
        p.orderNumber.toLowerCase().includes(q)
      );
    });
  }, [rows, methodFilter, search]);

  const handleExport = async () => {
    try {
      await exportRowsToExcel(
        filtered.map((p) => ({
          "Transaction ID": p.transactionId,
          "Vehicle Number": p.vehicleNumber,
          "Vehicle Owner Name": p.vehicleOwnerName,
          "Vehicle Owner Contact Number": p.vehicleOwnerContactNumber,
          "Plan Name": p.planName,
          Duration: p.duration,
          "Payment Method": p.paymentMethod,
          Amount: p.totalAmount,
          "Transaction Date & Time": formatDateTime(p.createdAt),
        })),
        `payment_report_${activeTab.toLowerCase()}`
      );
      message.success("Report exported.");
    } catch (err) {
      message.warning(err instanceof Error ? err.message : "Export failed");
    }
  };

  const columns: ColumnsType<PaymentLogRow> =
    activeTab === "PP"
      ? [
          {
            title: "S.N.",
            key: "sn",
            width: 65,
            render: (_, __, idx) => idx + 1,
          },
          {
            title: "Transaction ID",
            dataIndex: "transactionId",
            key: "transactionId",
            render: (v: string) => <span style={{ fontWeight: 600 }}>{v}</span>,
          },
          {
            title: "User Name",
            dataIndex: "vehicleOwnerName",
            key: "userName",
          },
          {
            title: "User Contact Number",
            dataIndex: "vehicleOwnerContactNumber",
            key: "userContactNumber",
          },
          {
            title: "Point Value",
            dataIndex: "pointValue",
            key: "pointValue",
            render: (pts: number, r) => (
              <Tag color={r.transactionType === "deduct" ? "error" : "success"}>
                {r.transactionType === "deduct" ? `-${pts}` : `+${pts}`} pts
              </Tag>
            ),
          },
          {
            title: "Updated Point Value",
            dataIndex: "updatedPointValue",
            key: "updatedPointValue",
            render: (pts: number) => `${pts.toLocaleString()} pts`,
          },
          {
            title: "Payment Method",
            dataIndex: "paymentMethod",
            key: "paymentMethod",
            render: (m: string) => <Tag color="blue">{m}</Tag>,
          },
          {
            title: "Amount",
            dataIndex: "totalAmount",
            key: "totalAmount",
            render: (amt: number) => <strong>NPR {amt.toLocaleString()}</strong>,
          },
          {
            title: "Remarks",
            dataIndex: "remarks",
            key: "remarks",
          },
          {
            title: "Transaction Date & Time",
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
                View
              </Button>
            ),
          },
        ]
      : [
          {
            title: "Transaction ID",
            dataIndex: "transactionId",
            key: "transactionId",
            render: (v: string) => <span style={{ fontWeight: 600 }}>{v}</span>,
          },
          ...(activeTab === "TP"
            ? [
                { title: "Need Number", dataIndex: "needNumber", key: "needNumber" },
                { title: "Order Number", dataIndex: "orderNumber", key: "orderNumber" },
              ]
            : []),
          {
            title: "Vehicle Number",
            dataIndex: "vehicleNumber",
            key: "vehicleNumber",
          },
          {
            title: activeTab === "TP" ? "Bidder Name" : "Vehicle Owner Name",
            dataIndex: "vehicleOwnerName",
            key: "vehicleOwnerName",
          },
          {
            title:
              activeTab === "TP"
                ? "Bidder Contact Number"
                : "Vehicle Owner Contact Number",
            dataIndex: "vehicleOwnerContactNumber",
            key: "vehicleOwnerContactNumber",
          },
          ...(activeTab === "SP"
            ? [
                { title: "Plan Name", dataIndex: "planName", key: "planName" },
                { title: "Duration", dataIndex: "duration", key: "duration" },
              ]
            : []),
          {
            title: "Payment Method",
            dataIndex: "paymentMethod",
            key: "paymentMethod",
            render: (m: string) => <Tag color="blue">{m}</Tag>,
          },
          {
            title: "Amount",
            dataIndex: "totalAmount",
            key: "totalAmount",
            render: (amt: number) => <strong>NPR {amt.toLocaleString()}</strong>,
          },
          {
            title: "Transaction Date & Time",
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
                View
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
          setLoading(true);
          setActiveTab(k as PaymentReportTab);
          setSearch("");
        }}
        items={[
          { key: "SP", label: "Subscription Payment" },
          { key: "TP", label: "Transaction Payment" },
          ...(canPoint ? [{ key: "PP", label: "Point Payment" }] : []),
        ]}
      />

      <DataTable<PaymentLogRow>
        rowKey={(r) => `${activeTab}-${r.paymentId}-${r.transactionId}`}
        columns={columns}
        dataSource={filtered}
        loading={loading}
        scrollX={1300}
        searchValue={search}
        searchPlaceholder="Search TXN ID, vehicle number, owner, or order..."
        onSearchChange={setSearch}
        activeFilterCount={methodFilter ? 1 : 0}
        onOpenFilter={() => {
          setDraftMethod(methodFilter);
          setFilterOpen(true);
        }}
        onRefresh={() => {
          setLoading(true);
          void fetchPayments();
        }}
        toolbarExtra={
          <Button icon={<DownloadOutlined />} onClick={() => void handleExport()}>
            Export CSV
          </Button>
        }
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Payment Report"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setMethodFilter(draftMethod);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraftMethod(undefined);
          setMethodFilter(undefined);
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="Payment Method">
            <Select
              allowClear
              value={draftMethod}
              onChange={setDraftMethod}
              placeholder="All gateways"
              options={[
                { label: "Connect IPS", value: "CONNECT" },
                { label: "Nepal Pay", value: "NEPAL" },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>

      <Modal
        open={Boolean(receiptTarget)}
        title="Payment Invoice Summary"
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
              {receiptTarget.transactionId}
            </Descriptions.Item>
            <Descriptions.Item label="Vehicle Number">
              {receiptTarget.vehicleNumber}
            </Descriptions.Item>
            <Descriptions.Item label="Owner / Payer">
              {receiptTarget.vehicleOwnerName} ({receiptTarget.vehicleOwnerContactNumber})
            </Descriptions.Item>
            <Descriptions.Item label="Payment Method">
              {receiptTarget.paymentMethod}
            </Descriptions.Item>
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
            <Descriptions.Item label="Transaction Date & Time">
              {formatDateTime(receiptTarget.createdAt)}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </div>
  );
}

export default PaymentReportView;
