"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckOutlined, CloseOutlined, EyeOutlined } from "@ant-design/icons";
import { Button, Form, Select, Space, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { extractListTotal } from "@/features/orders/orderUtils";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { normalizePlatformUser } from "./normalizers";
import { formatDateOnly, unwrapList } from "./utils";

interface ApprovalRow {
  userId: number;
  driverId?: number;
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
  const [roleFilter, setRoleFilter] = useState<string | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [filterForm] = Form.useForm();
  const [modalTarget, setModalTarget] = useState<{
    row: ApprovalRow;
    action: "approved" | "rejected";
  } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const canList = hasPermission(userProfile, [
    "account_approval:list_all",
    "account_approval:update",
  ]);
  const canApprove = hasPermission(userProfile, [
    "account_approval:update",
    "account_approval:list_all",
  ]);

  const fetchQueue = useCallback(async () => {
    if (!canList) return;
    try {
      const res = await bffProxy<unknown>("users/account-approval", {
        query: {
          page,
          limit: pageSize,
          search: search || undefined,
          role: roleFilter,
        },
      });
      if (res.success && res.data) {
        const rawList = unwrapList<Record<string, unknown>>(res.data, [
          "users",
          "awaitingAccountApproval",
          "data",
          "items",
        ]);
        const mapped: ApprovalRow[] = rawList
          .map((raw) => {
            const u = normalizePlatformUser(raw);
            const vo = raw.vehicleOwner as Record<string, unknown> | undefined;
            const drv = raw.driver as Record<string, unknown> | undefined;
            const isCompany = vo?.vehicleOwnerCategory === "COMPANY";
            const name =
              (isCompany ? u.company?.companyName : undefined) ||
              u.company?.companyName ||
              [u.firstName, u.middleName, u.lastName].filter(Boolean).join(" ") ||
              "N/A";
            return {
              userId: u.userId,
              driverId: drv?.driverId ? Number(drv.driverId) : undefined,
              name,
              contactNumber: u.contactNumber,
              email: u.email,
              roleCode: u.roles?.[0]?.roleCode ?? "SHIPPER",
              isApproved: Boolean(u.isApproved),
              createdAt: u.createdAt,
            };
          })
          .filter((u) => !u.isApproved || rawList.length <= 5);
        setRows(mapped);
        setTotal(res.meta?.total ?? extractListTotal(res.data, mapped.length));
      } else {
        message.error(res.error?.message ?? "Failed to load approval queue.");
      }
    } finally {
      setLoading(false);
    }
  }, [canList, page, pageSize, search, roleFilter]);

  useEffect(() => {
    void fetchQueue();
  }, [fetchQueue]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (roleFilter && r.roleCode !== roleFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.contactNumber.includes(q) ||
        r.roleCode.toLowerCase().includes(q)
      );
    });
  }, [rows, search, roleFilter]);

  const handleConfirm = async () => {
    if (!modalTarget) return;
    setActionLoading(true);
    try {
      const res = await bffProxy(`users/account-approval/${modalTarget.row.userId}`, {
        method: "POST",
        body: {
          status: modalTarget.action,
          isApproved: modalTarget.action === "approved",
        },
      });
      if (res.success) {
        message.success(
          `Account ${modalTarget.action === "approved" ? "approved" : "rejected"} successfully.`
        );
        setRows((prev) => prev.filter((r) => r.userId !== modalTarget.row.userId));
        setTotal((t) => Math.max(0, t - 1));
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
    } else if (row.roleCode === "DRIVER") {
      router.push(`/driver/details/${row.driverId ?? row.userId}`);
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
      title: "Full Name",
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
        <Space size={4}>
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
                style={{ color: "#1a9c46", fontWeight: 600 }}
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

  if (!canList) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission (account_approval:list_all) to view awaiting account approvals." />
    );
  }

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
        total={search || roleFilter ? filtered.length : total}
        onPageChange={(p, s) => {
          setLoading(true);
          setPage(p);
          setPageSize(s);
        }}
        searchValue={search}
        searchPlaceholder="Search applicant name, phone, or role..."
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        activeFilterCount={roleFilter ? 1 : 0}
        onOpenFilter={() => setFilterOpen(true)}
        onRefresh={() => {
          setLoading(true);
          void fetchQueue();
        }}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Accounts"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setRoleFilter(filterForm.getFieldValue("roleCode"));
          setPage(1);
          setFilterOpen(false);
        }}
        onReset={() => {
          filterForm.resetFields();
          setRoleFilter(undefined);
          setPage(1);
          setFilterOpen(false);
        }}
      >
        <Form form={filterForm} layout="vertical">
          <Form.Item name="roleCode" label="User Role">
            <Select
              allowClear
              placeholder="Select role"
              options={[
                { label: "Shipper", value: "SHIPPER" },
                { label: "Vehicle Owner", value: "VEHICLE_OWNER" },
                { label: "Driver", value: "DRIVER" },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>

      <ConfirmModal
        open={Boolean(modalTarget)}
        title={modalTarget?.action === "approved" ? "Approve Account" : "Reject Account"}
        description={
          modalTarget?.action === "approved"
            ? "Are you sure you want to approve this account?"
            : "Are you sure you want to reject this account?"
        }
        confirmText={modalTarget?.action === "approved" ? "Accept" : "Reject"}
        danger={modalTarget?.action === "rejected"}
        loading={actionLoading}
        onConfirm={() => void handleConfirm()}
        onCancel={() => setModalTarget(null)}
      />
    </div>
  );
}

export default AwaitingAccountApprovalView;
