"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckOutlined,
  CloseOutlined } from "@ant-design/icons";
import { Button,
  Input,
  Space,
  Tabs,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { hasPermission } from "@/core/auth/rbac";
import type { RefundRequestDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateTime, unwrapList } from "@/features/users-roles/utils";
import { appMessage as message } from "@/core/theme/feedback";

type RefundTab = "TRANSACTION_CANCELLATION" | "SUBSCRIPTION_CANCELLATION" | "POINT_REFUND";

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
  const [rows, setRows] = useState<RefundRequestDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [actionTarget, setActionTarget] = useState<{
    row: RefundRequestDto;
    action: "APPROVED" | "REJECTED";
  } | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [processing, setProcessing] = useState(false);

  const fetchRefunds = useCallback(async () => {
    try {
      const [orderRes, subRes, pointRes] = await Promise.all([
        bffProxy<RefundRequestDto[]>("order/refund-request"),
        bffProxy<RefundRequestDto[]>("subscription/refund-request"),
        bffProxy<RefundRequestDto[]>("payment/point-refund-request"),
      ]);
      const combined = [
        ...unwrapList<RefundRequestDto>(orderRes.data, ["refunds", "requests"]),
        ...unwrapList<RefundRequestDto>(subRes.data, ["refunds", "requests"]),
        ...unwrapList<RefundRequestDto>(pointRes.data, ["refunds", "requests"]),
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
      if (r.refundType !== activeTab && rows.some((x) => x.refundType === activeTab)) {
        return false;
      }
      if (!q) return true;
      return (
        r.requesterName.toLowerCase().includes(q) ||
        r.referenceCode.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q)
      );
    });
  }, [rows, activeTab, search]);

  const handleConfirm = async () => {
    if (!actionTarget) return;
    setProcessing(true);
    try {
      const target = actionTarget.row;
      const body = {
        refundId: target.refundId,
        id: target.refundId,
        status: actionTarget.action,
        rejectionReason: actionTarget.action === "REJECTED" ? rejectionReason : undefined,
      };
      const res =
        target.refundType === "SUBSCRIPTION_CANCELLATION"
          ? await bffProxy("subscription/refund-request", { method: "PUT", body })
          : target.refundType === "POINT_REFUND"
          ? await bffProxy(`payment/point-refund-request/${target.refundId}`, {
              method: "POST",
              body,
            })
          : await bffProxy("order/refund-request", { method: "PUT", body });
      if (res.success) {
        message.success(
          `Refund request ${actionTarget.action.toLowerCase()} successfully.`
        );
        setRows((prev) =>
          prev.map((r) =>
            r.refundId === actionTarget.row.refundId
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

  const columns: ColumnsType<RefundRequestDto> = [
    { title: "ID", dataIndex: "refundId", key: "refundId", width: 70 },
    { title: "Requester", dataIndex: "requesterName", key: "requesterName" },
    { title: "Reference Code", dataIndex: "referenceCode", key: "referenceCode" },
    {
      title: "Refund Amount",
      dataIndex: "amount",
      key: "amount",
      render: (amt: number) => <strong>NPR {amt.toLocaleString()}</strong>,
    },
    { title: "Reason", dataIndex: "reason", key: "reason" },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Requested At",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (d: string) => formatDateTime(d),
    },
    {
      title: "Action",
      key: "action",
      width: 190,
      render: (_, r) =>
        canApprove && r.status === "PENDING" ? (
          <Space>
            <Button
              type="text"
              size="small"
              style={{ color: "#1a9c46" }}
              icon={<CheckOutlined />}
              onClick={() => setActionTarget({ row: r, action: "APPROVED" })}
            >
              Approve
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
          </Space>
        ) : (
          "—"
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
        title="Refund Requests"
        subtitle="Review and process transaction, subscription, and point refund requests"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Refund Requests" }]}
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => {
          setActiveTab(k as RefundTab);
          setSearch("");
        }}
        items={tabItems}
      />

      <DataTable<RefundRequestDto>
        rowKey="refundId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search requester, reference, or reason..."
        onSearchChange={setSearch}
        onRefresh={() => void fetchRefunds()}
      />

      <ConfirmModal
        open={Boolean(actionTarget)}
        title={
          actionTarget?.action === "APPROVED"
            ? "Approve Refund Request"
            : "Reject Refund Request"
        }
        description={
          actionTarget?.action === "APPROVED" ? (
            `Approve refund of NPR ${actionTarget.row.amount.toLocaleString()} for ${actionTarget.row.requesterName}?`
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
        confirmText={actionTarget?.action === "APPROVED" ? "Approve Refund" : "Reject Refund"}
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
