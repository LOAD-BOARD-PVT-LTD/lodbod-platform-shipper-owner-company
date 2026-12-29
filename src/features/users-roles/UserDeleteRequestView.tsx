"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { DownloadOutlined, EyeOutlined } from "@ant-design/icons";
import { Alert, Button, Form, Input, Space, Tabs } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { extractListTotal } from "@/features/orders/orderUtils";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { downloadCsv, formatDateTime, unwrapList } from "./utils";

interface DeleteRequestRow {
  id: number;
  userId: number;
  name: string;
  contactNumber: string;
  requestDate: string;
  vehicleCount: number;
  pendingVehicles: number;
  editRequestedVehicles: number;
  approvalPendingVehicles: number;
  driverCount: number;
  ongoingBids: number;
  assignedVehicle: number;
}

function mapDeleteRequestRow(raw: unknown): DeleteRequestRow {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const userObj = (
    typeof r.user === "object" && r.user !== null
      ? r.user
      : typeof r.userId === "object" && r.userId !== null
      ? r.userId
      : r
  ) as Record<string, unknown>;
  const company = (
    typeof userObj.company === "object" && userObj.company !== null ? userObj.company : {}
  ) as Record<string, unknown>;

  const name =
    String(company.companyName ?? "").trim() ||
    String(r.name ?? "").trim() ||
    [userObj.firstName, userObj.middleName, userObj.lastName]
      .filter((x) => typeof x === "string" && x.trim())
      .join(" ") ||
    "N/A";

  const userId = Number(
    typeof r.userId === "number" || typeof r.userId === "string"
      ? r.userId
      : userObj.userId ?? r.driverId ?? r.vehicleOwnerId ?? 0
  );
  const id = Number(r.driverId ?? r.vehicleOwnerId ?? userId);

  const contactNumber = String(
    userObj.contactNumber ?? r.contactNumber ?? r.contact ?? "N/A"
  );

  const rawDate =
    (userObj.deleteRequestDate as string | undefined) ??
    (r.requestDate as string | undefined) ??
    (r.createdAt as string | undefined);

  return {
    id: id || userId,
    userId: userId || id,
    name,
    contactNumber,
    requestDate: formatDateTime(rawDate),
    vehicleCount: Number(r.vehicleCount ?? 0),
    pendingVehicles: Number(r.pendingVehicles ?? 0),
    editRequestedVehicles: Number(r.editRequestedVehicles ?? 0),
    approvalPendingVehicles: Number(r.approvalPendingVehicles ?? 0),
    driverCount: Number(r.driverCount ?? 0),
    ongoingBids: Number(r.ongoingBids ?? 0),
    assignedVehicle: Number(r.assignedVehicle ? 1 : 0),
  };
}

export function UserDeleteRequestView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const [activeTab, setActiveTab] = useState<"VEHICLE_OWNER" | "DRIVER">("VEHICLE_OWNER");
  const [rows, setRows] = useState<DeleteRequestRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [contactFilter, setContactFilter] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterForm] = Form.useForm();
  const [selected, setSelected] = useState<DeleteRequestRow | null>(null);
  const [processing, setProcessing] = useState(false);

  const canList = hasPermission(userProfile, [
    "account_deletion_request:list_all",
    "account_deletion_request:update",
  ]);
  const canUpdate = hasPermission(userProfile, [
    "account_deletion_request:update",
    "account_deletion_request:list_all",
  ]);

  const fetchRequests = useCallback(async () => {
    if (!canList) return;
    try {
      const res = await bffProxy<unknown>("users/delete-requested", {
        query: {
          userRole: activeTab,
          page,
          limit: pageSize,
          search: search || undefined,
          contactNumber: contactFilter || undefined,
        },
      });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, [
          "deleteRequestedVehicleOwner",
          "deleteRequestedDriver",
          "vehicleOwners",
          "drivers",
          "data",
          "items",
        ]).map(mapDeleteRequestRow);
        setRows(list);
        setTotal(res.meta?.total ?? extractListTotal(res.data, list.length));
      } else {
        message.error(res.error?.message ?? "Failed to load deletion requests.");
      }
    } finally {
      setLoading(false);
    }
  }, [canList, activeTab, page, pageSize, search, contactFilter]);

  useEffect(() => {
    void fetchRequests();
  }, [fetchRequests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (contactFilter && !r.contactNumber.includes(contactFilter.trim())) return false;
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || r.contactNumber.includes(q);
    });
  }, [rows, search, contactFilter]);

  const hasBlockers = (r: DeleteRequestRow | null) =>
    Boolean(
      r &&
        (r.vehicleCount > 0 ||
          r.pendingVehicles > 0 ||
          r.editRequestedVehicles > 0 ||
          r.approvalPendingVehicles > 0 ||
          r.driverCount > 0 ||
          r.ongoingBids > 0 ||
          r.assignedVehicle > 0)
    );

  const blockerReason = (r: DeleteRequestRow | null) => {
    if (!r) return "";
    const parts: string[] = [];
    if (r.vehicleCount > 0) parts.push(`${r.vehicleCount} Vehicle(s)`);
    if (r.driverCount > 0) parts.push(`${r.driverCount} Associated Driver(s)`);
    if (r.ongoingBids > 0) parts.push(`${r.ongoingBids} Active/Ongoing Bid(s)`);
    if (r.assignedVehicle > 0) parts.push(`${r.assignedVehicle} Assigned Vehicle(s)`);
    if (r.editRequestedVehicles > 0)
      parts.push(`${r.editRequestedVehicles} Edit Requested Vehicle(s)`);
    if (r.pendingVehicles > 0) parts.push(`${r.pendingVehicles} Pending Vehicle(s)`);
    if (r.approvalPendingVehicles > 0)
      parts.push(`${r.approvalPendingVehicles} Approval Pending Vehicle(s)`);
    return `This account cannot be deleted because it currently has ${parts.join(", ")}.`;
  };

  const handleConfirmAction = async () => {
    if (!selected) return;
    setProcessing(true);
    try {
      const blocked = hasBlockers(selected);
      const res = blocked
        ? await bffProxy(`users/reject-deletion/${selected.userId}`, {
            method: "POST",
            body: {
              vehicleCount: selected.vehicleCount,
              driverCount: selected.driverCount,
              ongoingBids: selected.ongoingBids,
              assignedVehicle: selected.assignedVehicle,
            },
          })
        : await bffProxy(`users/${selected.userId}`, {
            method: "DELETE",
          });
      if (res.success) {
        message.success(
          blocked
            ? "Deletion request rejected due to active dependencies."
            : "Account permanently deleted."
        );
        setRows((prev) => prev.filter((r) => r.userId !== selected.userId));
        setTotal((t) => Math.max(0, t - 1));
      } else {
        message.error(res.error?.message ?? "Failed to process deletion request.");
      }
    } finally {
      setProcessing(false);
      setSelected(null);
    }
  };

  const handleExportCsv = () => {
    try {
      downloadCsv(
        filtered.map((r) => ({
          "Full Name": r.name,
          "Contact Number": r.contactNumber,
          "Request Date": r.requestDate,
        })),
        activeTab === "VEHICLE_OWNER"
          ? "deleted_vehicle_owner_report"
          : "deleted_driver_report"
      );
      message.success("CSV exported.");
    } catch (err) {
      message.warning(err instanceof Error ? err.message : "Export failed");
    }
  };

  const columns: ColumnsType<DeleteRequestRow> = [
    {
      title: "Name",
      dataIndex: "name",
      key: "name",
      render: (name: string) => <span style={{ fontWeight: 600 }}>{name}</span>,
    },
    { title: "Contact Number", dataIndex: "contactNumber", key: "contactNumber" },
    { title: "Request Date", dataIndex: "requestDate", key: "requestDate" },
    {
      title: "Action",
      key: "action",
      width: 230,
      render: (_, r) => (
        <Space size={4}>
          <Button
            type="text"
            size="small"
            icon={<EyeOutlined />}
            style={{ color: "#F37847", fontWeight: 600 }}
            onClick={() =>
              router.push(
                activeTab === "VEHICLE_OWNER"
                  ? `/vehicle-owner/details/${r.userId}?page=1`
                  : `/driver/details/${r.id}`
              )
            }
          >
            View
          </Button>
          {canUpdate && (
            <Button
              type="text"
              size="small"
              danger={!hasBlockers(r)}
              onClick={() => setSelected(r)}
            >
              Approve Request
            </Button>
          )}
        </Space>
      ),
    },
  ];

  if (!canList) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission (account_deletion_request:list_all) to view deletion requests." />
    );
  }

  return (
    <div>
      <PageHeader
        title="User Deletion Requests"
        subtitle="View and manage delete requested users."
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "User Deletion Requests" }]}
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => {
          setLoading(true);
          setActiveTab(k as "VEHICLE_OWNER" | "DRIVER");
          setPage(1);
          setSearch("");
          setContactFilter("");
          filterForm.resetFields();
        }}
        items={[
          { key: "VEHICLE_OWNER", label: "Vehicle Owner" },
          { key: "DRIVER", label: "Driver" },
        ]}
      />

      <DataTable<DeleteRequestRow>
        rowKey="id"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        page={page}
        pageSize={pageSize}
        total={search || contactFilter ? filtered.length : total}
        onPageChange={(p, s) => {
          setLoading(true);
          setPage(p);
          setPageSize(s);
        }}
        searchValue={search}
        searchPlaceholder="Search by name or contact..."
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        activeFilterCount={contactFilter ? 1 : 0}
        onOpenFilter={() => setFilterOpen(true)}
        onRefresh={() => {
          setLoading(true);
          void fetchRequests();
        }}
        toolbarExtra={
          <Button icon={<DownloadOutlined />} onClick={handleExportCsv}>
            Export CSV
          </Button>
        }
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Deletion Requests"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setContactFilter(filterForm.getFieldValue("contactNumber") ?? "");
          setPage(1);
          setFilterOpen(false);
        }}
        onReset={() => {
          filterForm.resetFields();
          setContactFilter("");
          setPage(1);
          setFilterOpen(false);
        }}
      >
        <Form form={filterForm} layout="vertical">
          <Form.Item name="contactNumber" label="Contact Number">
            <Input placeholder="Filter by contact number" />
          </Form.Item>
        </Form>
      </FilterDrawer>

      <ConfirmModal
        open={Boolean(selected)}
        title={hasBlockers(selected) ? "Confirm Reject" : "Confirm Delete"}
        description={
          hasBlockers(selected) ? (
            <Alert type="warning" showIcon message={blockerReason(selected)} />
          ) : (
            "Are you sure you want to delete this account?"
          )
        }
        confirmText={hasBlockers(selected) ? "Reject Request" : "Accept Request"}
        danger={!hasBlockers(selected)}
        loading={processing}
        onConfirm={() => void handleConfirmAction()}
        onCancel={() => setSelected(null)}
      />
    </div>
  );
}

export default UserDeleteRequestView;
