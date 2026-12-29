"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { DownloadOutlined } from "@ant-design/icons";
import { Button, Form, Select, Tabs, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import { appMessage as message } from "@/core/theme/feedback";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateTime, unwrapList } from "@/features/shared/utils/dataUtils";
import { downloadRowsAsCsv } from "./ReportTableShell";

type UserLogTab = "vehicle_owner" | "shipper" | "driver";

interface UserLogRow {
  id: number;
  name: string;
  contactNumber: string;
  platform: string;
  loggedInUser: "Active" | "In-Active";
  recentAccess: string;
}

function normalizeUserLogRow(raw: unknown, idx: number): UserLogRow {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const userObj = (o.userId && typeof o.userId === "object"
    ? o.userId
    : o.user && typeof o.user === "object"
    ? o.user
    : o) as Record<string, unknown>;
  const company = (userObj.company && typeof userObj.company === "object"
    ? userObj.company
    : {}) as Record<string, unknown>;
  const fullName =
    [userObj.firstName, userObj.middleName, userObj.lastName].filter(Boolean).join(" ") ||
    String(o.fullName ?? o.name ?? "N/A");
  const name = String(company.companyName ?? o.companyName ?? fullName);
  const contactNumber = String(userObj.contactNumber ?? o.contactNumber ?? "—");
  const accStatus = String(userObj.accountStatus ?? o.status ?? "ACTIVE").toUpperCase();
  const isLoggedIn =
    Boolean(userObj.isLoggedIn ?? o.isLoggedIn) ||
    accStatus === "ACTIVE" ||
    accStatus === "REGISTERED";
  const recentAccess = String(
    userObj.lastLogin ?? o.recentAccess ?? o.updated_at ?? o.createdAt ?? new Date().toISOString()
  );

  return {
    id: Number(o.vehicleOwnerId ?? o.shipperId ?? o.driverId ?? userObj.userId ?? idx + 1),
    name,
    contactNumber,
    platform: String(o.platform ?? "Web / Mobile"),
    loggedInUser: isLoggedIn ? "Active" : "In-Active",
    recentAccess,
  };
}

export function UserLogReportView() {
  const [activeTab, setActiveTab] = useState<UserLogTab>("vehicle_owner");
  const [rows, setRows] = useState<UserLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState<string | undefined>();

  const fetchLogs = useCallback(async () => {
    try {
      const res =
        activeTab === "shipper"
          ? await bffProxy<unknown>("users/shipper/list", {
              query: { page: 1, limit: 50, searchFrom: "userLog" },
            })
          : activeTab === "driver"
          ? await bffProxy<unknown>("users/drivers", {
              query: { page: 1, limit: 50, searchFrom: "userLog" },
            })
          : await bffProxy<unknown>("auth/vehicle-owners", {
              query: {
                page: 1,
                limit: 50,
                searchFrom: "userLog",
                vehicleCount: false,
                countBids: false,
              },
            });

      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, [
          "vehicleOwners",
          "shippers",
          "drivers",
          "items",
          "data",
        ]);
        setRows(list.map(normalizeUserLogRow));
      } else {
        setRows([]);
      }
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter && r.loggedInUser !== statusFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.contactNumber.toLowerCase().includes(q) ||
        r.platform.toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const handleExport = () => {
    try {
      downloadRowsAsCsv(
        filtered.map((r) => ({
          Name: r.name,
          "Contact Number": r.contactNumber,
          Platform: r.platform,
          "Logged In User": r.loggedInUser,
          "Recent Access": formatDateTime(r.recentAccess),
        })),
        `user_log_report_${activeTab}`
      );
      message.success("User log CSV downloaded.");
    } catch (err) {
      message.warning(err instanceof Error ? err.message : "Export failed");
    }
  };

  const columns: ColumnsType<UserLogRow> = [
    {
      title: "Name",
      dataIndex: "name",
      key: "name",
      render: (v: string) => <span style={{ fontWeight: 600 }}>{v}</span>,
    },
    {
      title: "Contact Number",
      dataIndex: "contactNumber",
      key: "contactNumber",
    },
    {
      title: "Platform",
      dataIndex: "platform",
      key: "platform",
    },
    {
      title: "Logged In User",
      dataIndex: "loggedInUser",
      key: "loggedInUser",
      render: (v: string) => (
        <Tag color={v === "Active" ? "success" : "default"}>{v}</Tag>
      ),
    },
    {
      title: "Recent Access",
      dataIndex: "recentAccess",
      key: "recentAccess",
      render: (d: string) => formatDateTime(d),
    },
  ];

  return (
    <div>
      <PageHeader
        title="User Log Report"
        subtitle="Authentication activity, platform access, and login status across user roles"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Reports" }, { title: "User Log Report" }]}
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => {
          setLoading(true);
          setActiveTab(k as UserLogTab);
          setSearch("");
        }}
        items={[
          { key: "vehicle_owner", label: "Vehicle Owner" },
          { key: "shipper", label: "Shipper" },
          { key: "driver", label: "Driver" },
        ]}
      />

      <DataTable<UserLogRow>
        rowKey={(r) => `${activeTab}-${r.id}-${r.contactNumber}`}
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search name or contact number..."
        onSearchChange={setSearch}
        activeFilterCount={statusFilter ? 1 : 0}
        onOpenFilter={() => {
          setDraftStatus(statusFilter);
          setFilterOpen(true);
        }}
        onRefresh={() => {
          setLoading(true);
          void fetchLogs();
        }}
        toolbarExtra={
          <Button icon={<DownloadOutlined />} onClick={handleExport}>
            Export CSV
          </Button>
        }
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter User Logs"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setStatusFilter(draftStatus);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraftStatus(undefined);
          setStatusFilter(undefined);
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="Logged In User">
            <Select
              allowClear
              value={draftStatus}
              onChange={setDraftStatus}
              placeholder="All statuses"
              options={[
                { label: "Active", value: "Active" },
                { label: "In-Active", value: "In-Active" },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>
    </div>
  );
}

export default UserLogReportView;
