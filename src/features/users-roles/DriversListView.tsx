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
import type { DriverDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly, unwrapList } from "./utils";
import { appMessage as message } from "@/core/theme/feedback";

export function DriversListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const [rows, setRows] = useState<DriverDto[]>([]);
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
      const res = await bffProxy<DriverDto[]>("users/driver", {
        query: { page, limit: pageSize, search: search || undefined, status: statusFilter },
      });
      if (res.success && res.data) {
        setRows(unwrapList<DriverDto>(res.data, ["drivers"]));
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
        (d.assignedVehicleNumber ?? "").toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const columns: ColumnsType<DriverDto> = [
    {
      title: "S.N.",
      key: "sn",
      width: 65,
      render: (_, __, idx) => (page - 1) * pageSize + idx + 1,
    },
    {
      title: "Driver Name",
      dataIndex: "fullName",
      key: "fullName",
      render: (val: string, r) => val || `${r.firstName} ${r.lastName}`,
    },
    {
      title: "Contact Number",
      dataIndex: "contactNumber",
      key: "contactNumber",
    },
    {
      title: "License No.",
      dataIndex: "licenseNumber",
      key: "licenseNumber",
    },
    {
      title: "License Expiry",
      dataIndex: "licenseExpiry",
      key: "licenseExpiry",
      render: (d?: string | null) => formatDateOnly(d),
    },
    {
      title: "Assigned Vehicle",
      dataIndex: "assignedVehicleNumber",
      key: "assignedVehicleNumber",
      render: (v?: string | null) => v ?? "Unassigned",
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "TQMS",
      dataIndex: "tqmsStatus",
      key: "tqmsStatus",
      render: (s?: string) => <StatusTag status={s ?? "PENDING"} />,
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

      <DataTable<DriverDto>
        rowKey="driverId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        page={page}
        pageSize={pageSize}
        total={filtered.length}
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
        onRefresh={() => void fetchDrivers()}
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
