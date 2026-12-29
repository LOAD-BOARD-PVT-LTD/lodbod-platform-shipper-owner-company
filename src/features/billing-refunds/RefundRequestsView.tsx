"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckOutlined, CloseOutlined, EyeOutlined } from "@ant-design/icons";
import { Button, Descriptions, Input, Modal, Space, Tabs } from "antd";
import type { ColumnsType } from "antd/es/table";
import { hasPermission } from "@/core/auth/rbac";
import type { RefundRequestDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly, formatDateTime, unwrapList } from "@/features/shared/utils/dataUtils";

type RefundTab = "TRANSACTION_CANCELLATION" | "SUBSCRIPTION_CANCELLATION" | "POINT_REFUND";

interface EnrichedRefundRow extends RefundRequestDto {
  orderNumber: string;
  contactNumber: string;
  applicableCharge: number;
  refundableAmount: number;
  reasonsList: string[];
}

function normalizeRefundRow(raw: unknown, defaultType: RefundTab, idx: number): EnrichedRefundRow {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const refundId = Number(o.refundId ?? o.refund_id ?? o.id ?? idx + 1);
  const rawType = String(o.refundType ?? o.refund_type ?? defaultType).toUpperCase();
  const refundType: RefundTab =
    rawType.includes("SUBSCRIPTION")
      ? "SUBSCRIPTION_CANCELLATION"
      : rawType.includes("POINT")
      ? "POINT_REFUND"
      : "TRANSACTION_CANCELLATION";

  const requesterName = String(
    o.customer ?? o.requesterName ?? o.requester_name ?? o.vehicleOwnerName ?? "LODBOD Customer"
  );
  const orderNumber = String(
    o.orderNumber ?? o.order_number ?? o.referenceCode ?? o.reference_code ?? `REF-${refundId}`
  );
  const contactNumber = String(o.contactNumber ?? o.contact_number ?? o.phone ?? "—");
  const applicableCharge = Number(o.applicableCharges ?? o.applicableCharge ?? o.charge ?? 0);
  const refundableAmount = Number(
    o.refundableAmount ?? o.refundable_amount ?? o.amount ?? 0
  );

  const rawReasons = o.reasons ?? o.reason ?? [];
  const reasonsList = Array.isArray(rawReasons)
    ? rawReasons
        .map((r) =>
          typeof r === "string"
            ? r
            : r && typeof r === "object"
            ? String((r as Record<string, unknown>).label ?? (r as Record<string, unknown>).key ?? "")
            : ""
        )
        .filter(Boolean)
    : typeof rawReasons === "string" && rawReasons.trim()
    ? [rawReasons.trim()]
    : [];

  const statusRaw = String(o.refundStatus ?? o.status ?? "PENDING").toUpperCase();
  const status: RefundRequestDto["status"] =
    statusRaw === "ACCEPTED" || statusRaw === "APPROVED"
      ? "APPROVED"
      : statusRaw === "REJECTED" || statusRaw === "DECLINED" || statusRaw === "CANCELLED"
      ? "REJECTED"
      : statusRaw === "COMPLETED" || statusRaw === "PROCESSED"
      ? "PROCESSED"
      : "PENDING";

  return {
    refundId,
    refundType,
    requesterName,
    referenceCode: orderNumber,
    orderNumber,
    contactNumber,
    applicableCharge,
    refundableAmount,
    amount: refundableAmount,
    reason: reasonsList.join(", ") || "—",
    reasonsList,
    status,
    createdAt: String(o.submission_date ?? o.submissionDate ?? o.createdAt ?? o.created_at ?? ""),
  };
}

export function RefundRequestsView({ defaultTab }: { defaultTab?: RefundTab }) {
  const userProfile = useAppStore((s) => s.userProfile);
  const canPoint = hasPermission(userProfile, ["point:list_all", "refund_policy:list_all"]);
  const canApprove = hasPermission(userProfile, [
    "refund_policy:update",
    "refund_policy:list_all",
  ]);

  const [activeTab, setActiveTab] = useState<RefundTab>(
    defaultTab ?? "TRANSACTION_CANCELLATION"
  );
  const [rows, setRows] = useState<EnrichedRefundRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [detailRow, setDetailRow] = useState<EnrichedRefundRow | null>(null);
  const [actionTarget, setActionTarget] = useState<{
    row: EnrichedRefundRow;
    action: "APPROVED" | "REJECTED";
  } | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [processing, setProcessing] = useState(false);

  const fetchRefunds = useCallback(async () => {
    try {
      const [orderRes, subRes, pointRes] = await Promise.all([
        bffProxy<unknown>("order/refund-request"),
        bffProxy<unknown>("subscription/refund-request"),
        bffProxy<unknown>("payment/point-refund-request"),
      ]);
      const combined: EnrichedRefundRow[] = [
        ...unwrapList<unknown>(orderRes.data, ["refunds", "requests", "data"]).map((item, i) =>
          normalizeRefundRow(item, "TRANSACTION_CANCELLATION", i)
        ),
        ...unwrapList<unknown>(subRes.data, ["refunds", "requests", "data"]).map((item, i) =>
          normalizeRefundRow(item, "SUBSCRIPTION_CANCELLATION", i)
        ),
        ...unwrapList<unknown>(pointRes.data, ["refunds", "requests", "data"]).map((item, i) =>
          normalizeRefundRow(item, "POINT_REFUND", i)
        ),
      ];
      setRows(combined);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchRefunds();
  }, [fetchRefunds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (r.refundType !== activeTab) {
        return false;
      }
      if (!q) return true;
      return (
        String(r.refundId).includes(q) ||
        r.requesterName.toLowerCase().includes(q) ||
        r.orderNumber.toLowerCase().includes(q) ||
        r.contactNumber.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q)
      );
    });
  }, [rows, activeTab, search]);

  const handleConfirm = async () => {
    if (!actionTarget) return;
    setProcessing(true);
    try {
      const target = actionTarget.row;
      const isApproved = actionTarget.action === "APPROVED";
      const body = {
        refundId: target.refundId,
        id: target.refundId,
        refundIds: [target.refundId],
        status: actionTarget.action,
        declinedReason: !isApproved ? rejectionReason : undefined,
        rejectionReason: !isApproved ? rejectionReason : undefined,
      };
      const res =
        target.refundType === "SUBSCRIPTION_CANCELLATION"
          ? await bffProxy(`subscription/refund/${target.refundId}`, { method: "PUT", body })
          : target.refundType === "POINT_REFUND"
          ? await bffProxy(`payment/point-refund-request/${target.refundId}`, {
              method: "POST",
              body,
            })
          : await bffProxy("order/refunds/review", { method: "PUT", body });
      if (res.success) {
        message.success(
          `Refund request ${actionTarget.action.toLowerCase()} successfully.`
        );
        setRows((prev) =>
          prev.map((r) =>
            r.refundId === actionTarget.row.refundId && r.refundType === actionTarget.row.refundType
              ? { ...r, status: actionTarget.action }
              : r
          )
        );
      } else {
        message.error(res.error?.message ?? "Failed to update refund request.");
      }
    } finally {
      setProcessing(false);
      setActionTarget(null);
      setRejectionReason("");
    }
  };

  const columns: ColumnsType<EnrichedRefundRow> = [
    {
      title: "Refund Id",
      dataIndex: "refundId",
      key: "refundId",
      width: 95,
    },
    {
      title: "Submission Date",
      dataIndex: "createdAt",
      key: "submissionDate",
      render: (d: string) => formatDateOnly(d),
    },
    {
      title: "Order Number",
      dataIndex: "orderNumber",
      key: "orderNumber",
      render: (v: string) => <span style={{ fontWeight: 600 }}>{v}</span>,
    },
    {
      title: "Customer",
      dataIndex: "requesterName",
      key: "customer",
    },
    {
      title: "Contact Number",
      dataIndex: "contactNumber",
      key: "contactNumber",
    },
    {
      title: "Applicable Charge",
      dataIndex: "applicableCharge",
      key: "applicableCharge",
      render: (amt: number) => `NPR ${amt.toLocaleString()}`,
    },
    {
      title: "Refundable Amount",
      dataIndex: "refundableAmount",
      key: "refundableAmount",
      render: (amt: number) => <strong>NPR {amt.toLocaleString()}</strong>,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Reasons",
      key: "reasons",
      render: (_, r) =>
        r.reasonsList.length > 0 ? (
          <ul style={{ paddingLeft: 16, margin: 0 }}>
            {r.reasonsList.map((reason, idx) => (
              <li key={idx}>{reason}</li>
            ))}
          </ul>
        ) : (
          "—"
        ),
    },
    {
      title: "Action",
      key: "action",
      width: 220,
      render: (_, r) => (
        <Space size={4}>
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => setDetailRow(r)}
          >
            View
          </Button>
          {canApprove && r.status === "PENDING" && (
            <>
              <Button
                type="text"
                size="small"
                style={{ color: "#027A48" }}
                icon={<CheckOutlined />}
                onClick={() => setActionTarget({ row: r, action: "APPROVED" })}
              >
                Accept
              </Button>
              <Button
                type="text"
                size="small"
                danger
                icon={<CloseOutlined />}
                onClick={() => setActionTarget({ row: r, action: "REJECTED" })}
              >
                Reject
              </Button>
            </>
          )}
        </Space>
      ),
    },
  ];

  const tabItems = [
    { key: "TRANSACTION_CANCELLATION", label: "Transaction Cancellation Refund" },
    { key: "SUBSCRIPTION_CANCELLATION", label: "Subscription Cancellation Refund" },
    ...(canPoint ? [{ key: "POINT_REFUND", label: "Point Refund" }] : []),
  ];

  return (
    <div>
      <PageHeader
        title="Refund Request"
        subtitle="Review and process transaction, subscription, and point refund requests"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Refund Request" }]}
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => {
          setActiveTab(k as RefundTab);
          setSearch("");
        }}
        items={tabItems}
      />

      <DataTable<EnrichedRefundRow>
        rowKey={(r) => `${r.refundType}-${r.refundId}`}
        columns={columns}
        dataSource={filtered}
        loading={loading}
        scrollX={1250}
        searchValue={search}
        searchPlaceholder="Search refund ID, customer, order number, or reason..."
        onSearchChange={setSearch}
        onRefresh={() => {
          setLoading(true);
          void fetchRefunds();
        }}
      />

      <Modal
        open={Boolean(detailRow)}
        title={`Refund Request #${detailRow?.refundId ?? ""}`}
        onCancel={() => setDetailRow(null)}
        footer={[
          <Button key="close" type="primary" onClick={() => setDetailRow(null)}>
            Close
          </Button>,
        ]}
      >
        {detailRow && (
          <Descriptions bordered column={1} size="small">
            <Descriptions.Item label="Refund Id">{detailRow.refundId}</Descriptions.Item>
            <Descriptions.Item label="Order / Reference Number">
              {detailRow.orderNumber}
            </Descriptions.Item>
            <Descriptions.Item label="Customer">{detailRow.requesterName}</Descriptions.Item>
            <Descriptions.Item label="Contact Number">
              {detailRow.contactNumber}
            </Descriptions.Item>
            <Descriptions.Item label="Submission Date">
              {formatDateTime(detailRow.createdAt)}
            </Descriptions.Item>
            <Descriptions.Item label="Applicable Charge">
              NPR {detailRow.applicableCharge.toLocaleString()}
            </Descriptions.Item>
            <Descriptions.Item label="Refundable Amount">
              <strong>NPR {detailRow.refundableAmount.toLocaleString()}</strong>
            </Descriptions.Item>
            <Descriptions.Item label="Status">
              <StatusTag status={detailRow.status} />
            </Descriptions.Item>
            <Descriptions.Item label="Reasons">{detailRow.reason}</Descriptions.Item>
          </Descriptions>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(actionTarget)}
        title={
          actionTarget?.action === "APPROVED"
            ? "Accept Refund Request"
            : "Reject Refund Request"
        }
        description={
          actionTarget?.action === "APPROVED" ? (
            `Approve refund of NPR ${actionTarget.row.refundableAmount.toLocaleString()} for ${actionTarget.row.requesterName}?`
          ) : (
            <Space direction="vertical" style={{ width: "100%" }}>
              <span>Provide a reason for rejecting this refund request:</span>
              <Input.TextArea
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Reason for rejection..."
              />
            </Space>
          )
        }
        confirmText={actionTarget?.action === "APPROVED" ? "Accept Refund" : "Reject Refund"}
        danger={actionTarget?.action === "REJECTED"}
        loading={processing}
        onConfirm={() => void handleConfirm()}
        onCancel={() => {
          setActionTarget(null);
          setRejectionReason("");
        }}
      />
    </div>
  );
}

export default RefundRequestsView;
