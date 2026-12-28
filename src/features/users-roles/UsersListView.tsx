"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  EditOutlined,
  EyeOutlined,
  PlusOutlined } from "@ant-design/icons";
import { Button,
  Form,
  Input,
  Select,
  Space,
  Switch,
  Tag,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission, isShipper, isStaff } from "@/core/auth/rbac";
import type { UserEntity } from "@/core/contracts/auth";
import { useAppStore } from "@/core/store/useAppStore";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { extractListTotal } from "@/features/orders/orderUtils";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { normalizePlatformUser } from "./normalizers";
import { unwrapList } from "./utils";
import { appMessage as message } from "@/core/theme/feedback";

export function UsersListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const [rows, setRows] = useState<UserEntity[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string | undefined>();
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toggleTarget, setToggleTarget] = useState<{ user: UserEntity; next: boolean } | null>(null);
  const [savingToggle, setSavingToggle] = useState(false);
  const [filterForm] = Form.useForm();

  const staffMode = isShipper(userProfile) || isStaff(userProfile);
  const canList = hasPermission(userProfile, "user:list_all");
  const canCreate = hasPermission(userProfile, "user:create");
  const canEdit = hasPermission(userProfile, "user:update");
  const canView = hasPermission(userProfile, "user:detail");

  const fetchUsers = useCallback(async () => {
    if (!canList) return;
    try {
      const res = await bffProxy<unknown>("users/platform-admins", {
        query: {
          page,
          limit: pageSize,
          search: search || undefined,
          roleCode: roleFilter,
          status: statusFilter,
        },
      });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, ["users", "data", "items"]).map(
          normalizePlatformUser
        );
        setRows(list);
        setTotal(res.meta?.total ?? extractListTotal(res.data, list.length));
      } else {
        message.error(res.error?.message ?? "Failed to load users.");
      }
    } finally {
      setLoading(false);
    }
  }, [canList, page, pageSize, search, roleFilter, statusFilter]);

  useEffect(() => {
    if (!canList) return;
    void fetchUsers();
  }, [canList, fetchUsers]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((u) => {
      if (roleFilter && !u.roles?.some((r) => r.roleCode === roleFilter)) return false;
      if (statusFilter === "APPROVED" && !u.isApproved) return false;
      if (statusFilter === "PENDING" && u.isApproved) return false;
      if (!q) return true;
      const fullName = `${u.firstName} ${u.middleName ?? ""} ${u.lastName}`.toLowerCase();
      return (
        fullName.includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.contactNumber?.includes(q)
      );
    });
  }, [rows, search, roleFilter, statusFilter]);

  const handleConfirmToggle = async () => {
    if (!toggleTarget) return;
    setSavingToggle(true);
    try {
      const res = await bffProxy(`users/${toggleTarget.user.userId}`, {
        method: "PUT",
        body: { isApproved: toggleTarget.next, isActive: toggleTarget.next },
      });
      if (res.success) {
        setRows((prev) =>
          prev.map((u) =>
            u.userId === toggleTarget.user.userId
              ? { ...u, isApproved: toggleTarget.next }
              : u
          )
        );
        message.success("User status updated.");
      } else {
        message.error(res.error?.message ?? "Failed to update status.");
      }
    } finally {
      setSavingToggle(false);
      setToggleTarget(null);
    }
  };

  const columns: ColumnsType<UserEntity> = [
    {
      title: "S.N.",
      key: "sn",
      width: 65,
      render: (_, __, idx) => (page - 1) * pageSize + idx + 1,
    },
    {
      title: "Full Name",
      key: "name",
      render: (_, r) =>
        [r.firstName, r.middleName, r.lastName].filter(Boolean).join(" ") || "—",
    },
    {
      title: "Email",
      dataIndex: "email",
      key: "email",
    },
    {
      title: "Contact Number",
      dataIndex: "contactNumber",
      key: "contactNumber",
    },
    {
      title: "Role",
      key: "roles",
      render: (_, r) => (
        <Space wrap>
          {(r.roles ?? []).map((role) => (
            <Tag key={role.roleId} color="orange">
              {role.roleName}
            </Tag>
          ))}
        </Space>
      ),
    },
    {
      title: "Approval",
      key: "approval",
      render: (_, r) => (
        <StatusTag status={r.isApproved ? "APPROVED" : "PENDING"} />
      ),
    },
    {
      title: "Active",
      key: "active",
      render: (_, r) => (
        <Switch
          size="small"
          checked={Boolean(r.isApproved)}
          disabled={!canEdit}
          onChange={(checked) => setToggleTarget({ user: r, next: checked })}
        />
      ),
    },
    {
      title: "Action",
      key: "action",
      width: 150,
      render: (_, r) => (
        <Space>
          {canView && (
            <Button
              type="text"
              size="small"
              icon={<EyeOutlined />}
              onClick={() => router.push(`/users/details/${r.userId}`)}
            >
              View
            </Button>
          )}
          {canEdit && (
            <Button
              type="text"
              size="small"
              icon={<EditOutlined />}
              onClick={() => router.push(`/users/edit/${r.userId}`)}
            >
              Edit
            </Button>
          )}
        </Space>
      ),
    },
  ];

  if (!canList) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission (user:list_all) to view the users directory." />
    );
  }

  return (
    <div>
      <PageHeader
        title={staffMode ? "Staff Management" : "Users & Platform Admins"}
        subtitle={
          staffMode
            ? "Manage dispatch coordinators and company staff accounts"
            : "Manage platform administrators, staff, and system user access"
        }
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: staffMode ? "Staff" : "Users" }]}
        extra={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/users/create")}
            >
              Create {staffMode ? "Staff" : "User"}
            </Button>
          )
        }
      />

      <DataTable<UserEntity>
        rowKey="userId"
        columns={columns}
        dataSource={filteredRows}
        loading={loading}
        total={search || roleFilter || statusFilter ? filteredRows.length : total}
        page={page}
        pageSize={pageSize}
        onPageChange={(nextP, nextSize) => {
          setPage(nextP);
          setPageSize(nextSize);
        }}
        searchValue={search}
        searchPlaceholder="Search by name, email, or phone..."
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        onOpenFilter={() => setFilterOpen(true)}
        onRefresh={() => {
          setLoading(true);
          void fetchUsers();
        }}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Users"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          const vals = filterForm.getFieldsValue();
          setRoleFilter(vals.roleCode);
          setStatusFilter(vals.status);
          setPage(1);
          setFilterOpen(false);
        }}
        onReset={() => {
          filterForm.resetFields();
          setRoleFilter(undefined);
          setStatusFilter(undefined);
          setPage(1);
          setFilterOpen(false);
        }}
      >
        <Form form={filterForm} layout="vertical">
          <Form.Item name="roleCode" label="Role">
            <Select
              allowClear
              placeholder="Select role"
              options={[
                { label: "Platform Admin", value: "PLATFORM_ADMIN" },
                { label: "Shipper", value: "SHIPPER" },
                { label: "Vehicle Owner", value: "VEHICLE_OWNER" },
                { label: "Dispatch Coordinator", value: "STAFF_DISPATCH" },
              ]}
            />
          </Form.Item>
          <Form.Item name="status" label="Approval Status">
            <Select
              allowClear
              placeholder="Select status"
              options={[
                { label: "Approved", value: "APPROVED" },
                { label: "Pending", value: "PENDING" },
              ]}
            />
          </Form.Item>
          <Form.Item name="keyword" label="Contact / Email">
            <Input
              placeholder="Filter email or contact"
              onChange={(e) => setSearch(e.target.value)}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>

      <ConfirmModal
        open={Boolean(toggleTarget)}
        title="Confirm User Status Change"
        description={`Are you sure you want to ${
          toggleTarget?.next ? "activate" : "deactivate"
        } ${toggleTarget?.user.firstName ?? ""} ${toggleTarget?.user.lastName ?? ""}?`}
        confirmText="Update Status"
        loading={savingToggle}
        onConfirm={() => void handleConfirmToggle()}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}

export default UsersListView;
