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
import type { ShipperDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "./utils";
import { appMessage as message } from "@/core/theme/feedback";

export function ShippersListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const [rows, setRows] = useState<ShipperDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [filterForm] = Form.useForm();

  const canCreate = hasPermission(userProfile, "shipper:create");
  const canEdit = hasPermission(userProfile, "shipper:update");
  const canView = hasPermission(userProfile, "shipper:detail");

  const fetchShippers = useCallback(async () => {
    try {
      const res = await bffProxy<ShipperDto[]>("users/shipper", {
        query: { page, limit: pageSize, search: search || undefined },
      });
      if (res.success && res.data) {
        setRows(unwrapList<ShipperDto>(res.data, ["shippers"]));
      } else {
        message.error(res.error?.message ?? "Failed to load shippers.");
      }
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, search]);

  useEffect(() => {
    void fetchShippers();
  }, [fetchShippers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((s) => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.companyName?.toLowerCase().includes(q) ||
        s.contactPersonName?.toLowerCase().includes(q) ||
        s.email?.toLowerCase().includes(q) ||
        s.contactNumber?.includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const columns: ColumnsType<ShipperDto> = [
    {
      title: "S.N.",
      key: "sn",
      width: 65,
      render: (_, __, idx) => (page - 1) * pageSize + idx + 1,
    },
    {
      title: "Company / Shipper",
      dataIndex: "companyName",
      key: "companyName",
      render: (val: string) => <span style={{ fontWeight: 600 }}>{val}</span>,
    },
    {
      title: "Contact Person",
      dataIndex: "contactPersonName",
      key: "contactPersonName",
    },
    {
      title: "Email",
      dataIndex: "email",
      key: "email",
    },
    {
      title: "Phone",
      dataIndex: "contactNumber",
      key: "contactNumber",
    },
    {
      title: "PAN No.",
      dataIndex: "panNumber",
      key: "panNumber",
      render: (v?: string | null) => v ?? "—",
    },
    {
      title: "Total Orders",
      dataIndex: "totalOrders",
      key: "totalOrders",
      render: (v?: number) => v ?? 0,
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
              onClick={() => router.push(`/shipper/details/${r.shipperId}`)}
            >
              View
            </Button>
          )}
          {canEdit && (
            <Button
              type="text"
              size="small"
              icon={<EditOutlined />}
              onClick={() => router.push(`/shipper/edit/${r.shipperId}`)}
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
        title="Shippers"
        subtitle="Manage consignor companies, PAN documents, and trip tracking access"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Shippers" }]}
        extra={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/shipper/create")}
            >
              Create Shipper
            </Button>
          )
        }
      />

      <DataTable<ShipperDto>
        rowKey="shipperId"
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
        searchPlaceholder="Search shipper company, contact, or email..."
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        onOpenFilter={() => setFilterOpen(true)}
        onRefresh={() => void fetchShippers()}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Shippers"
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

export default ShippersListView;
