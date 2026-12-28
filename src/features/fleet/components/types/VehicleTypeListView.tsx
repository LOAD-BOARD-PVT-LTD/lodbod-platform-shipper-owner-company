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
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/users-roles/utils";
import { fleetApi } from "../../api/fleetApi";
import {
  normalizeVehicleType,
  type NormalizedVehicleType,
} from "../../api/fleetNormalizers";
import { appMessage as message } from "@/core/theme/feedback";

export function VehicleTypeListView() {
  const router = useRouter();
  const [types, setTypes] = useState<NormalizedVehicleType[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<NormalizedVehicleType | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fleetApi.listVehicleTypes({ page: 1, limit: 100 });
      if (res.success && res.data) {
        setTypes(
          unwrapList<unknown>(res.data, ["items", "vehicleTypes", "data"]).map(
            normalizeVehicleType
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
        const res = await fleetApi.listVehicleTypes({ page: 1, limit: 100 });
        if (active && res.success && res.data) {
          setTypes(
            unwrapList<unknown>(res.data, ["items", "vehicleTypes", "data"]).map(
              normalizeVehicleType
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
    if (!q) return types;
    return types.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.categoryName ?? "").toLowerCase().includes(q)
    );
  }, [types, search]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fleetApi.deleteVehicleType(deleteTarget.vehicleTypeId);
      if (res.success) {
        message.success("Vehicle type deleted");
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
      render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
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
      title: "Dimension (L × B × H)",
      key: "dims",
      render: (_, r) =>
        r.lengthFt && r.widthFt && r.heightFt
          ? `${r.lengthFt} × ${r.widthFt} × ${r.heightFt} ft`
          : "—",
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (val?: string) => <StatusTag status={val || "ACTIVE"} />,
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
            onClick={() => router.push(`/vehicle-type/details/${r.vehicleTypeId}`)}
          >
            View
          </Button>
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={() => router.push(`/vehicle-type/edit/${r.vehicleTypeId}`)}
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
        title="Vehicle Types"
        subtitle="Configure payload capacities, axle counts, and cargo box dimensions"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Vehicle Types" }]}
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => router.push("/vehicle-type/create")}
          >
            Create Vehicle Type
          </Button>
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
        onRefresh={() => void loadData()}
      />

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
