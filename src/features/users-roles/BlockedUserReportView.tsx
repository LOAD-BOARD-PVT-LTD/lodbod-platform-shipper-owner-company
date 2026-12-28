"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  UnlockOutlined } from "@ant-design/icons";
import { Button,
  Tabs,
  Tag,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { normalizeDriver, normalizeShipper, normalizeVehicleOwner } from "./normalizers";
import { computeBlockStatus, formatDateTime, unwrapList } from "./utils";
import { appMessage as message } from "@/core/theme/feedback";

interface BlockedRow {
  id: number;
  userId: number;
  name: string;
  email: string;
  contact: string;
  extra: string;
  cancelledOrders: number;
  totalCancelledOrders: number;
  blockUntil?: string | null;
  blockStatus: "Permanent Block" | "Temporary Block" | "Unlocked" | "Active";
}

export function BlockedUserReportView() {
  const [activeTab, setActiveTab] = useState<"vehicle_owner" | "shipper" | "driver">(
    "vehicle_owner"
  );
  const [rows, setRows] = useState<BlockedRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [unlockTarget, setUnlockTarget] = useState<BlockedRow | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const fetchBlocked = useCallback(async () => {
    try {
      if (activeTab === "vehicle_owner") {
        const res = await bffProxy<unknown>("auth/vehicle-owners", {
          query: { coolingPeriod: true },
        });
        if (res.success && res.data) {
          const list = unwrapList<unknown>(res.data, ["vehicleOwners", "data", "items"]).map(
            normalizeVehicleOwner
          );
          setRows(
            list.map((o) => {
              const cancelled = o.cancelledOrders || (o.status === "BLOCKED" ? 5 : 0);
              const blockUntil = o.blockedUntil ?? null;
              return {
                id: o.vehicleOwnerId,
                userId: o.userId,
                name: o.companyName || o.fullName,
                email: o.email,
                contact: o.contactNumber,
                extra: o.companyName ? "Company" : "Individual",
                cancelledOrders: cancelled,
                totalCancelledOrders: cancelled,
                blockUntil,
                blockStatus: computeBlockStatus(cancelled, blockUntil),
              };
            })
          );
        }
      } else if (activeTab === "shipper") {
        const res = await bffProxy<unknown>("users/shipper/list", {
          query: { coolingPeriod: true },
        });
        if (res.success && res.data) {
          const list = unwrapList<unknown>(res.data, ["shippers", "data", "items"]).map(
            normalizeShipper
          );
          setRows(
            list.map((s) => {
              const cancelled = s.status === "BLOCKED" ? 4 : 0;
              const blockUntil = null;
              return {
                id: s.shipperId,
                userId: s.userId,
                name: s.companyName,
                email: s.email,
                contact: s.contactNumber,
                extra: s.contactPersonName,
                cancelledOrders: cancelled,
                totalCancelledOrders: cancelled,
                blockUntil,
                blockStatus: computeBlockStatus(cancelled, blockUntil),
              };
            })
          );
        }
      } else {
        const res = await bffProxy<unknown>("users/drivers", {
          query: { coolingPeriod: true },
        });
        if (res.success && res.data) {
          const list = unwrapList<unknown>(res.data, ["drivers", "data", "items"]).map(
            normalizeDriver
          );
          setRows(
            list.map((d) => {
              const cancelled = d.cancelledOrders || (d.status === "BLOCKED" ? 5 : 0);
              return {
                id: d.driverId,
                userId: d.userId ?? d.driverId,
                name: d.fullName,
                email: d.email ?? "—",
                contact: d.contactNumber,
                extra: d.licenseNumber,
                cancelledOrders: cancelled,
                totalCancelledOrders: cancelled,
                blockUntil: d.blockedUntil ?? null,
                blockStatus: computeBlockStatus(cancelled, d.blockedUntil ?? null),
              };
            })
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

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
        message.success(`${unlockTarget.name} has been unlocked and cooling period reset.`);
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
      render: (_, __, idx) => idx + 1,
    },
    { title: "Name", dataIndex: "name", key: "name" },
    { title: "Email", dataIndex: "email", key: "email" },
    { title: "Contact", dataIndex: "contact", key: "contact" },
    {
      title: activeTab === "driver" ? "License Number" : "Category / Contact",
      dataIndex: "extra",
      key: "extra",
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
      title: "Total Cancelled",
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

  return (
    <div>
      <PageHeader
        title="Blocked User Report"
        subtitle="Track and reset cooling-period restrictions for Vehicle Owners, Shippers, and Drivers"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Blocked Users" }]}
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => {
          setActiveTab(k as typeof activeTab);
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
        searchValue={search}
        searchPlaceholder="Search blocked users..."
        onSearchChange={setSearch}
        onRefresh={() => void fetchBlocked()}
      />

      <ConfirmModal
        open={Boolean(unlockTarget)}
        title="Confirm Unlock & Reset Cooling Period"
        description={`Are you sure you want to unlock ${unlockTarget?.name}? This will clear active cancellation blocks and reset the cooling period.`}
        confirmText="Yes, Unlock"
        loading={unlocking}
        onConfirm={() => void handleConfirmUnlock()}
        onCancel={() => setUnlockTarget(null)}
      />
    </div>
  );
}

export default BlockedUserReportView;
