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
  Tag,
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
import { normalizeVehicleOwner, type NormalizedVehicleOwner } from "./normalizers";
import { unwrapList } from "./utils";
import { appMessage as message } from "@/core/theme/feedback";

export function VehicleOwnersListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const [rows, setRows] = useState<NormalizedVehicleOwner[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [filterForm] = Form.useForm();

  const canCreate = hasPermission(userProfile, "vehicle_owner:create");
  const canEdit = hasPermission(userProfile, "vehicle_owner:update");
  const canView = hasPermission(userProfile, "vehicle_owner:detail");

  const fetchOwners = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("auth/vehicle-owners", {
        query: { page, limit: pageSize, search: search || undefined },
      });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, ["vehicleOwners", "data", "items"]).map(
          normalizeVehicleOwner
        );
        setRows(list);
        setTotal(res.meta?.total ?? extractListTotal(res.data, list.length));
      } else {
        message.error(res.error?.message ?? "Failed to load vehicle owners.");
      }
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, search]);

  useEffect(() => {
    void fetchOwners();
  }, [fetchOwners]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((o) => {
      if (statusFilter && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (o.companyName ?? "").toLowerCase().includes(q) ||
        o.fullName.toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q) ||
        o.contactNumber.includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const columns: ColumnsType<NormalizedVehicleOwner> = [
    {
      title: "S.N.",
      key: "sn",
      width: 65,
      render: (_, __, idx) => (page - 1) * pageSize + idx + 1,
    },
    {
      title: "Name",
      key: "name",
      render: (_, r) => (
        <div>
          <div style={{ fontWeight: 600 }}>{r.companyName || r.fullName}</div>
          {r.companyName && (
            <div style={{ fontSize: 12, color: "#606a71" }}>{r.fullName}</div>
          )}
        </div>
      ),
    },
    {
      title: "Contact No.",
      dataIndex: "contactNumber",
      key: "contactNumber",
    },
    {
      title: "Company Contact No.",
      dataIndex: "companyContactNumber",
      key: "companyContactNumber",
      render: (v?: string | null) => v ?? "—",
    },
    {
      title: "No. of vehicles",
      dataIndex: "totalVehicles",
      key: "totalVehicles",
      render: (v: number) => <Tag color="blue">{v ?? 0}</Tag>,
    },
    {
      title: "Completed bids",
      dataIndex: "completedBids",
      key: "completedBids",
      render: (v: number) => (v ?? 0).toLocaleString(),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Points",
      dataIndex: "pointsBalance",
      key: "pointsBalance",
      render: (p: number) => (p ?? 0).toLocaleString(),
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
              onClick={() => router.push(`/vehicle-owner/details/${r.vehicleOwnerId}`)}
            >
              View
            </Button>
          )}
          {canEdit && (
            <Button
              type="text"
              size="small"
              icon={<EditOutlined />}
              onClick={() => router.push(`/vehicle-owner/edit/${r.vehicleOwnerId}`)}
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
        title="Vehicle Owners"
        subtitle="Manage fleet carriers, TQMS verification, and point balances"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Vehicle Owners" }]}
        extra={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/vehicle-owner/create")}
            >
              Create Vehicle Owner
            </Button>
          )
        }
      />

      <DataTable<NormalizedVehicleOwner>
        rowKey="vehicleOwnerId"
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
        searchPlaceholder="Search carrier name, email, or phone..."
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        onOpenFilter={() => setFilterOpen(true)}
        onRefresh={() => {
          setLoading(true);
          void fetchOwners();
        }}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Vehicle Owners"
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
          <Form.Item name="status" label="Account Status">
            <Select
              allowClear
              placeholder="Select status"
              options={[
                { label: "Active", value: "ACTIVE" },
                { label: "Pending", value: "PENDING" },
                { label: "Blocked", value: "BLOCKED" },
                { label: "Inactive", value: "INACTIVE" },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>
    </div>
  );
}

export default VehicleOwnersListView;
