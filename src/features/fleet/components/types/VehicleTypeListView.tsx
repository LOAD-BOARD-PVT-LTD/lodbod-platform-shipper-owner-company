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
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { fleetApi } from "../../api/fleetApi";
import {
  normalizeVehicleType,
  type NormalizedVehicleType,
} from "../../api/fleetNormalizers";

export function VehicleTypeListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const [types, setTypes] = useState<NormalizedVehicleType[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftCategory, setDraftCategory] = useState("");
  const [appliedCategory, setAppliedCategory] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<NormalizedVehicleType | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canCreate =
    Boolean(userProfile) && hasPermission(userProfile, "vehicle_type:create");
  const canUpdate =
    Boolean(userProfile) && hasPermission(userProfile, "vehicle_type:update");
  const canDelete =
    Boolean(userProfile) && hasPermission(userProfile, "vehicle_type:delete");

  const fetchTypes = useCallback(async () => {
    const res = await fleetApi.listVehicleTypes({ page: 1, limit: 100 });
    if (res.success && res.data) {
      return unwrapList<unknown>(res.data, ["items", "vehicleTypes", "data"]).map(
        normalizeVehicleType
      );
    }
    return null;
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchTypes();
      if (list) setTypes(list);
    } finally {
      setLoading(false);
    }
  }, [fetchTypes]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await fetchTypes();
        if (active && list) setTypes(list);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchTypes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fc = appliedCategory.trim().toLowerCase();
    return types.filter((t) => {
      if (fc && !(t.categoryName ?? "").toLowerCase().includes(fc)) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        (t.categoryName ?? "").toLowerCase().includes(q)
      );
    });
  }, [types, search, appliedCategory]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fleetApi.deleteVehicleType(deleteTarget.vehicleTypeId);
      if (res.success) {
        message.success("Vehicle type deleted successfully");
        setDeleteTarget(null);
        await loadData();
      } else {
        message.error(res.error?.message || "Failed to delete vehicle type");
      }
    } finally {
      setDeleting(false);
    }
  };

  const columns: ColumnsType<NormalizedVehicleType> = [
    {
      title: "Vehicle Category",
      dataIndex: "categoryName",
      key: "categoryName",
      render: (val?: string) => val || "—",
    },
    {
      title: "Type Name",
      dataIndex: "name",
      key: "name",
      render: (val: string, r) => (
        <Link href={`/vehicle-type/details/${r.vehicleTypeId}`}>
          <Typography.Text strong>{val}</Typography.Text>
        </Link>
      ),
    },
    {
      title: "No. of Tires",
      key: "tireCount",
      render: (_, r) => r.tireCount ?? r.axleCount ?? "—",
    },
    {
      title: "Vehicle Capacity",
      key: "capacity",
      render: (_, r) =>
        r.capacity !== undefined ? `${r.capacity} ${r.unitName || "Ton"}` : "—",
    },
    {
      title: "Dimension",
      key: "dimension",
      children: [
        {
          title: "Length",
          key: "length",
          render: (_, r) =>
            r.lengthFt !== undefined ? `${r.lengthFt} ${r.dimensionUnitName || "ft"}` : "—",
        },
        {
          title: "Breadth",
          key: "breadth",
          render: (_, r) =>
            r.widthFt !== undefined ? `${r.widthFt} ${r.dimensionUnitName || "ft"}` : "—",
        },
        {
          title: "Height",
          key: "height",
          render: (_, r) =>
            r.heightFt !== undefined ? `${r.heightFt} ${r.dimensionUnitName || "ft"}` : "—",
        },
      ],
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
              onClick={() => router.push(`/vehicle-type/edit/${r.vehicleTypeId}`)}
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
        title="Vehicle Type"
        subtitle="Track, manage and create vehicle type."
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Vehicle Type" }]}
        extra={
          canCreate ? (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/vehicle-type/create")}
            >
              + Create New Vehicle Type
            </Button>
          ) : undefined
        }
      />

      <DataTable<NormalizedVehicleType>
        rowKey="vehicleTypeId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search vehicle types..."
        onSearchChange={setSearch}
        onOpenFilter={() => setFilterOpen(true)}
        activeFilterCount={appliedCategory ? 1 : 0}
        onRefresh={() => void loadData()}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Vehicle Type"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setAppliedCategory(draftCategory);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraftCategory("");
          setAppliedCategory("");
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="Vehicle Category">
            <Input
              placeholder="Filter by category..."
              value={draftCategory}
              onChange={(e) => setDraftCategory(e.target.value)}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Vehicle Type"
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

export default VehicleTypeListView;
