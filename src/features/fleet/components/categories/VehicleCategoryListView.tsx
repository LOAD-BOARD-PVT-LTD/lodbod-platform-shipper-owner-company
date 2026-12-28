"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  PlusOutlined } from "@ant-design/icons";
import { Button,
  Space,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import type { VehicleCategory } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/users-roles/utils";
import { fleetApi } from "../../api/fleetApi";
import { normalizeVehicleCategory } from "../../api/fleetNormalizers";
import { formatDualDate } from "../../utils/plateNumber";
import { appMessage as message } from "@/core/theme/feedback";

export function VehicleCategoryListView() {
  const router = useRouter();
  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<VehicleCategory | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fleetApi.listVehicleCategories({ page: 1, limit: 100 });
      if (res.success && res.data) {
        setCategories(
          unwrapList<unknown>(res.data, ["items", "categories", "data"]).map(
            normalizeVehicleCategory
          )
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fleetApi.listVehicleCategories({ page: 1, limit: 100 });
        if (active && res.success && res.data) {
          setCategories(
            unwrapList<unknown>(res.data, ["items", "categories", "data"]).map(
              normalizeVehicleCategory
            )
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.description ?? "").toLowerCase().includes(q)
    );
  }, [categories, search]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fleetApi.deleteVehicleCategory(deleteTarget.vehicleCategoryId);
      if (res.success) {
        message.success("Vehicle category deleted");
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
      render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
    },
    {
      title: "Description",
      dataIndex: "description",
      key: "description",
      render: (val?: string) => val || "—",
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (val?: string) => <StatusTag status={val || "ACTIVE"} />,
    },
    {
      title: "Created At",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (val?: string) => formatDualDate(val),
    },
    {
      title: "Actions",
      key: "actions",
      width: 220,
      render: (_, r) => (
        <Space size={4}>
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            style={{ color: color.PRIMARY, fontWeight: 600 }}
            onClick={() => router.push(`/vehicle-category/details/${r.vehicleCategoryId}`)}
          >
            View
          </Button>
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={() => router.push(`/vehicle-category/edit/${r.vehicleCategoryId}`)}
          >
            Edit
          </Button>
          <Button
            type="link"
            size="small"
            danger
            icon={<DeleteOutlined />}
            onClick={() => setDeleteTarget(r)}
          >
            Delete
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Vehicle Categories"
        subtitle="Manage commercial truck and carrier categories"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Vehicle Categories" }]}
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => router.push("/vehicle-category/create")}
          >
            Create Category
          </Button>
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
        onRefresh={() => void loadData()}
      />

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
