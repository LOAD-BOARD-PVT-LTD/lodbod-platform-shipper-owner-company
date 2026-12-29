"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { UnlockOutlined } from "@ant-design/icons";
import { Button, Tabs, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import { hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { extractListTotal } from "@/features/orders/orderUtils";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { normalizeDriver, normalizeShipper, normalizeVehicleOwner } from "./normalizers";
import { computeBlockStatus, formatDateTime, unwrapList } from "./utils";

interface BlockedRow {
  id: number;
  userId: number;
  name: string;
  email: string;
  contact: string;
  category: string;
  cancelledOrders: number;
  totalCancelledOrders: number;
  blockUntil?: string | null;
  blockStatus: "Permanent Block" | "Temporary Block" | "Unlocked" | "Active";
}

export function BlockedUserReportView() {
  const userProfile = useAppStore((s) => s.userProfile);
  const canView = hasPermission(userProfile, [
    "report:list_all",
    "cooling_period:update",
    "vehicle_owner_report:list",
  ]);

  const [activeTab, setActiveTab] = useState<"vehicle_owner" | "shipper" | "driver">(
    "vehicle_owner"
  );
  const [rows, setRows] = useState<BlockedRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [unlockTarget, setUnlockTarget] = useState<BlockedRow | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const fetchBlocked = useCallback(async () => {
    if (!canView) return;
    try {
      if (activeTab === "vehicle_owner") {
        const res = await bffProxy<unknown>("auth/vehicle-owners", {
          query: {
            coolingPeriod: true,
            page,
            limit: pageSize,
            search: search || undefined,
          },
        });
        if (res.success && res.data) {
          const list = unwrapList<unknown>(res.data, ["vehicleOwners", "data", "items"]).map(
            normalizeVehicleOwner
          );
          setRows(
            list.map((o) => {
              const cancelled = o.cancelledOrders || (o.status === "BLOCKED" ? 5 : 0);
              const totalCancelled = o.totalCancelledOrders || cancelled;
              const blockUntil = o.blockedUntil ?? null;
              return {
                id: o.vehicleOwnerId,
                userId: o.userId,
                name: o.companyName || o.fullName,
                email: o.email || "N/A",
                contact: o.contactNumber || "N/A",
                category: o.vehicleOwnerCategory || (o.companyName ? "COMPANY" : "INDIVIDUAL"),
                cancelledOrders: cancelled,
                totalCancelledOrders: totalCancelled,
                blockUntil,
                blockStatus: computeBlockStatus(cancelled, blockUntil),
              };
            })
          );
          setTotal(res.meta?.total ?? extractListTotal(res.data, list.length));
        }
      } else if (activeTab === "shipper") {
        const res = await bffProxy<unknown>("users/shipper/list", {
          query: {
            coolingPeriod: true,
            page,
            limit: pageSize,
            search: search || undefined,
          },
        });
        if (res.success && res.data) {
          const list = unwrapList<unknown>(res.data, ["shippers", "data", "items"]).map(
            normalizeShipper
          );
          setRows(
            list.map((s) => {
              const cancelled = s.cancelledOrders || (s.status === "BLOCKED" ? 4 : 0);
              const totalCancelled = s.totalCancelledOrders || cancelled;
              const blockUntil = s.blockedUntil ?? null;
              return {
                id: s.shipperId,
                userId: s.userId,
                name: s.companyName || s.contactPersonName,
                email: s.email || "N/A",
                contact: s.contactNumber || "N/A",
                category: s.shipperCategory || "N/A",
                cancelledOrders: cancelled,
                totalCancelledOrders: totalCancelled,
                blockUntil,
                blockStatus: computeBlockStatus(cancelled, blockUntil),
              };
            })
          );
          setTotal(res.meta?.total ?? extractListTotal(res.data, list.length));
        }
      } else {
        const res = await bffProxy<unknown>("users/drivers", {
          query: {
            coolingPeriod: true,
            page,
            limit: pageSize,
            search: search || undefined,
          },
        });
        if (res.success && res.data) {
          const list = unwrapList<unknown>(res.data, ["drivers", "data", "items"]).map(
            normalizeDriver
          );
          setRows(
            list.map((d) => {
              const cancelled = d.cancelledOrders || (d.status === "BLOCKED" ? 5 : 0);
              const totalCancelled = d.totalCancelledOrders || cancelled;
              return {
                id: d.driverId,
                userId: d.userId ?? d.driverId,
                name: d.fullName,
                email: d.email ?? "—",
                contact: d.contactNumber || "N/A",
                category: d.licenseNumber || "—",
                cancelledOrders: cancelled,
                totalCancelledOrders: totalCancelled,
                blockUntil: d.blockedUntil ?? null,
                blockStatus: computeBlockStatus(cancelled, d.blockedUntil ?? null),
              };
            })
          );
          setTotal(res.meta?.total ?? extractListTotal(res.data, list.length));
        }
      }
    } finally {
      setLoading(false);
    }
  }, [canView, activeTab, page, pageSize, search]);

  useEffect(() => {
    void fetchBlocked();
  }, [fetchBlocked]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.contact.includes(q)
    );
  }, [rows, search]);

  const handleConfirmUnlock = async () => {
    if (!unlockTarget) return;
    setUnlocking(true);
    try {
      const res = await bffProxy(`users/reset-cooling-period/${unlockTarget.userId}`, {
        method: "PUT",
        body: { resetCoolingPeriod: true },
      });
      if (res.success) {
        message.success(`${unlockTarget.name} has been successfully unlocked.`);
        setRows((prev) =>
          prev.map((r) =>
            r.userId === unlockTarget.userId
              ? {
                  ...r,
                  cancelledOrders: 0,
                  blockUntil: null,
                  blockStatus: "Unlocked",
                }
              : r
          )
        );
      } else {
        message.error(res.error?.message ?? "Failed to unlock user.");
      }
    } finally {
      setUnlocking(false);
      setUnlockTarget(null);
    }
  };

  const renderBlockTag = (status: BlockedRow["blockStatus"]) => {
    const colorMap: Record<BlockedRow["blockStatus"], string> = {
      "Permanent Block": "error",
      "Temporary Block": "warning",
      Unlocked: "blue",
      Active: "success",
    };
    return <Tag color={colorMap[status]}>{status}</Tag>;
  };

  const columns: ColumnsType<BlockedRow> = [
    {
      title: "S.N.",
      key: "sn",
      width: 65,
      render: (_, __, idx) => (page - 1) * pageSize + idx + 1,
    },
    { title: "Name", dataIndex: "name", key: "name" },
    { title: "Email", dataIndex: "email", key: "email" },
    { title: "Contact", dataIndex: "contact", key: "contact" },
    {
      title: "Category",
      dataIndex: "category",
      key: "category",
    },
    {
      title: "Block Status",
      dataIndex: "blockStatus",
      key: "blockStatus",
      render: (s: BlockedRow["blockStatus"]) => renderBlockTag(s),
    },
    {
      title: "Cancelled Orders",
      dataIndex: "cancelledOrders",
      key: "cancelledOrders",
    },
    {
      title: "Total Cancelled Orders",
      dataIndex: "totalCancelledOrders",
      key: "totalCancelledOrders",
    },
    {
      title: "Block Until",
      key: "blockUntil",
      render: (_, r) =>
        r.blockStatus === "Temporary Block" ? formatDateTime(r.blockUntil) : "—",
    },
    {
      title: "Action",
      key: "action",
      width: 120,
      render: (_, r) => (
        <Button
          type="primary"
          size="small"
          icon={<UnlockOutlined />}
          disabled={!["Temporary Block", "Permanent Block"].includes(r.blockStatus)}
          onClick={() => setUnlockTarget(r)}
        >
          Unlock
        </Button>
      ),
    },
  ];

  if (!canView) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission to view the blocked user report." />
    );
  }

  return (
    <div>
      <PageHeader
        title="Blocked User Report"
        subtitle="Track and manage blocked Vehicle Owner, Shipper and Driver"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Blocked User Report" }]}
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => {
          setLoading(true);
          setActiveTab(k as typeof activeTab);
          setPage(1);
          setSearch("");
        }}
        items={[
          { key: "vehicle_owner", label: "Vehicle Owner" },
          { key: "shipper", label: "Shipper" },
          { key: "driver", label: "Driver" },
        ]}
      />

      <DataTable<BlockedRow>
        rowKey="id"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        page={page}
        pageSize={pageSize}
        total={search ? filtered.length : total}
        onPageChange={(p, s) => {
          setLoading(true);
          setPage(p);
          setPageSize(s);
        }}
        searchValue={search}
        searchPlaceholder="Search blocked users..."
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        onRefresh={() => {
          setLoading(true);
          void fetchBlocked();
        }}
        scrollX={1120}
      />

      <ConfirmModal
        open={Boolean(unlockTarget)}
        title="Confirm Unlock"
        description={`Are you sure you want to unlock ${unlockTarget?.name}? This will remove all blocking restrictions from this user.`}
        confirmText="Yes, Unlock"
        loading={unlocking}
        onConfirm={() => void handleConfirmUnlock()}
        onCancel={() => setUnlockTarget(null)}
      />
    </div>
  );
}

export default BlockedUserReportView;
