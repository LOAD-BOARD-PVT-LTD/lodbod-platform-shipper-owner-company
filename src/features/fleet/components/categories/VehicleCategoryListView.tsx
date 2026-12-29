"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { Button, Form, Input, Space, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { VehicleCategory } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { fleetApi } from "../../api/fleetApi";
import { normalizeVehicleCategory } from "../../api/fleetNormalizers";

export function VehicleCategoryListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [appliedName, setAppliedName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<VehicleCategory | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canCreate =
    Boolean(userProfile) && hasPermission(userProfile, "vehicle_category:create");
  const canUpdate =
    Boolean(userProfile) && hasPermission(userProfile, "vehicle_category:update");
  const canDelete =
    Boolean(userProfile) && hasPermission(userProfile, "vehicle_category:delete");

  const fetchCategories = useCallback(async () => {
    const res = await fleetApi.listVehicleCategories({ page: 1, limit: 100 });
    if (res.success && res.data) {
      return unwrapList<unknown>(res.data, [
        "items",
        "vehicleCategories",
        "categories",
        "data",
      ]).map(normalizeVehicleCategory);
    }
    return null;
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchCategories();
      if (list) setCategories(list);
    } finally {
      setLoading(false);
    }
  }, [fetchCategories]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await fetchCategories();
        if (active && list) setCategories(list);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchCategories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fn = appliedName.trim().toLowerCase();
    return categories.filter((c) => {
      if (fn && !c.name.toLowerCase().includes(fn)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [categories, search, appliedName]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fleetApi.deleteVehicleCategory(deleteTarget.vehicleCategoryId);
      if (res.success) {
        message.success("Vehicle category deleted successfully");
        setDeleteTarget(null);
        await loadData();
      } else {
        message.error(res.error?.message || "Failed to delete category");
      }
    } finally {
      setDeleting(false);
    }
  };

  const columns: ColumnsType<VehicleCategory> = [
    {
      title: "Category Name",
      dataIndex: "name",
      key: "name",
      render: (val: string, r) => (
        <Link href={`/vehicle-category/details/${r.vehicleCategoryId}`}>
          <Typography.Text strong>{val}</Typography.Text>
        </Link>
      ),
    },
    {
      title: "Description",
      dataIndex: "description",
      key: "description",
      render: (val?: string) => val || "—",
    },
    {
      title: "Action",
      key: "actions",
      width: 180,
      render: (_, r) => (
        <Space size={4}>
          {canUpdate && (
            <Button
              type="link"
              size="small"
              icon={<EditOutlined />}
              onClick={() => router.push(`/vehicle-category/edit/${r.vehicleCategoryId}`)}
            >
              Edit
            </Button>
          )}
          {canDelete && (
            <Button
              type="link"
              size="small"
              danger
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

  return (
    <div>
      <PageHeader
        title="Vehicle Category"
        subtitle="Track, manage and create vehicle category"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Vehicle Category" }]}
        extra={
          canCreate ? (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/vehicle-category/create")}
            >
              + Create New Vehicle Category
            </Button>
          ) : undefined
        }
      />

      <DataTable<VehicleCategory>
        rowKey="vehicleCategoryId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search categories..."
        onSearchChange={setSearch}
        onOpenFilter={() => setFilterOpen(true)}
        activeFilterCount={appliedName ? 1 : 0}
        onRefresh={() => void loadData()}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Vehicle Category"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setAppliedName(draftName);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraftName("");
          setAppliedName("");
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="Category Name">
            <Input
              placeholder="Filter by category name..."
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Vehicle Category"
        description={`Are you sure you want to delete "${deleteTarget?.name}"?`}
        danger
        confirmText="Delete"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default VehicleCategoryListView;
