"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { DeleteOutlined, EyeOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, Space, Tabs } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter, useSearchParams } from "next/navigation";
import { hasPermission, isShipper, isStaff } from "@/core/auth/rbac";
import type { RoleDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { unwrapList } from "./utils";

type RoleTabKey = "platform_roles" | "shipper_roles";

export function RolesListView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const userProfile = useAppStore((s) => s.userProfile);
  const staffOrShipper = isShipper(userProfile) || isStaff(userProfile);

  const paramTab = searchParams.get("tab");
  const activeTab: RoleTabKey = staffOrShipper
    ? "shipper_roles"
    : paramTab === "shipper_roles"
    ? "shipper_roles"
    : "platform_roles";

  const [roles, setRoles] = useState<RoleDto[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<RoleDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canList = hasPermission(userProfile, "role:list_all");
  const canCreate = hasPermission(userProfile, "role:create");
  const canDelete = hasPermission(userProfile, "role:delete");
  const canViewPermissions = hasPermission(userProfile, [
    "role:detail",
    "role:update",
    "role:list_all",
  ]);

  const fetchRoles = useCallback(async () => {
    if (!canList) return;
    try {
      const res = await bffProxy<unknown>("roles/created", {
        query: {
          page: 1,
          limit: 100,
          search: search || undefined,
          staffRole: activeTab === "shipper_roles" ? true : undefined,
        },
      });
      if (res.success && res.data) {
        setRoles(unwrapList<RoleDto>(res.data, ["roles", "data", "items"]));
      } else {
        message.error(res.error?.message ?? "Failed to load roles.");
      }
    } finally {
      setLoading(false);
    }
  }, [canList, activeTab, search]);

  useEffect(() => {
    void fetchRoles();
  }, [fetchRoles]);

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roles.filter((r) => {
      if (r.systemDefault === 1) return false;
      if (activeTab === "shipper_roles" && r.roleCode && !r.roleCode.startsWith("STAFF_")) {
        // In Rust, staffRole=true filters server-side; in mock mode keep STAFF_ or custom shipper roles
        if (r.roleCode === "PLATFORM_ADMIN") return false;
      }
      if (activeTab === "platform_roles" && r.roleCode?.startsWith("STAFF_")) {
        return false;
      }
      if (!q) return true;
      return (
        r.roleName.toLowerCase().includes(q) ||
        (r.roleCode ?? "").toLowerCase().includes(q)
      );
    });
  }, [roles, activeTab, search]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await bffProxy(`roles/${deleteTarget.roleId}`, { method: "DELETE" });
      if (res.success) {
        message.success("Role deleted successfully.");
        setRoles((prev) => prev.filter((r) => r.roleId !== deleteTarget.roleId));
      } else {
        message.error(res.error?.message ?? "The role is still associated with users!");
      }
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const columns: ColumnsType<RoleDto> = [
    {
      title: "S.N.",
      key: "sn",
      width: 75,
      render: (_, __, idx) => (page - 1) * pageSize + idx + 1,
    },
    {
      title: "Roles",
      dataIndex: "roleName",
      key: "roleName",
      render: (name: string) => <span style={{ fontWeight: 600 }}>{name}</span>,
    },
    {
      title: "Action",
      key: "action",
      width: 190,
      render: (_, r) => (
        <Space size={4}>
          {canViewPermissions && (
            <Button
              type="text"
              size="small"
              icon={<EyeOutlined />}
              style={{ color: "#F37847", fontWeight: 600 }}
              onClick={() => router.push(`/roles/permissions/${r.roleId}`)}
            >
              View
            </Button>
          )}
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
        </Space>
      ),
    },
  ];

  const tabItems = [
    ...(!staffOrShipper ? [{ key: "platform_roles", label: "Platform Roles" }] : []),
    { key: "shipper_roles", label: "Shipper Roles" },
  ];

  if (!canList) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission (role:list_all) to view roles and permissions." />
    );
  }

  return (
    <div>
      <PageHeader
        title="Roles"
        subtitle="Create custom roles and manage granular RBAC permission matrices"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Roles" }]}
        extra={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/roles/create")}
            >
              + Create New Roles
            </Button>
          )
        }
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => {
          const next = k as RoleTabKey;
          setLoading(true);
          setPage(1);
          setSearch("");
          router.replace(`/roles?tab=${next}`);
        }}
        items={tabItems}
      />

      <DataTable<RoleDto>
        rowKey="roleId"
        columns={columns}
        dataSource={filteredRoles}
        loading={loading}
        page={page}
        pageSize={pageSize}
        total={filteredRoles.length}
        onPageChange={(p, s) => {
          setPage(p);
          setPageSize(s);
        }}
        searchValue={search}
        searchPlaceholder="Search roles..."
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        onRefresh={() => {
          setLoading(true);
          void fetchRoles();
        }}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Role"
        description={`Are you sure you want to delete role "${deleteTarget?.roleName}"?`}
        confirmText="Delete Role"
        danger
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default RolesListView;
