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
  Form,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Tooltip,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter, useSearchParams } from "next/navigation";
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
import { normalizeVehicleOwner, type NormalizedVehicleOwner } from "./normalizers";
import { downloadCsv, unwrapList } from "./utils";

type OwnerTabKey = "all_owners" | "contract_owners";

export function VehicleOwnersListView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const userProfile = useAppStore((s) => s.userProfile);

  const paramTab = searchParams.get("tab");
  const activeTab: OwnerTabKey =
    paramTab === "contract_owners" ? "contract_owners" : "all_owners";

  const [rows, setRows] = useState<NormalizedVehicleOwner[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [loggedInFilter, setLoggedInFilter] = useState<boolean | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [exporting, setExporting] = useState(false);
  const [filterForm] = Form.useForm();

  const [contractTarget, setContractTarget] = useState<{
    owner: NormalizedVehicleOwner;
    next: boolean;
  } | null>(null);
  const [savingContract, setSavingContract] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<NormalizedVehicleOwner | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [pointModalOwner, setPointModalOwner] = useState<NormalizedVehicleOwner | null>(null);
  const [pointDelta, setPointDelta] = useState<number>(10);
  const [savingPoints, setSavingPoints] = useState(false);

  const canList = hasPermission(userProfile, [
    "vehicle_owner:list_all",
    "vehicle_owner:list",
  ]);
  const canCreate = hasPermission(userProfile, "vehicle_owner:create");
  const canEdit = hasPermission(userProfile, "vehicle_owner:update");
  const canDelete = hasPermission(userProfile, "vehicle_owner:delete");
  const canView = hasPermission(userProfile, "vehicle_owner:detail");
  const canUpdatePoints = hasPermission(userProfile, ["point:update", "vehicle_owner:update"]);

  const fetchOwners = useCallback(async () => {
    if (!canList) return;
    try {
      const res = await bffProxy<unknown>("auth/vehicle-owners", {
        query: {
          page,
          limit: pageSize,
          search: search || undefined,
          contract: activeTab === "contract_owners" ? true : undefined,
          accountStatus: statusFilter || undefined,
          isLoggedIn: loggedInFilter,
        },
      });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, [
          "vehicleOwners",
          "data",
          "items",
        ]).map(normalizeVehicleOwner);
        setRows(list);
        setTotal(res.meta?.total ?? extractListTotal(res.data, list.length));
      } else {
        message.error(res.error?.message ?? "Failed to load vehicle owners.");
      }
    } finally {
      setLoading(false);
    }
  }, [canList, activeTab, page, pageSize, search, statusFilter, loggedInFilter]);

  useEffect(() => {
    void fetchOwners();
  }, [fetchOwners]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((o) => {
      if (activeTab === "contract_owners" && !o.contractOwner && rows.some((r) => r.contractOwner)) {
        return false;
      }
      if (statusFilter && o.status !== statusFilter && o.accountStatusRaw !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (o.companyName ?? "").toLowerCase().includes(q) ||
        o.fullName.toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q) ||
        o.contactNumber.includes(q)
      );
    });
  }, [rows, activeTab, search, statusFilter]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await bffProxy<unknown>("auth/vehicle-owners/v3", {
        query: {
          page: 1,
          limit: 500,
          search: search || undefined,
          contract: activeTab === "contract_owners" ? true : undefined,
        },
      });
      const source =
        res.success && res.data
          ? unwrapList<unknown>(res.data, ["vehicleOwners", "data", "items"]).map(
              normalizeVehicleOwner
            )
          : filtered;
      const exportRows = (source.length > 0 ? source : filtered).map((o, idx) => ({
        "S.N": idx + 1,
        Name: o.companyName || o.fullName,
        "Contact No.": o.contactNumber,
        "Company Contact No.": o.companyContactNumber || "—",
        "No. of Vehicles": o.totalVehicles,
        "Completed Bids": o.completedBids,
        Status: o.status,
        Points: o.pointsBalance,
      }));
      downloadCsv(
        exportRows,
        activeTab === "contract_owners"
          ? "LODBOD_Contract_Vehicle_Owner_List"
          : "LODBOD_Vehicle_Owner_List"
      );
      message.success("CSV exported.");
    } catch (err) {
      message.warning(err instanceof Error ? err.message : "Failed to export CSV.");
    } finally {
      setExporting(false);
    }
  };

  const handleConfirmContract = async () => {
    if (!contractTarget) return;
    setSavingContract(true);
    try {
      const targetUserId = contractTarget.owner.userId || contractTarget.owner.vehicleOwnerId;
      const res = await bffProxy(`users/contract-owner/${targetUserId}`, {
        method: "PUT",
        body: { contractOwner: contractTarget.next },
      });
      if (res.success) {
        setRows((prev) =>
          prev.map((o) =>
            o.vehicleOwnerId === contractTarget.owner.vehicleOwnerId
              ? { ...o, contractOwner: contractTarget.next }
              : o
          )
        );
        message.success("Contract vehicle owner status updated.");
      } else {
        message.error(res.error?.message ?? "Failed to update contract status.");
      }
    } finally {
      setSavingContract(false);
      setContractTarget(null);
    }
  };

  const getDeleteBlockReason = (o: NormalizedVehicleOwner | null): string | null => {
    if (!o) return null;
    const reasons: string[] = [];
    if (o.totalVehicles > 0) reasons.push(`${o.totalVehicles} vehicle(s)`);
    if (o.pendingVehicles > 0) reasons.push(`${o.pendingVehicles} pending vehicle(s)`);
    if (o.approvalPendingVehicles > 0)
      reasons.push(`${o.approvalPendingVehicles} approval pending vehicle(s)`);
    if (o.editRequestedVehicles > 0)
      reasons.push(`${o.editRequestedVehicles} edit requested vehicle(s)`);
    if (o.driverCount > 0) reasons.push(`${o.driverCount} driver(s)`);
    if (o.ongoingBids > 0) reasons.push(`${o.ongoingBids} ongoing bid(s)`);
    if (reasons.length === 0) return null;
    return `This owner cannot be deleted because they have ${reasons.join(", ")}.`;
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
      const targetUserId = deleteTarget.userId || deleteTarget.vehicleOwnerId;
      const res = await bffProxy(`users/${targetUserId}`, { method: "DELETE" });
      if (res.success) {
        message.success("Vehicle Owner deleted successfully.");
        setRows((prev) =>
          prev.filter((o) => o.vehicleOwnerId !== deleteTarget.vehicleOwnerId)
        );
        setTotal((t) => Math.max(0, t - 1));
      } else {
        message.error(res.error?.message ?? "Vehicle Owner delete failed.");
      }
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleSavePoints = async () => {
    if (!pointModalOwner || pointDelta <= 0) {
      message.error("Point value should be greater than 0.");
      return;
    }
    setSavingPoints(true);
    try {
      const targetUserId = pointModalOwner.userId || pointModalOwner.vehicleOwnerId;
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
          prev.map((o) =>
            o.vehicleOwnerId === pointModalOwner.vehicleOwnerId
              ? { ...o, pointsBalance: o.pointsBalance + pointDelta }
              : o
          )
        );
        message.success("Points assigned successfully.");
        setPointModalOwner(null);
      } else {
        message.error(res.error?.message ?? "Failed to assign points.");
      }
    } finally {
      setSavingPoints(false);
    }
  };

  const columns: ColumnsType<NormalizedVehicleOwner> = [
    {
      title: "Name",
      key: "name",
      render: (_, r) => (
        <div>
          <div style={{ fontWeight: 600 }}>
            {r.vehicleOwnerCategory === "COMPANY" || r.companyName
              ? r.companyName || r.fullName
              : r.fullName}
          </div>
          {r.companyName && r.fullName !== "—" && (
            <div style={{ fontSize: 12, color: "#667085" }}>{r.fullName}</div>
          )}
        </div>
      ),
    },
    {
      title: "Contact No.",
      dataIndex: "contactNumber",
      key: "contactNumber",
      render: (v?: string) => v || "—",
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
      render: (p: number, r) => (
        <Button
          type="link"
          size="small"
          disabled={!canUpdatePoints}
          onClick={() => {
            setPointModalOwner(r);
            setPointDelta(10);
          }}
        >
          {(p ?? 0).toLocaleString()}
        </Button>
      ),
    },
    {
      title: "Action",
      key: "action",
      width: 260,
      render: (_, r) => {
        const targetId = r.userId || r.vehicleOwnerId;
        return (
          <Space size={4}>
            {canEdit && (
              <Tooltip title="Toggle Contract Vehicle Owner">
                <Switch
                  size="small"
                  checked={r.contractOwner}
                  onChange={(checked) => setContractTarget({ owner: r, next: checked })}
                />
              </Tooltip>
            )}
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
                onClick={() => router.push(`/vehicle-owner/edit/${targetId}`)}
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
                onClick={() =>
                  router.push(`/vehicle-owner/details/${targetId}?page=${page}`)
                }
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
      <AccessRestrictedCard subtitle="You do not have permission (vehicle_owner:list_all) to view vehicle owners." />
    );
  }

  const blockReason = getDeleteBlockReason(deleteTarget);

  return (
    <div>
      <PageHeader
        title="Vehicle Owner"
        subtitle="Manage fleet carriers, TQMS verification, contracts, and point balances"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Vehicle Owner" }]}
        extra={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/vehicle-owner/create")}
            >
              + Create New Vehicle Owner
            </Button>
          )
        }
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => {
          const next = k as OwnerTabKey;
          setLoading(true);
          setPage(1);
          setSearch("");
          router.replace(`/vehicle-owner?tab=${next}`);
        }}
        items={[
          { key: "all_owners", label: "All Vehicle Owners" },
          { key: "contract_owners", label: "Contract Vehicle Owners" },
        ]}
      />

      <DataTable<NormalizedVehicleOwner>
        rowKey="vehicleOwnerId"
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
        searchPlaceholder="Search carrier name, email, or phone..."
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        activeFilterCount={(statusFilter ? 1 : 0) + (loggedInFilter !== undefined ? 1 : 0)}
        onOpenFilter={() => setFilterOpen(true)}
        onRefresh={() => {
          setLoading(true);
          void fetchOwners();
        }}
        toolbarExtra={
          <Button
            icon={<DownloadOutlined />}
            loading={exporting}
            onClick={() => void handleExportCsv()}
          >
            Export CSV
          </Button>
        }
        scrollX={1120}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Vehicle Owners"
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

      <ConfirmModal
        open={Boolean(contractTarget)}
        title="Contract Vehicle Owner Status"
        description={
          contractTarget
            ? `Are you sure you want to ${
                contractTarget.next ? "mark" : "remove"
              } ${
                contractTarget.owner.companyName || contractTarget.owner.fullName
              } as a Contract Vehicle Owner?`
            : undefined
        }
        confirmText="Update"
        loading={savingContract}
        onConfirm={() => void handleConfirmContract()}
        onCancel={() => setContractTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={blockReason ? "Confirmation failed" : "Delete Vehicle Owner"}
        description={
          blockReason ? (
            <Alert type="warning" showIcon message={blockReason} />
          ) : (
            `Are you sure you want to delete ${
              deleteTarget?.companyName || deleteTarget?.fullName
            }?`
          )
        }
        confirmText={blockReason ? "Close" : "Delete"}
        danger={!blockReason}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <Modal
        open={Boolean(pointModalOwner)}
        title={`Add Points — ${
          pointModalOwner?.companyName || pointModalOwner?.fullName || ""
        }`}
        okText="Confirm"
        confirmLoading={savingPoints}
        onOk={() => void handleSavePoints()}
        onCancel={() => setPointModalOwner(null)}
      >
        <Space direction="vertical" style={{ width: "100%", marginTop: 8 }}>
          <div>Current Balance: {(pointModalOwner?.pointsBalance ?? 0).toLocaleString()} pts</div>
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
    </div>
  );
}

export default VehicleOwnersListView;
