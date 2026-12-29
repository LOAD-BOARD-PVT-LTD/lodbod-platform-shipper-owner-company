"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { Button, Form, Input, Select, Space, Tabs, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter, useSearchParams } from "next/navigation";
import { hasPermission, isPlatformAdmin, isShipper, isStaff } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { extractListTotal } from "@/features/orders/orderUtils";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { useDebouncedValue } from "@/features/shared/hooks/useDebouncedValue";
import AccessRestrictedCard from "@/features/shared/components/AccessRestrictedCard";
import { normalizePlatformUser, type NormalizedPlatformUser } from "./normalizers";
import { unwrapList } from "./utils";

type UserTabKey = "platform_users" | "staff_users";

export function UsersListView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const userProfile = useAppStore((s) => s.userProfile);

  const staffMode = isShipper(userProfile) || isStaff(userProfile);
  const adminUser = isPlatformAdmin(userProfile) || !staffMode;

  const paramTab = searchParams.get("tab");
  const activeTab: UserTabKey = staffMode
    ? "staff_users"
    : paramTab === "staff_users"
    ? "staff_users"
    : "platform_users";

  const [rows, setRows] = useState<NormalizedPlatformUser[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 350);
  const [roleFilter, setRoleFilter] = useState<string | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<NormalizedPlatformUser | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [filterForm] = Form.useForm();

  const canList = hasPermission(userProfile, "user:list_all");
  const canCreate = hasPermission(userProfile, "user:create");
  const canEdit = hasPermission(userProfile, "user:update");
  const canDelete = hasPermission(userProfile, "user:delete");
  const canView = hasPermission(userProfile, "user:detail");

  const fetchUsers = useCallback(async () => {
    if (!canList) return;
    try {
      const res =
        activeTab === "staff_users"
          ? await bffProxy<unknown>("users/shipper/list", {
              query: {
                page,
                limit: pageSize,
                search: debouncedSearch || undefined,
                roleCode: roleFilter,
              },
            })
          : await bffProxy<unknown>("users/new-user", {
              query: {
                page,
                limit: pageSize,
                search: debouncedSearch || undefined,
                roleCode: roleFilter,
              },
            });

      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, [
          "users",
          "shippers",
          "data",
          "items",
        ]).map(normalizePlatformUser);
        setRows(list);
        setTotal(res.meta?.total ?? extractListTotal(res.data, list.length));
      } else {
        message.error(res.error?.message ?? "Failed to load users.");
      }
    } finally {
      setLoading(false);
    }
  }, [canList, activeTab, page, pageSize, debouncedSearch, roleFilter]);

  useEffect(() => {
    if (!canList) return;
    void fetchUsers();
  }, [canList, fetchUsers]);

  const filteredRows = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return rows.filter((u) => {
      if (roleFilter && !u.roles?.some((r) => r.roleCode === roleFilter)) return false;
      if (!q) return true;
      const fullName = `${u.firstName} ${u.middleName ?? ""} ${u.lastName}`.toLowerCase();
      return (
        fullName.includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.contactNumber?.includes(q) ||
        (u.shipperName ?? "").toLowerCase().includes(q)
      );
    });
  }, [rows, debouncedSearch, roleFilter]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await bffProxy(`users/new-user/${deleteTarget.userId}`, {
        method: "DELETE",
      });
      if (res.success) {
        message.success("User deleted successfully.");
        setRows((prev) => prev.filter((u) => u.userId !== deleteTarget.userId));
        setTotal((t) => Math.max(0, t - 1));
      } else {
        message.error(res.error?.message ?? "Failed to delete user.");
      }
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleTabChange = (nextKey: string) => {
    const nextTab = nextKey as UserTabKey;
    setLoading(true);
    setPage(1);
    setSearch("");
    setRoleFilter(undefined);
    filterForm.resetFields();
    router.replace(`/users?tab=${nextTab}`);
  };

  const columns: ColumnsType<NormalizedPlatformUser> = [
    {
      title: "Name",
      key: "name",
      render: (_, r) => (
        <span style={{ fontWeight: 600 }}>
          {[r.firstName, r.middleName, r.lastName].filter(Boolean).join(" ") || "—"}
        </span>
      ),
    },
    {
      title: "Contact Number",
      dataIndex: "contactNumber",
      key: "contactNumber",
      render: (v?: string) => v || "—",
    },
    {
      title: "Role Name",
      key: "roleName",
      render: (_, r) => (
        <Space wrap size={[4, 4]}>
          {(r.roles ?? []).length > 0
            ? (r.roles ?? []).map((role) => (
                <Tag key={`${role.roleId}-${role.roleCode}`} color="orange">
                  {role.roleName}
                </Tag>
              ))
            : "—"}
        </Space>
      ),
    },
    ...(activeTab === "staff_users"
      ? [
          {
            title: "Shipper Name",
            key: "shipperName",
            render: (_: unknown, r: NormalizedPlatformUser) =>
              r.shipperName || r.company?.companyName || "—",
          },
        ]
      : []),
    {
      title: "Action",
      key: "action",
      width: 210,
      render: (_, r) => (
        <Space size={4}>
          {canDelete && (
            <Button
              type="text"
              danger
              size="small"
              icon={<DeleteOutlined />}
              onClick={() => setDeleteTarget(r)}
            >
              Delete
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
        </Space>
      ),
    },
  ];

  if (!canList) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission (user:list_all) to view the users directory." />
    );
  }

  const tabItems = [
    ...(adminUser && !staffMode
      ? [{ key: "platform_users", label: "Platform Users" }]
      : []),
    { key: "staff_users", label: "Staff Users" },
  ];

  return (
    <div>
      <PageHeader
        title={staffMode ? "Staff List" : "Users"}
        subtitle={
          staffMode
            ? "Manage dispatch coordinators and company staff accounts"
            : "Manage platform users and shipper staff accounts"
        }
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: staffMode ? "Staff" : "Users" }]}
        extra={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/users/create")}
            >
              {staffMode ? "+ Create New Staff" : "Create New Users"}
            </Button>
          )
        }
      />

      <Tabs activeKey={activeTab} onChange={handleTabChange} items={tabItems} />

      <DataTable<NormalizedPlatformUser>
        rowKey="userId"
        columns={columns}
        dataSource={filteredRows}
        loading={loading}
        total={search || roleFilter ? filteredRows.length : total}
        page={page}
        pageSize={pageSize}
        onPageChange={(nextP, nextSize) => {
          setLoading(true);
          setPage(nextP);
          setPageSize(nextSize);
        }}
        searchValue={search}
        searchPlaceholder="Search by name, contact number, or shipper..."
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        activeFilterCount={roleFilter ? 1 : 0}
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
          setPage(1);
          setFilterOpen(false);
        }}
        onReset={() => {
          filterForm.resetFields();
          setRoleFilter(undefined);
          setSearch("");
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
                { label: "Dispatch Coordinator", value: "STAFF_DISPATCH" },
              ]}
            />
          </Form.Item>
          <Form.Item name="keyword" label="Name / Contact Number">
            <Input
              placeholder="Filter by name or contact"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete User"
        description={`Are you sure you want to delete ${
          [deleteTarget?.firstName, deleteTarget?.lastName].filter(Boolean).join(" ") ||
          "this user"
        }?`}
        confirmText="Delete"
        danger
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default UsersListView;
