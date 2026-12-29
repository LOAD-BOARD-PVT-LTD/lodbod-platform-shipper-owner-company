"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { DownloadOutlined } from "@ant-design/icons";
import { Button, Form, Select, Tabs, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import { appMessage as message } from "@/core/theme/feedback";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { exportRowsToExcel } from "@/features/shared/utils/exportExcel";
import { formatDateTime, unwrapList } from "@/features/shared/utils/dataUtils";

interface CommissionReportRow {
  commissionReportId: number;
  paymentBy: string;
  commissionType: string;
  paymentType: string;
  paymentPartner: string;
  totalAmount: number;
  commissionAmount: number;
  netReceivedAmount: number;
  createdAt: string;
}

function normalizeCommissionRow(raw: unknown, idx: number): CommissionReportRow {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const paymentByObj =
    o.paymentBy && typeof o.paymentBy === "object"
      ? (o.paymentBy as Record<string, unknown>)
      : null;
  const paymentBy = paymentByObj
    ? [paymentByObj.firstName, paymentByObj.middleName, paymentByObj.lastName]
        .filter(Boolean)
        .join(" ") || "N/A"
    : String(o.paymentBy ?? o.payerName ?? "LODBOD Member");

  const partnerObj =
    o.paymentPartner && typeof o.paymentPartner === "object"
      ? (o.paymentPartner as Record<string, unknown>)
      : null;
  const paymentPartner = partnerObj
    ? String(partnerObj.partnerName ?? "Connect IPS")
    : String(o.paymentPartner ?? o.partner ?? "Connect IPS");

  const gatewayPayment =
    o.gatewayPayment && typeof o.gatewayPayment === "object"
      ? (o.gatewayPayment as Record<string, unknown>)
      : null;
  const paymentType = gatewayPayment
    ? gatewayPayment.pointUserId != null
      ? "Point Purchase"
      : gatewayPayment.bidRequestId != null
      ? "Bid Transaction"
      : gatewayPayment.vehicleId != null
      ? "Subscription Fees"
      : "—"
    : String(o.paymentType ?? "SUBSCRIPTION");

  const totalAmount = Number(o.totalAmount ?? o.amount ?? 0);
  const commissionAmount = Number(o.commissionAmount ?? 0);
  const netReceivedAmount =
    o.netReceivedAmount !== undefined
      ? Number(o.netReceivedAmount)
      : Number((totalAmount - commissionAmount).toFixed(2));

  return {
    commissionReportId: Number(o.commissionReportId ?? o.id ?? idx + 1),
    paymentBy,
    commissionType: String(o.commissionType ?? "PERCENTAGE").toUpperCase(),
    paymentType,
    paymentPartner,
    totalAmount,
    commissionAmount,
    netReceivedAmount,
    createdAt: String(o.createdAt ?? o.created_at ?? new Date().toISOString()),
  };
}

export function PaymentCommissionReportView() {
  const [activePartner, setActivePartner] = useState<"Connect IPS" | "Nepal Pay">(
    "Connect IPS"
  );
  const [rows, setRows] = useState<CommissionReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [paymentTypeFilter, setPaymentTypeFilter] = useState<string | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftPaymentType, setDraftPaymentType] = useState<string | undefined>();

  const fetchReport = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("payment/commission-report", {
        query: { paymentPartner: activePartner, page: 1, limit: 50 },
      });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, ["reports", "payments", "items", "data"]);
        setRows(list.map(normalizeCommissionRow));
      } else {
        setRows([]);
      }
    } finally {
      setLoading(false);
    }
  }, [activePartner]);

  useEffect(() => {
    void fetchReport();
  }, [fetchReport]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (
        paymentTypeFilter &&
        !r.paymentType.toLowerCase().includes(paymentTypeFilter.toLowerCase())
      ) {
        return false;
      }
      if (!q) return true;
      return (
        r.paymentBy.toLowerCase().includes(q) ||
        r.paymentType.toLowerCase().includes(q) ||
        r.paymentPartner.toLowerCase().includes(q)
      );
    });
  }, [rows, paymentTypeFilter, search]);

  const handleExport = async () => {
    try {
      await exportRowsToExcel(
        filtered.map((r, idx) => ({
          SN: idx + 1,
          "Payment By": r.paymentBy,
          "Commission Type": r.commissionType,
          "Payment Type": r.paymentType,
          "Payment Partner": r.paymentPartner,
          "Total Amount": r.totalAmount,
          "Commission Amount": r.commissionAmount,
          "Net Received Amount": r.netReceivedAmount,
          "Created At": formatDateTime(r.createdAt),
        })),
        `commission_report_${activePartner.toLowerCase().replace(/\s+/g, "_")}`
      );
      message.success("Commission report exported.");
    } catch (err) {
      message.warning(err instanceof Error ? err.message : "Export failed");
    }
  };

  const columns: ColumnsType<CommissionReportRow> = [
    {
      title: "SN",
      key: "sn",
      width: 65,
      render: (_, __, idx) => idx + 1,
    },
    { title: "Payment By", dataIndex: "paymentBy", key: "paymentBy" },
    {
      title: "Commission Type",
      dataIndex: "commissionType",
      key: "commissionType",
      render: (t: string) => <Tag>{t}</Tag>,
    },
    { title: "Payment Type", dataIndex: "paymentType", key: "paymentType" },
    {
      title: "Payment Partner",
      dataIndex: "paymentPartner",
      key: "paymentPartner",
      render: (p: string) => <Tag color="blue">{p}</Tag>,
    },
    {
      title: "Total Amount",
      dataIndex: "totalAmount",
      key: "totalAmount",
      render: (v: number) => `NPR ${v.toLocaleString()}`,
    },
    {
      title: "Commission Amount",
      dataIndex: "commissionAmount",
      key: "commissionAmount",
      render: (v: number) => `NPR ${v.toLocaleString()}`,
    },
    {
      title: "Net Received Amount",
      dataIndex: "netReceivedAmount",
      key: "netReceivedAmount",
      render: (v: number) => <strong>NPR {v.toLocaleString()}</strong>,
    },
    {
      title: "Created At",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (d: string) => formatDateTime(d),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Payment Commission Report"
        subtitle="Track gateway commission deductions and net settlements across ConnectIPS and NepalPay"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Commission Report" }]}
      />

      <Tabs
        activeKey={activePartner}
        onChange={(k) => {
          setLoading(true);
          setActivePartner(k as typeof activePartner);
          setSearch("");
        }}
        items={[
          { key: "Connect IPS", label: "Connect IPS" },
          { key: "Nepal Pay", label: "Nepal Pay" },
        ]}
      />

      <DataTable<CommissionReportRow>
        rowKey="commissionReportId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        scrollX={1150}
        searchValue={search}
        searchPlaceholder="Search payer or payment type..."
        onSearchChange={setSearch}
        activeFilterCount={paymentTypeFilter ? 1 : 0}
        onOpenFilter={() => {
          setDraftPaymentType(paymentTypeFilter);
          setFilterOpen(true);
        }}
        onRefresh={() => {
          setLoading(true);
          void fetchReport();
        }}
        toolbarExtra={
          <Button icon={<DownloadOutlined />} onClick={() => void handleExport()}>
            Export CSV
          </Button>
        }
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Commission Report"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setPaymentTypeFilter(draftPaymentType);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraftPaymentType(undefined);
          setPaymentTypeFilter(undefined);
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="Payment Type">
            <Select
              allowClear
              value={draftPaymentType}
              onChange={setDraftPaymentType}
              placeholder="All payment types"
              options={[
                { label: "Point", value: "Point" },
                { label: "Bid", value: "Bid" },
                { label: "Subscription", value: "Subscription" },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>
    </div>
  );
}

export default PaymentCommissionReportView;
