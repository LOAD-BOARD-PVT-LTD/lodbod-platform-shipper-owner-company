"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckOutlined,
  CloseOutlined,
  EyeOutlined } from "@ant-design/icons";
import { Button,
  Space,
  Tag,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { extractListTotal } from "@/features/orders/orderUtils";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { normalizePlatformUser } from "./normalizers";
import { formatDateOnly, unwrapList } from "./utils";
import { appMessage as message } from "@/core/theme/feedback";

interface ApprovalRow {
  userId: number;
  name: string;
  contactNumber: string;
  email: string;
  roleCode: string;
  isApproved: boolean;
  createdAt?: string;
}

export function AwaitingAccountApprovalView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const [rows, setRows] = useState<ApprovalRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [modalTarget, setModalTarget] = useState<{
    row: ApprovalRow;
    action: "approved" | "rejected";
  } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const canApprove = hasPermission(userProfile, ["account_approval:update", "account_approval:list_all"]);

  const fetchQueue = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("users/account-approval", {
        query: { page, limit: pageSize, search: search || undefined },
      });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, [
          "users",
          "awaitingAccountApproval",
          "data",
          "items",
        ]).map(normalizePlatformUser);
        const mapped: ApprovalRow[] = list
          .filter((u) => !u.isApproved || list.length <= 5)
          .map((u) => ({
            userId: u.userId,
            name:
              u.company?.companyName ||
              [u.firstName, u.middleName, u.lastName].filter(Boolean).join(" "),
            contactNumber: u.contactNumber,
            email: u.email,
            roleCode: u.roles?.[0]?.roleCode ?? "SHIPPER",
            isApproved: Boolean(u.isApproved),
            createdAt: u.createdAt,
          }));
        setRows(mapped);
        setTotal(res.meta?.total ?? extractListTotal(res.data, mapped.length));
      }
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, search]);

  useEffect(() => {
    void fetchQueue();
  }, [fetchQueue]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.contactNumber.includes(q) ||
        r.roleCode.toLowerCase().includes(q)
    );
  }, [rows, search]);

  const handleConfirm = async () => {
    if (!modalTarget) return;
    setActionLoading(true);
    try {
      const res = await bffProxy(`users/account-approval/${modalTarget.row.userId}`, {
        method: "POST",
        body: { status: modalTarget.action, isApproved: modalTarget.action === "approved" },
      });
      if (res.success) {
        message.success(
          `Account ${modalTarget.action === "approved" ? "approved" : "rejected"} successfully.`
        );
        setRows((prev) =>
          prev.map((r) =>
            r.userId === modalTarget.row.userId
              ? { ...r, isApproved: modalTarget.action === "approved" }
              : r
          )
        );
      } else {
        message.error(res.error?.message ?? "Action failed.");
      }
    } finally {
      setActionLoading(false);
      setModalTarget(null);
    }
  };

  const navigateToDetail = (row: ApprovalRow) => {
    if (row.roleCode === "SHIPPER") {
      router.push(`/shipper/details/${row.userId}`);
    } else if (row.roleCode === "VEHICLE_OWNER") {
      router.push(`/vehicle-owner/details/${row.userId}`);
    } else {
      router.push(`/users/details/${row.userId}`);
    }
  };

  const columns: ColumnsType<ApprovalRow> = [
    {
      title: "S.N.",
      key: "sn",
      width: 65,
      render: (_, __, idx) => (page - 1) * pageSize + idx + 1,
    },
    {
      title: "Full Name / Company",
      dataIndex: "name",
      key: "name",
      render: (name: string) => <span style={{ fontWeight: 600 }}>{name}</span>,
    },
    { title: "Contact Number", dataIndex: "contactNumber", key: "contactNumber" },
    {
      title: "User Role",
      dataIndex: "roleCode",
      key: "roleCode",
      render: (role: string) => <Tag color="blue">{role}</Tag>,
    },
    {
      title: "Status",
      key: "status",
      render: (_, r) => (
        <StatusTag status={r.isApproved ? "APPROVED" : "AWAITING_ADMIN"} />
      ),
    },
    {
      title: "Created At",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (d?: string) => formatDateOnly(d),
    },
    {
      title: "Action",
      key: "action",
      width: 240,
      render: (_, r) => (
        <Space>
          <Button
            type="text"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => navigateToDetail(r)}
          >
            View
          </Button>
          {canApprove && (
            <>
              <Button
                type="text"
                size="small"
                style={{ color: "#1a9c46" }}
                icon={<CheckOutlined />}
                onClick={() => setModalTarget({ row: r, action: "approved" })}
              >
                Accept
              </Button>
              <Button
                type="text"
                size="small"
                danger
                icon={<CloseOutlined />}
                onClick={() => setModalTarget({ row: r, action: "rejected" })}
              >
                Reject
              </Button>
            </>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Awaiting Account Approval"
        subtitle="Review newly registered Shipper and Vehicle Owner accounts before activation"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Awaiting Account Approval" }]}
      />

      <DataTable<ApprovalRow>
        rowKey="userId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        page={page}
        pageSize={pageSize}
        total={search ? filtered.length : total}
        onPageChange={(p, s) => {
          setPage(p);
          setPageSize(s);
        }}
        searchValue={search}
        searchPlaceholder="Search applicant name, phone, or role..."
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        onRefresh={() => {
          setLoading(true);
          void fetchQueue();
        }}
      />

      <ConfirmModal
        open={Boolean(modalTarget)}
        title={
          modalTarget?.action === "approved"
            ? "Approve Account"
            : "Reject Account"
        }
        description={
          modalTarget?.action === "approved"
            ? `Approve ${modalTarget.row.name} (${modalTarget.row.roleCode}) for LODBOD marketplace access?`
            : `Reject ${modalTarget?.row.name}'s account application?`
        }
        confirmText={modalTarget?.action === "approved" ? "Approve" : "Reject"}
        danger={modalTarget?.action === "rejected"}
        loading={actionLoading}
        onConfirm={() => void handleConfirm()}
        onCancel={() => setModalTarget(null)}
      />
    </div>
  );
}

export default AwaitingAccountApprovalView;
