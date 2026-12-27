"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DownloadOutlined } from "@ant-design/icons";
import { Button,
  Tabs,
  Tag,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import type { PaymentTransactionDto } from "@/core/contracts/domain";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { exportRowsToExcel } from "@/features/shared/utils/exportExcel";
import { formatDateTime, unwrapList } from "@/features/users-roles/utils";
import { appMessage as message } from "@/core/theme/feedback";

interface CommissionReportRow {
  commissionReportId: number;
  paymentBy: string;
  commissionType: "PERCENTAGE" | "FLAT";
  paymentType: string;
  paymentPartner: string;
  totalAmount: number;
  commissionAmount: number;
  netReceivedAmount: number;
  createdAt: string;
}

export function PaymentCommissionReportView() {
  const [activePartner, setActivePartner] = useState<"CONNECT_IPS" | "NEPAL_PAY">(
    "CONNECT_IPS"
  );
  const [rows, setRows] = useState<CommissionReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const fetchReport = useCallback(async () => {
    try {
      const res = await bffProxy<PaymentTransactionDto[]>("payment/commission-report", {
        query: { partner: activePartner },
      });
      if (res.success && res.data) {
        const list = unwrapList<PaymentTransactionDto>(res.data, ["reports", "payments"]);
        setRows(
          list.map((p, idx) => {
            const feeRate = p.partner === "CONNECT_IPS" ? 0.015 : 0.02;
            const commission = Number((p.totalAmount * feeRate).toFixed(2));
            return {
              commissionReportId: p.paymentId ?? idx + 1,
              paymentBy: p.payerName ?? "LODBOD Member",
              commissionType: "PERCENTAGE",
              paymentType:
                p.paymentType === "SUBSCRIPTION"
                  ? "Subscription Fees"
                  : p.paymentType === "POINT_PURCHASE"
                  ? "Point Purchase"
                  : "Bid Transaction",
              paymentPartner: p.partner,
              totalAmount: p.totalAmount,
              commissionAmount: commission,
              netReceivedAmount: Number((p.totalAmount - commission).toFixed(2)),
              createdAt: p.createdAt,
            };
          })
        );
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
        rows.some((x) => x.paymentPartner === activePartner) &&
        r.paymentPartner !== activePartner
      ) {
        return false;
      }
      if (!q) return true;
      return (
        r.paymentBy.toLowerCase().includes(q) ||
        r.paymentType.toLowerCase().includes(q)
      );
    });
  }, [rows, activePartner, search]);

  const handleExport = async () => {
    try {
      await exportRowsToExcel(
        filtered.map((r, idx) => ({
          "S.N.": idx + 1,
          "Payment By": r.paymentBy,
          "Commission Type": r.commissionType,
          "Payment Type": r.paymentType,
          Partner: r.paymentPartner,
          "Total Amount": r.totalAmount,
          "Commission Amount": r.commissionAmount,
          "Net Received": r.netReceivedAmount,
          "Created At": formatDateTime(r.createdAt),
        })),
        `commission_report_${activePartner.toLowerCase()}`
      );
    } catch (err) {
      message.warning(err instanceof Error ? err.message : "Export failed");
    }
  };

  const columns: ColumnsType<CommissionReportRow> = [
    {
      title: "S.N.",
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
      title: "Commission",
      dataIndex: "commissionAmount",
      key: "commissionAmount",
      render: (v: number) => `NPR ${v.toLocaleString()}`,
    },
    {
      title: "Net Received",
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
          setActivePartner(k as typeof activePartner);
          setSearch("");
        }}
        items={[
          { key: "CONNECT_IPS", label: "Connect IPS" },
          { key: "NEPAL_PAY", label: "Nepal Pay" },
        ]}
      />

      <DataTable<CommissionReportRow>
        rowKey="commissionReportId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search payer or payment type..."
        onSearchChange={setSearch}
        onRefresh={() => void fetchReport()}
        toolbarExtra={
          <Button icon={<DownloadOutlined />} onClick={() => void handleExport()}>
            Export Excel
          </Button>
        }
      />
    </div>
  );
}

export default PaymentCommissionReportView;
