"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DeleteOutlined,
  PlusOutlined,
  SafetyCertificateOutlined } from "@ant-design/icons";
import { Button,
  Space,
  Tabs,
  Tag,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission, isShipper, isStaff } from "@/core/auth/rbac";
import type { RoleDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { unwrapList } from "./utils";
import { appMessage as message } from "@/core/theme/feedback";

export function RolesListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const staffOrShipper = isShipper(userProfile) || isStaff(userProfile);

  const [activeTab, setActiveTab] = useState<string>(
    staffOrShipper ? "shipper_roles" : "platform_roles"
  );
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
  const canViewPermissions = hasPermission(userProfile, ["role:detail", "role:update", "role:list_all"]);

  const fetchRoles = useCallback(async () => {
    if (!canList) return;
    try {
      const res = await bffProxy<RoleDto[]>("roles", {
        query: {
          page: 1,
          limit: 100,
          staffRole: activeTab === "shipper_roles" ? true : undefined,
        },
      });
      if (res.success && res.data) {
        setRoles(unwrapList<RoleDto>(res.data, ["roles"]));
      }
    } finally {
      setLoading(false);
    }
  }, [canList, activeTab]);

  useEffect(() => {
    if (!canList) return;
    void fetchRoles();
  }, [canList, fetchRoles]);

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roles.filter((r) => {
      if (activeTab === "shipper_roles" && !r.roleCode.startsWith("STAFF_") && r.systemDefault === 1) {
        return false;
      }
      if (!q) return true;
      return (
        r.roleName.toLowerCase().includes(q) ||
        r.roleCode.toLowerCase().includes(q)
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
        message.error(res.error?.message ?? "Role is associated with active users.");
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
      width: 65,
      render: (_, __, idx) => (page - 1) * pageSize + idx + 1,
    },
    {
      title: "Role Name",
      dataIndex: "roleName",
      key: "roleName",
      render: (name: string, r) => (
        <Space>
          <span style={{ fontWeight: 600 }}>{name}</span>
          {r.systemDefault === 1 && <Tag color="blue">System</Tag>}
        </Space>
      ),
    },
    {
      title: "Role Code",
      dataIndex: "roleCode",
      key: "roleCode",
      render: (code: string) => <Tag>{code}</Tag>,
    },
    {
      title: "Permissions",
      key: "permCount",
      render: (_, r) => `${r.permissions?.length ?? 0} permissions`,
    },
    {
      title: "Users",
      dataIndex: "userCount",
      key: "userCount",
      render: (c?: number) => c ?? 0,
    },
    {
      title: "Action",
      key: "action",
      width: 220,
      render: (_, r) => (
        <Space>
          {canViewPermissions && (
            <Button
              type="link"
              size="small"
              icon={<SafetyCertificateOutlined />}
              onClick={() => router.push(`/roles/permissions/${r.roleId}`)}
            >
              Permissions
            </Button>
          )}
          {canDelete && r.systemDefault === 0 && (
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
    ...(!staffOrShipper
      ? [{ key: "platform_roles", label: "Platform Roles" }]
      : []),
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
        title="Roles & Permissions"
        subtitle="Create custom roles and manage granular RBAC permission matrices"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Roles & Permissions" }]}
        extra={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/roles/create")}
            >
              Create New Role
            </Button>
          )
        }
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => {
          setActiveTab(k);
          setPage(1);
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
        onRefresh={() => void fetchRoles()}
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
