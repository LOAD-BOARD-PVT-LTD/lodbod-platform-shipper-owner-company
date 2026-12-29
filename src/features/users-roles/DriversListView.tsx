"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Checkbox,
  Form,
  InputNumber,
  Modal,
  Select,
  Space,
  Spin,
  Tooltip,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission, isVehicleOwner } from "@/core/auth/rbac";
import type { VehicleDto } from "@/core/contracts/domain";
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
import { normalizeDriver, type NormalizedDriver } from "./normalizers";
import { downloadCsv, unwrapList } from "./utils";

export function DriversListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const voUser = isVehicleOwner(userProfile);

  const [rows, setRows] = useState<NormalizedDriver[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [loggedInFilter, setLoggedInFilter] = useState<boolean | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [filterForm] = Form.useForm();

  // Assign / Unassign vehicle modal state
  const [assignDriver, setAssignDriver] = useState<NormalizedDriver | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);
  const [unassignedVehicles, setUnassignedVehicles] = useState<VehicleDto[]>([]);
  const [loadingVehicles, setLoadingVehicles] = useState(false);
  const [savingAssign, setSavingAssign] = useState(false);

  // Bid authorization spinner per row
  const [authorizingId, setAuthorizingId] = useState<number | null>(null);

  // Points adjustment modal
  const [pointModalDriver, setPointModalDriver] = useState<NormalizedDriver | null>(null);
  const [pointDelta, setPointDelta] = useState<number>(10);
  const [savingPoints, setSavingPoints] = useState(false);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<NormalizedDriver | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canList = hasPermission(userProfile, ["driver:list_all", "driver:list"]);
  const canCreate = hasPermission(userProfile, "driver:create");
  const canEdit = hasPermission(userProfile, "driver:update");
  const canDelete = hasPermission(userProfile, "driver:delete");
  const canView = hasPermission(userProfile, "driver:detail");
  const canUpdatePoints = hasPermission(userProfile, ["point:update", "driver:update"]);

  const fetchDrivers = useCallback(async () => {
    if (!canList) return;
    try {
      const res = await bffProxy<unknown>("users/drivers", {
        query: {
          page,
          limit: pageSize,
          search: search || undefined,
          status: statusFilter,
          isLoggedIn: loggedInFilter,
        },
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
  }, [canList, page, pageSize, search, statusFilter, loggedInFilter]);

  useEffect(() => {
    void fetchDrivers();
  }, [fetchDrivers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((d) => {
      if (statusFilter && d.status !== statusFilter && d.accountStatusRaw !== statusFilter) {
        return false;
      }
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

  const openAssignModal = async (driver: NormalizedDriver) => {
    setAssignDriver(driver);
    setSelectedVehicleId(driver.assignedVehicleId ?? null);
    setLoadingVehicles(true);
    setUnassignedVehicles([]);
    try {
      const [vehRes] = await Promise.all([
        bffProxy<unknown>(`vehicle/get-vehicle/${driver.driverId}`),
        bffProxy<unknown>("vehicle/unassign-driver", { query: { page: 1, limit: 20 } }),
      ]);
      let list = vehRes.success && vehRes.data
        ? unwrapList<VehicleDto>(vehRes.data, ["vehicles", "data", "items"])
        : [];
      if (list.length === 0) {
        const fallback = await bffProxy<unknown>("vehicle/unassign-vehicle", {
          query: { page: 1, limit: 50 },
        });
        if (fallback.success && fallback.data) {
          list = unwrapList<VehicleDto>(fallback.data, ["vehicles", "data", "items"]);
        }
      }
      setUnassignedVehicles(list);
    } finally {
      setLoadingVehicles(false);
    }
  };

  const handleSaveAssignVehicle = async () => {
    if (!assignDriver) return;
    setSavingAssign(true);
    try {
      const res = await bffProxy("vehicle/assign-driver", {
        method: "POST",
        body: {
          driverId: assignDriver.driverId,
          vehicleId: selectedVehicleId,
          bidAuthority: selectedVehicleId ? assignDriver.bidAuthority : false,
        },
      });
      if (res.success) {
        const matchedVeh = unassignedVehicles.find(
          (v) => v.vehicleId === selectedVehicleId
        );
        setRows((prev) =>
          prev.map((d) =>
            d.driverId === assignDriver.driverId
              ? {
                  ...d,
                  assignedVehicleId: selectedVehicleId,
                  assignedVehicleNumber: selectedVehicleId
                    ? matchedVeh?.vehicleNumber ?? d.assignedVehicleNumber
                    : null,
                  bidAuthority: selectedVehicleId ? d.bidAuthority : false,
                }
              : d
          )
        );
        message.success(
          selectedVehicleId
            ? "Vehicle assigned successfully."
            : "Vehicle unassigned successfully."
        );
        setAssignDriver(null);
      } else {
        message.error(res.error?.message ?? "Vehicle assignment failed.");
      }
    } finally {
      setSavingAssign(false);
    }
  };

  const handleToggleAuthorized = async (driver: NormalizedDriver, nextChecked: boolean) => {
    if (!driver.assignedVehicleNumber && !driver.assignedVehicleId) {
      message.error("Vehicle not found for this driver.");
      return;
    }
    setAuthorizingId(driver.driverId);
    try {
      let vehicleId = driver.assignedVehicleId ?? null;
      if (!vehicleId && driver.assignedVehicleNumber) {
        const vRes = await bffProxy<unknown>("vehicle", {
          query: { page: 1, limit: 20, search: driver.assignedVehicleNumber },
        });
        if (vRes.success && vRes.data) {
          const vList = unwrapList<VehicleDto>(vRes.data, ["vehicles", "data", "items"]);
          vehicleId =
            vList.find((v) => v.vehicleNumber === driver.assignedVehicleNumber)
              ?.vehicleId ?? null;
        }
      }
      const res = await bffProxy("vehicle/assign-driver", {
        method: "POST",
        body: {
          driverId: driver.driverId,
          vehicleId,
          bidAuthority: nextChecked,
        },
      });
      if (res.success) {
        setRows((prev) =>
          prev.map((d) =>
            d.driverId === driver.driverId ? { ...d, bidAuthority: nextChecked } : d
          )
        );
        message.success(
          nextChecked
            ? "Driver is Authorized to Bid."
            : "Driver is Unauthorized to Bid."
        );
      } else {
        message.error(res.error?.message ?? "Error updating driver Bid Authorization Status.");
      }
    } finally {
      setAuthorizingId(null);
    }
  };

  const handleSavePoints = async () => {
    if (!pointModalDriver || pointDelta <= 0) {
      message.error("Point value should be greater than 0.");
      return;
    }
    setSavingPoints(true);
    try {
      const targetUserId = pointModalDriver.userId || pointModalDriver.driverId;
      const res = await bffProxy("payment/point", {
        method: "POST",
        body: {
          userId: targetUserId,
          transactionAmount: pointDelta,
          paymentMethod: "admin_adjustment",
        },
      });
      if (res.success) {
        setRows((prev) =>
          prev.map((d) =>
            d.driverId === pointModalDriver.driverId
              ? { ...d, pointsBalance: d.pointsBalance + pointDelta }
              : d
          )
        );
        message.success("Points assigned successfully.");
        setPointModalDriver(null);
      } else {
        message.error(res.error?.message ?? "Failed to assign points.");
      }
    } finally {
      setSavingPoints(false);
    }
  };

  const getDeleteBlockReason = (d: NormalizedDriver | null): string | null => {
    if (!d) return null;
    if (d.assignedVehicleNumber && d.ongoingBids > 0) {
      return `This driver is currently assigned to vehicle ${d.assignedVehicleNumber} and has ${d.ongoingBids} ongoing bid(s).`;
    }
    if (d.assignedVehicleNumber) {
      return `This driver is currently assigned to vehicle ${d.assignedVehicleNumber}. Please unassign the vehicle before deleting.`;
    }
    if (d.ongoingBids > 0) {
      return `This driver has ${d.ongoingBids} ongoing bid(s).`;
    }
    return null;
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
      const res = await bffProxy(`users/driver/${deleteTarget.driverId}`, {
        method: "DELETE",
      });
      if (res.success) {
        message.success("Driver deleted successfully.");
        setRows((prev) => prev.filter((d) => d.driverId !== deleteTarget.driverId));
        setTotal((t) => Math.max(0, t - 1));
      } else {
        message.error(res.error?.message ?? "Driver delete failed.");
      }
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleExportCsv = () => {
    try {
      downloadCsv(
        filtered.map((d) => ({
          Name: d.fullName,
          "Contact No.": d.contactNumber,
          "Assigned Vehicle": d.assignedVehicleNumber ?? "Not Assigned",
          ...(voUser ? {} : { "Vehicle Owner": d.vehicleOwnerName || "N/A" }),
          "Authorized to Bid": d.bidAuthority ? "Yes" : "No",
          Points: d.pointsBalance,
          Status: d.status,
        })),
        "driver_list"
      );
      message.success("CSV exported.");
    } catch (err) {
      message.warning(err instanceof Error ? err.message : "Failed to export CSV.");
    }
  };

  const columns: ColumnsType<NormalizedDriver> = [
    {
      title: "Name",
      dataIndex: "fullName",
      key: "fullName",
      render: (val: string, r) => (
        <span style={{ fontWeight: 600 }}>
          {val || `${r.firstName} ${r.lastName}`}
        </span>
      ),
    },
    {
      title: "Contact No.",
      dataIndex: "contactNumber",
      key: "contactNumber",
    },
    {
      title: "Assigned Vehicle",
      key: "assignedVehicleNumber",
      render: (_, r) => (
        <Space style={{ justifyContent: "space-between", width: "100%" }}>
          <span>{r.assignedVehicleNumber ?? "Not Assigned"}</span>
          {canEdit &&
            (r.assignedVehicleNumber ? (
              <Tooltip
                title={
                  r.bidAuthority
                    ? "Un-authorize bidder first, then change the vehicle."
                    : "Change or unassign vehicle"
                }
              >
                <Button
                  type="text"
                  size="small"
                  icon={<EditOutlined />}
                  disabled={r.bidAuthority}
                  onClick={() => void openAssignModal(r)}
                />
              </Tooltip>
            ) : (
              <Tooltip title="Assign vehicle">
                <Button
                  type="text"
                  size="small"
                  icon={<PlusOutlined />}
                  onClick={() => void openAssignModal(r)}
                />
              </Tooltip>
            ))}
        </Space>
      ),
    },
    ...(!voUser
      ? [
          {
            title: "Vehicle Owner",
            dataIndex: "vehicleOwnerName",
            key: "vehicleOwnerName",
            render: (v?: string) => v || "—",
          },
        ]
      : []),
    {
      title: "Authorized to bid",
      key: "bidAuthority",
      render: (_, r) => (
        <Tooltip
          title={
            !r.assignedVehicleNumber
              ? "Assign vehicle first to authorize bid."
              : undefined
          }
        >
          <span>
            {authorizingId === r.driverId ? (
              <Spin size="small" />
            ) : (
              <Checkbox
                checked={Boolean(r.bidAuthority && r.assignedVehicleNumber)}
                disabled={!canEdit || !r.assignedVehicleNumber}
                onChange={(e) => void handleToggleAuthorized(r, e.target.checked)}
              />
            )}
          </span>
        </Tooltip>
      ),
    },
    {
      title: "Points",
      dataIndex: "pointsBalance",
      key: "pointsBalance",
      render: (v: number, r) => (
        <Button
          type="link"
          size="small"
          disabled={!canUpdatePoints}
          onClick={() => {
            setPointModalDriver(r);
            setPointDelta(10);
          }}
        >
          {(v ?? 0).toLocaleString()}
        </Button>
      ),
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
      width: 210,
      render: (_, r) => (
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
              onClick={() => router.push(`/driver/edit/${r.driverId}`)}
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
              onClick={() => router.push(`/driver/details/${r.driverId}`)}
            >
              View
            </Button>
          )}
        </Space>
      ),
    },
  ];

  if (!canList) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission (driver:list) to view drivers." />
    );
  }

  const blockReason = getDeleteBlockReason(deleteTarget);

  return (
    <div>
      <PageHeader
        title="Drivers"
        subtitle="Track, manage and create drivers."
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Drivers" }]}
        extra={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/driver/create")}
            >
              + Create New Driver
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
        total={search || statusFilter || loggedInFilter !== undefined ? filtered.length : total}
        onPageChange={(p, s) => {
          setLoading(true);
          setPage(p);
          setPageSize(s);
        }}
        searchValue={search}
        searchPlaceholder="Search driver name, license, or phone..."
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        activeFilterCount={(statusFilter ? 1 : 0) + (loggedInFilter !== undefined ? 1 : 0)}
        onOpenFilter={() => setFilterOpen(true)}
        onRefresh={() => {
          setLoading(true);
          void fetchDrivers();
        }}
        toolbarExtra={
          <Button icon={<DownloadOutlined />} onClick={handleExportCsv}>
            Export CSV
          </Button>
        }
        scrollX={1080}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Drivers"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          const vals = filterForm.getFieldsValue();
          setStatusFilter(vals.status);
          setLoggedInFilter(vals.isLoggedIn);
          setPage(1);
          setFilterOpen(false);
        }}
        onReset={() => {
          filterForm.resetFields();
          setStatusFilter(undefined);
          setLoggedInFilter(undefined);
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
          <Form.Item name="isLoggedIn" label="Login Status">
            <Select
              allowClear
              placeholder="Select login status"
              options={[
                { label: "Logged In", value: true },
                { label: "Not Logged In", value: false },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>

      <Modal
        open={Boolean(assignDriver)}
        title={`Assign Vehicle — ${assignDriver?.fullName || ""}`}
        okText="Save"
        confirmLoading={savingAssign}
        onOk={() => void handleSaveAssignVehicle()}
        onCancel={() => setAssignDriver(null)}
      >
        <div style={{ marginTop: 12 }}>
          <div style={{ marginBottom: 8, fontWeight: 500 }}>Vehicles List</div>
          <Select
            style={{ width: "100%" }}
            loading={loadingVehicles}
            disabled={loadingVehicles}
            showSearch
            optionFilterProp="label"
            value={selectedVehicleId}
            onChange={(val) => setSelectedVehicleId(val ?? null)}
            options={[
              ...unassignedVehicles.map((v) => ({
                label: v.vehicleNumber,
                value: v.vehicleId,
              })),
              ...(assignDriver?.assignedVehicleId &&
              !unassignedVehicles.some((v) => v.vehicleId === assignDriver.assignedVehicleId)
                ? [
                    {
                      label:
                        assignDriver.assignedVehicleNumber ||
                        `Vehicle #${assignDriver.assignedVehicleId}`,
                      value: assignDriver.assignedVehicleId,
                    },
                  ]
                : []),
              { label: "Unassign Vehicle", value: null as unknown as number },
            ]}
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(pointModalDriver)}
        title={`Add Points — ${pointModalDriver?.fullName || ""}`}
        okText="Confirm"
        confirmLoading={savingPoints}
        onOk={() => void handleSavePoints()}
        onCancel={() => setPointModalDriver(null)}
      >
        <Space direction="vertical" style={{ width: "100%", marginTop: 8 }}>
          <div>Current Balance: {(pointModalDriver?.pointsBalance ?? 0).toLocaleString()} pts</div>
          <InputNumber
            min={1}
            step={10}
            value={pointDelta}
            onChange={(val) => setPointDelta(Number(val ?? 0))}
            style={{ width: "100%" }}
            addonAfter="Points"
          />
        </Space>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={blockReason ? "Confirmation failed" : "Delete Driver"}
        description={
          blockReason ? (
            <Alert type="warning" showIcon message={blockReason} />
          ) : (
            `Are you sure you want to delete ${deleteTarget?.fullName}?`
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

export default DriversListView;
