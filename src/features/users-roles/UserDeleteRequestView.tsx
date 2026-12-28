"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DownloadOutlined,
  EyeOutlined } from "@ant-design/icons";
import { Alert,
  Button,
  Space,
  Tabs,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { exportRowsToExcel } from "@/features/shared/utils/exportExcel";
import { normalizeDriver, normalizeVehicleOwner } from "./normalizers";
import { formatDateTime, unwrapList } from "./utils";
import { appMessage as message } from "@/core/theme/feedback";

interface DeleteRequestRow {
  id: number;
  userId: number;
  name: string;
  contactNumber: string;
  requestDate: string;
  vehicleCount: number;
  driverCount: number;
  ongoingBids: number;
  assignedVehicle: number;
}

export function UserDeleteRequestView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const [activeTab, setActiveTab] = useState<"vehicle_owner" | "driver">("vehicle_owner");
  const [owners, setOwners] = useState<DeleteRequestRow[]>([]);
  const [drivers, setDrivers] = useState<DeleteRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<DeleteRequestRow | null>(null);
  const [processing, setProcessing] = useState(false);

  const canUpdate = hasPermission(userProfile, [
    "account_deletion_request:update",
    "account_deletion_request:list_all",
  ]);

  const fetchRequests = useCallback(async () => {
    try {
      const [ownerRes, driverRes] = await Promise.all([
        bffProxy<unknown>("auth/vehicle-owners", {
          query: { deletionRequested: true },
        }),
        bffProxy<unknown>("users/drivers", {
          query: { deletionRequested: true },
        }),
      ]);
      if (ownerRes.success && ownerRes.data) {
        const list = unwrapList<unknown>(ownerRes.data, ["vehicleOwners", "data", "items"]).map(
          normalizeVehicleOwner
        );
        setOwners(
          list.map((o) => ({
            id: o.vehicleOwnerId,
            userId: o.userId,
            name: o.companyName || o.fullName,
            contactNumber: o.contactNumber,
            requestDate: formatDateTime(o.createdAt),
            vehicleCount: o.totalVehicles ?? 0,
            driverCount: 0,
            ongoingBids: 0,
            assignedVehicle: 0,
          }))
        );
      }
      if (driverRes.success && driverRes.data) {
        const list = unwrapList<unknown>(driverRes.data, ["drivers", "data", "items"]).map(
          normalizeDriver
        );
        setDrivers(
          list.map((d) => ({
            id: d.driverId,
            userId: d.userId ?? d.driverId,
            name: d.fullName,
            contactNumber: d.contactNumber,
            requestDate: formatDateTime(d.createdAt),
            vehicleCount: 0,
            driverCount: 0,
            ongoingBids: 0,
            assignedVehicle: d.assignedVehicleId ? 1 : 0,
          }))
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchRequests();
  }, [fetchRequests]);

  const activeRows = activeTab === "vehicle_owner" ? owners : drivers;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeRows;
    return activeRows.filter(
      (r) => r.name.toLowerCase().includes(q) || r.contactNumber.includes(q)
    );
  }, [activeRows, search]);

  const hasBlockers = (r: DeleteRequestRow | null) =>
    Boolean(
      r &&
        (r.vehicleCount > 0 ||
          r.driverCount > 0 ||
          r.ongoingBids > 0 ||
          r.assignedVehicle > 0)
    );

  const blockerReason = (r: DeleteRequestRow | null) => {
    if (!r) return "";
    const parts: string[] = [];
    if (r.vehicleCount > 0) parts.push(`${r.vehicleCount} active vehicle(s)`);
    if (r.driverCount > 0) parts.push(`${r.driverCount} associated driver(s)`);
    if (r.ongoingBids > 0) parts.push(`${r.ongoingBids} ongoing bid(s)`);
    if (r.assignedVehicle > 0) parts.push(`${r.assignedVehicle} assigned vehicle(s)`);
    return `Cannot approve deletion because this account still has ${parts.join(", ")}. Reject the request instead.`;
  };

  const handleConfirmAction = async () => {
    if (!selected) return;
    setProcessing(true);
    try {
      const blocked = hasBlockers(selected);
      const res = blocked
        ? await bffProxy(`users/reject-deletion/${selected.userId}`, {
            method: "POST",
            body: { action: "REJECT" },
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
        if (activeTab === "vehicle_owner") {
          setOwners((prev) => prev.filter((o) => o.userId !== selected.userId));
        } else {
          setDrivers((prev) => prev.filter((d) => d.userId !== selected.userId));
        }
      } else {
        message.error(res.error?.message ?? "Failed to process deletion request.");
      }
    } finally {
      setProcessing(false);
      setSelected(null);
    }
  };

  const handleExport = async () => {
    try {
      await exportRowsToExcel(
        filtered.map((r, i) => ({
          "S.N.": i + 1,
          Name: r.name,
          "Contact Number": r.contactNumber,
          "Request Date": r.requestDate,
        })),
        `deleted_${activeTab}_requests`
      );
    } catch (err) {
      message.warning(err instanceof Error ? err.message : "Export failed");
    }
  };

  const columns: ColumnsType<DeleteRequestRow> = [
    { title: "Name", dataIndex: "name", key: "name" },
    { title: "Contact Number", dataIndex: "contactNumber", key: "contactNumber" },
    { title: "Request Date", dataIndex: "requestDate", key: "requestDate" },
    {
      title: "Dependencies",
      key: "deps",
      render: (_, r) =>
        hasBlockers(r) ? (
          <span style={{ color: "#dd283d", fontSize: 12 }}>
            {r.vehicleCount ? `${r.vehicleCount} vehicles ` : ""}
            {r.assignedVehicle ? `${r.assignedVehicle} assigned ` : ""}
          </span>
        ) : (
          <span style={{ color: "#1a9c46", fontSize: 12 }}>Clear</span>
        ),
    },
    {
      title: "Action",
      key: "action",
      width: 220,
      render: (_, r) => (
        <Space>
          <Button
            type="text"
            size="small"
            icon={<EyeOutlined />}
            onClick={() =>
              router.push(
                activeTab === "vehicle_owner"
                  ? `/vehicle-owner/details/${r.id}`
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
              Review Request
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="User Deletion Requests"
        subtitle="Review and verify open vehicle, driver, or bid dependencies before account deletion"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Deletion Requests" }]}
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => {
          setActiveTab(k as "vehicle_owner" | "driver");
          setSearch("");
        }}
        items={[
          { key: "vehicle_owner", label: "Vehicle Owner" },
          { key: "driver", label: "Driver" },
        ]}
      />

      <DataTable<DeleteRequestRow>
        rowKey="id"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search by name or contact..."
        onSearchChange={setSearch}
        onRefresh={() => void fetchRequests()}
        toolbarExtra={
          <Button icon={<DownloadOutlined />} onClick={() => void handleExport()}>
            Export Excel
          </Button>
        }
      />

      <ConfirmModal
        open={Boolean(selected)}
        title={hasBlockers(selected) ? "Reject Deletion Request" : "Approve Account Deletion"}
        description={
          hasBlockers(selected) ? (
            <Alert type="warning" showIcon message={blockerReason(selected)} />
          ) : (
            `Are you sure you want to permanently delete ${selected?.name}'s account?`
          )
        }
        confirmText={hasBlockers(selected) ? "Reject Request" : "Accept & Delete"}
        danger={!hasBlockers(selected)}
        loading={processing}
        onConfirm={() => void handleConfirmAction()}
        onCancel={() => setSelected(null)}
      />
    </div>
  );
}

export default UserDeleteRequestView;
