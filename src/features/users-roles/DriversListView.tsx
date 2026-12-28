"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  EditOutlined,
  EyeOutlined,
  PlusOutlined } from "@ant-design/icons";
import { Button,
  Form,
  Select,
  Space,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { extractListTotal } from "@/features/orders/orderUtils";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { normalizeDriver, type NormalizedDriver } from "./normalizers";
import { unwrapList } from "./utils";
import { appMessage as message } from "@/core/theme/feedback";

export function DriversListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const [rows, setRows] = useState<NormalizedDriver[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [filterForm] = Form.useForm();

  const canCreate = hasPermission(userProfile, "driver:create");
  const canEdit = hasPermission(userProfile, "driver:update");
  const canView = hasPermission(userProfile, "driver:detail");

  const fetchDrivers = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("users/drivers", {
        query: { page, limit: pageSize, search: search || undefined, status: statusFilter },
      });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, ["drivers", "data", "items"]).map(
          normalizeDriver
        );
        setRows(list);
        setTotal(res.meta?.total ?? extractListTotal(res.data, list.length));
      } else {
        message.error(res.error?.message ?? "Failed to load drivers.");
      }
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, search, statusFilter]);

  useEffect(() => {
    void fetchDrivers();
  }, [fetchDrivers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((d) => {
      if (statusFilter && d.status !== statusFilter) return false;
      if (!q) return true;
      return (
        d.fullName?.toLowerCase().includes(q) ||
        d.contactNumber?.includes(q) ||
        d.licenseNumber?.toLowerCase().includes(q) ||
        (d.assignedVehicleNumber ?? "").toLowerCase().includes(q) ||
        (d.vehicleOwnerName ?? "").toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const columns: ColumnsType<NormalizedDriver> = [
    {
      title: "S.N.",
      key: "sn",
      width: 65,
      render: (_, __, idx) => (page - 1) * pageSize + idx + 1,
    },
    {
      title: "Name",
      dataIndex: "fullName",
      key: "fullName",
      render: (val: string, r) => (
        <span style={{ fontWeight: 600 }}>{val || `${r.firstName} ${r.lastName}`}</span>
      ),
    },
    {
      title: "Contact No.",
      dataIndex: "contactNumber",
      key: "contactNumber",
    },
    {
      title: "Assigned Vehicle",
      dataIndex: "assignedVehicleNumber",
      key: "assignedVehicleNumber",
      render: (v?: string | null) => v ?? "Unassigned",
    },
    {
      title: "Vehicle Owner",
      dataIndex: "vehicleOwnerName",
      key: "vehicleOwnerName",
      render: (v?: string) => v || "—",
    },
    {
      title: "Authorized to bid",
      dataIndex: "bidAuthority",
      key: "bidAuthority",
      render: (val?: boolean) => <StatusTag status={val ? "ACTIVE" : "INACTIVE"} />,
    },
    {
      title: "Points",
      dataIndex: "pointsBalance",
      key: "pointsBalance",
      render: (v?: number) => (v ?? 0).toLocaleString(),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => <StatusTag status={s} />,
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
              onClick={() => router.push(`/driver/details/${r.driverId}`)}
            >
              View
            </Button>
          )}
          {canEdit && (
            <Button
              type="text"
              size="small"
              icon={<EditOutlined />}
              onClick={() => router.push(`/driver/edit/${r.driverId}`)}
            >
              Edit
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Drivers"
        subtitle="Manage commercial drivers, licenses, and vehicle assignments"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Drivers" }]}
        extra={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/driver/create")}
            >
              Create Driver
            </Button>
          )
        }
      />

      <DataTable<NormalizedDriver>
        rowKey="driverId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        page={page}
        pageSize={pageSize}
        total={search || statusFilter ? filtered.length : total}
        onPageChange={(p, s) => {
          setPage(p);
          setPageSize(s);
        }}
        searchValue={search}
        searchPlaceholder="Search driver name, license, or phone..."
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        onOpenFilter={() => setFilterOpen(true)}
        onRefresh={() => {
          setLoading(true);
          void fetchDrivers();
        }}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Drivers"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setStatusFilter(filterForm.getFieldValue("status"));
          setPage(1);
          setFilterOpen(false);
        }}
        onReset={() => {
          filterForm.resetFields();
          setStatusFilter(undefined);
          setPage(1);
          setFilterOpen(false);
        }}
      >
        <Form form={filterForm} layout="vertical">
          <Form.Item name="status" label="Driver Status">
            <Select
              allowClear
              placeholder="Select status"
              options={[
                { label: "Active", value: "ACTIVE" },
                { label: "Pending", value: "PENDING" },
                { label: "Inactive", value: "INACTIVE" },
                { label: "Blocked", value: "BLOCKED" },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>
    </div>
  );
}

export default DriversListView;
