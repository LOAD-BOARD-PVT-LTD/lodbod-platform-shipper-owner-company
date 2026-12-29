"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { Alert, Button, Form, Select, Space, Switch } from "antd";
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
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { normalizeShipper, type NormalizedShipper } from "./normalizers";
import { unwrapList } from "./utils";

type ToggleFlagKind = "tripAccess" | "normalBid" | "platformDepth" | "contractShipper";

export function ShippersListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const [rows, setRows] = useState<NormalizedShipper[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [filterForm] = Form.useForm();

  const [toggleTarget, setToggleTarget] = useState<{
    shipper: NormalizedShipper;
    kind: ToggleFlagKind;
    next: boolean;
  } | null>(null);
  const [savingToggle, setSavingToggle] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<NormalizedShipper | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canList = hasPermission(userProfile, ["shipper:list_all", "shipper:list"]);
  const canCreate = hasPermission(userProfile, "shipper:create");
  const canEdit = hasPermission(userProfile, "shipper:update");
  const canDelete = hasPermission(userProfile, "shipper:delete");
  const canView = hasPermission(userProfile, "shipper:detail");

  const fetchShippers = useCallback(async () => {
    if (!canList) return;
    try {
      const res = await bffProxy<unknown>("users/shipper/list", {
        query: {
          page,
          limit: pageSize,
          search: search || undefined,
          accountStatus: statusFilter || undefined,
        },
      });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, ["shippers", "data", "items"]).map(
          normalizeShipper
        );
        setRows(list);
        setTotal(res.meta?.total ?? extractListTotal(res.data, list.length));
      } else {
        message.error(res.error?.message ?? "Failed to load shippers.");
      }
    } finally {
      setLoading(false);
    }
  }, [canList, page, pageSize, search, statusFilter]);

  useEffect(() => {
    void fetchShippers();
  }, [fetchShippers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((s) => {
      if (statusFilter && s.status !== statusFilter && s.accountStatusRaw !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.companyName?.toLowerCase().includes(q) ||
        s.contactPersonName?.toLowerCase().includes(q) ||
        s.email?.toLowerCase().includes(q) ||
        s.contactNumber?.includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const handleConfirmToggle = async () => {
    if (!toggleTarget) return;
    const { shipper, kind, next } = toggleTarget;
    const targetUserId = shipper.userId || shipper.shipperId;
    setSavingToggle(true);
    try {
      let res;
      if (kind === "tripAccess") {
        res = await bffProxy("users/trip-access", {
          method: "POST",
          body: { userId: targetUserId, tripAccess: next },
        });
      } else if (kind === "contractShipper") {
        res = await bffProxy(`users/contract-shipper/${targetUserId}`, {
          method: "PUT",
          body: { contractShipper: next },
        });
      } else {
        res = await bffProxy(`users/shipper/${targetUserId}/flags`, {
          method: "PUT",
          body: kind === "normalBid" ? { normalBid: next } : { platformDepth: next },
        });
      }

      if (res.success) {
        setRows((prev) =>
          prev.map((row) =>
            row.shipperId === shipper.shipperId ? { ...row, [kind]: next } : row
          )
        );
        message.success("Shipper access flag updated successfully.");
      } else {
        message.error(res.error?.message ?? "Failed to update shipper flag.");
      }
    } finally {
      setSavingToggle(false);
      setToggleTarget(null);
    }
  };

  const getDeleteBlockReason = (s: NormalizedShipper | null): string | null => {
    if (!s) return null;
    const reasons: string[] = [];
    if (s.onGoingOrders > 0) reasons.push(`${s.onGoingOrders} ongoing order(s)`);
    if (s.onGoingTrips > 0) reasons.push(`${s.onGoingTrips} ongoing trip(s)`);
    if (s.staffCount > 0) reasons.push(`${s.staffCount} staff member(s)`);
    if (reasons.length === 0) return null;
    return `This shipper cannot be deleted because they have ${reasons.join(", ")}.`;
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const blockReason = getDeleteBlockReason(deleteTarget);
    if (blockReason) {
      message.error(blockReason);
      setDeleteTarget(null);
      return;
    }
    setDeleting(true);
    try {
      const targetUserId = deleteTarget.userId || deleteTarget.shipperId;
      const res = await bffProxy(`users/${targetUserId}`, { method: "DELETE" });
      if (res.success) {
        message.success("Shipper deleted successfully.");
        setRows((prev) => prev.filter((r) => r.shipperId !== deleteTarget.shipperId));
        setTotal((t) => Math.max(0, t - 1));
      } else {
        message.error(res.error?.message ?? "Shipper delete failed.");
      }
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const toggleLabels: Record<ToggleFlagKind, string> = {
    tripAccess: "Trip and Tracking Access",
    normalBid: "Normal Bid",
    platformDepth: "Platform Depth",
    contractShipper: "Contract Shipper",
  };

  const columns: ColumnsType<NormalizedShipper> = [
    {
      title: "Name",
      key: "name",
      render: (_, r) => (
        <div>
          <div style={{ fontWeight: 600 }}>
            {r.shipperCategory === "COMPANY"
              ? r.companyName || r.contactPersonName
              : r.contactPersonName || r.companyName}
          </div>
          {r.shipperCategory === "COMPANY" &&
            r.contactPersonName &&
            r.contactPersonName !== r.companyName && (
              <div style={{ fontSize: 12, color: "#667085" }}>{r.contactPersonName}</div>
            )}
        </div>
      ),
    },
    {
      title: "Contact No.",
      key: "contactNumber",
      render: (_, r) => r.contactNumber || r.companyContactNumber || "—",
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Trip and Tracking Access",
      dataIndex: "tripAccess",
      key: "tripAccess",
      render: (val: boolean | undefined, r) => (
        <Switch
          size="small"
          checked={Boolean(val)}
          disabled={!canEdit}
          onChange={(checked) =>
            setToggleTarget({ shipper: r, kind: "tripAccess", next: checked })
          }
        />
      ),
    },
    {
      title: "Normal Bid",
      dataIndex: "normalBid",
      key: "normalBid",
      render: (val: boolean, r) => (
        <Switch
          size="small"
          checked={Boolean(val)}
          disabled={!canEdit}
          onChange={(checked) =>
            setToggleTarget({ shipper: r, kind: "normalBid", next: checked })
          }
        />
      ),
    },
    {
      title: "Platform Depth",
      dataIndex: "platformDepth",
      key: "platformDepth",
      render: (val: boolean, r) => (
        <Switch
          size="small"
          checked={Boolean(val)}
          disabled={!canEdit}
          onChange={(checked) =>
            setToggleTarget({ shipper: r, kind: "platformDepth", next: checked })
          }
        />
      ),
    },
    {
      title: "Contract Shipper",
      dataIndex: "contractShipper",
      key: "contractShipper",
      render: (val: boolean, r) => (
        <Switch
          size="small"
          checked={Boolean(val)}
          disabled={!canEdit}
          onChange={(checked) =>
            setToggleTarget({ shipper: r, kind: "contractShipper", next: checked })
          }
        />
      ),
    },
    {
      title: "Action",
      key: "action",
      width: 210,
      render: (_, r) => {
        const targetId = r.userId || r.shipperId;
        return (
          <Space size={4}>
            {canDelete && (
              <Button
                type="text"
                danger
                size="small"
                icon={<DeleteOutlined />}
                onClick={() => setDeleteTarget(r)}
              >
                Delete
              </Button>
            )}
            {canEdit && (
              <Button
                type="text"
                size="small"
                icon={<EditOutlined />}
                onClick={() => router.push(`/shipper/edit/${targetId}`)}
              >
                Edit
              </Button>
            )}
            {canView && (
              <Button
                type="text"
                size="small"
                icon={<EyeOutlined />}
                style={{ color: "#F37847", fontWeight: 600 }}
                onClick={() => router.push(`/shipper/details/${targetId}?page=${page}`)}
              >
                View
              </Button>
            )}
          </Space>
        );
      },
    },
  ];

  if (!canList) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission (shipper:list_all) to view shippers." />
    );
  }

  const blockReason = getDeleteBlockReason(deleteTarget);

  return (
    <div>
      <PageHeader
        title="Shippers"
        subtitle="Track, manage and create shippers."
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Shippers" }]}
        extra={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/shipper/create")}
            >
              + Create New Shipper
            </Button>
          )
        }
      />

      <DataTable<NormalizedShipper>
        rowKey="shipperId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        page={page}
        pageSize={pageSize}
        total={search || statusFilter ? filtered.length : total}
        onPageChange={(p, s) => {
          setLoading(true);
          setPage(p);
          setPageSize(s);
        }}
        searchValue={search}
        searchPlaceholder="Search shipper company, contact, or phone..."
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        activeFilterCount={statusFilter ? 1 : 0}
        onOpenFilter={() => setFilterOpen(true)}
        onRefresh={() => {
          setLoading(true);
          void fetchShippers();
        }}
        scrollX={1120}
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

      <ConfirmModal
        open={Boolean(toggleTarget)}
        title="Confirm Setting Change"
        description={
          toggleTarget
            ? `Are you sure you want to ${
                toggleTarget.next ? "enable" : "disable"
              } ${toggleLabels[toggleTarget.kind]} for ${
                toggleTarget.shipper.companyName || toggleTarget.shipper.contactPersonName
              }?`
            : undefined
        }
        confirmText="Confirm"
        loading={savingToggle}
        onConfirm={() => void handleConfirmToggle()}
        onCancel={() => setToggleTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={blockReason ? "Confirmation failed" : "Delete Shipper"}
        description={
          blockReason ? (
            <Alert type="warning" showIcon message={blockReason} />
          ) : (
            `Are you sure you want to delete ${
              deleteTarget?.companyName || deleteTarget?.contactPersonName
            }?`
          )
        }
        confirmText={blockReason ? "Close" : "Delete"}
        danger={!blockReason}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default ShippersListView;
