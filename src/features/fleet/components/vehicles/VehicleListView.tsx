"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CreditCardOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
  SwapOutlined,
  UserSwitchOutlined,
  } from "@ant-design/icons";
import {
  Button,
  Form,
  Modal,
  Select,
  Space,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { DriverDto, VehicleOwnerDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { exportRowsToExcel } from "@/features/shared/utils/exportExcel";
import { normalizeDriver, normalizeVehicleOwner } from "@/features/users-roles/normalizers";
import { unwrapList } from "@/features/users-roles/utils";
import { fleetApi } from "../../api/fleetApi";
import { normalizeVehicle, type NormalizedVehicle } from "../../api/fleetNormalizers";
import { formatDualDate, getExpiryHealth } from "../../utils/plateNumber";
import { appMessage as message } from "@/core/theme/feedback";

export function VehicleListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);

  const [activeTab, setActiveTab] = useState<"regular" | "contract">("regular");
  const [vehicles, setVehicles] = useState<NormalizedVehicle[]>([]);
  const [drivers, setDrivers] = useState<DriverDto[]>([]);
  const [owners, setOwners] = useState<VehicleOwnerDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);

  const [draftFilters, setDraftFilters] = useState<{
    plateType?: string;
    approvalStatus?: string;
    status?: string;
  }>({});
  const [appliedFilters, setAppliedFilters] = useState<{
    plateType?: string;
    approvalStatus?: string;
    status?: string;
  }>({});

  const [driverModalVehicle, setDriverModalVehicle] = useState<NormalizedVehicle | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState<number | null>(null);
  const [savingDriver, setSavingDriver] = useState(false);

  const [transferVehicle, setTransferVehicle] = useState<NormalizedVehicle | null>(null);
  const [selectedOwnerId, setSelectedOwnerId] = useState<number | null>(null);
  const [savingTransfer, setSavingTransfer] = useState(false);

  const [statusModalVehicle, setStatusModalVehicle] = useState<NormalizedVehicle | null>(null);
  const [nextStatus, setNextStatus] = useState<string>("PARK");
  const [savingStatus, setSavingStatus] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<NormalizedVehicle | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canCreate = Boolean(userProfile) && hasPermission(userProfile, "vehicle:create");
  const canUpdate = Boolean(userProfile) && hasPermission(userProfile, "vehicle:update");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [vehRes, drvRes, ownRes] = await Promise.all([
        fleetApi.listVehicles({ page: 1, limit: 100 }),
        fleetApi.listDrivers({ page: 1, limit: 100 }),
        fleetApi.listVehicleOwners({ page: 1, limit: 100 }),
      ]);
      if (vehRes.success && vehRes.data) {
        setVehicles(
          unwrapList<unknown>(vehRes.data, ["items", "vehicles", "data"]).map(
            normalizeVehicle
          )
        );
      }
      if (drvRes.success && drvRes.data) {
        setDrivers(
          unwrapList<unknown>(drvRes.data, ["drivers", "data", "items"]).map(
            normalizeDriver
          )
        );
      }
      if (ownRes.success && ownRes.data) {
        setOwners(
          unwrapList<unknown>(ownRes.data, ["vehicleOwners", "data", "items"]).map(
            normalizeVehicleOwner
          )
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [vehRes, drvRes, ownRes] = await Promise.all([
          fleetApi.listVehicles({ page: 1, limit: 100 }),
          fleetApi.listDrivers({ page: 1, limit: 100 }),
          fleetApi.listVehicleOwners({ page: 1, limit: 100 }),
        ]);
        if (!active) return;
        if (vehRes.success && vehRes.data) {
          setVehicles(
            unwrapList<unknown>(vehRes.data, ["items", "vehicles", "data"]).map(
              normalizeVehicle
            )
          );
        }
        if (drvRes.success && drvRes.data) {
          setDrivers(
            unwrapList<unknown>(drvRes.data, ["drivers", "data", "items"]).map(
              normalizeDriver
            )
          );
        }
        if (ownRes.success && ownRes.data) {
          setOwners(
            unwrapList<unknown>(ownRes.data, ["vehicleOwners", "data", "items"]).map(
              normalizeVehicleOwner
            )
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const filteredVehicles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      const isContract = Boolean(v.isContractVehicle);
      if (activeTab === "contract" && !isContract) return false;
      if (activeTab === "regular" && isContract) return false;
      if (appliedFilters.plateType && v.plateType !== appliedFilters.plateType) return false;
      if (
        appliedFilters.approvalStatus &&
        v.approvalStatus !== appliedFilters.approvalStatus
      ) {
        return false;
      }
      if (appliedFilters.status && v.status !== appliedFilters.status) return false;

      if (!q) return true;
      return (
        v.vehicleNumber.toLowerCase().includes(q) ||
        (v.vehicleTypeName ?? "").toLowerCase().includes(q) ||
        (v.driverName ?? "").toLowerCase().includes(q) ||
        (v.vehicleOwnerName ?? "").toLowerCase().includes(q)
      );
    });
  }, [vehicles, activeTab, appliedFilters, search]);

  const handleOpenDriverModal = (vehicle: NormalizedVehicle) => {
    setDriverModalVehicle(vehicle);
    setSelectedDriverId(vehicle.driverId ?? null);
  };

  const handleSaveDriver = async () => {
    if (!driverModalVehicle) return;
    setSavingDriver(true);
    try {
      const chosen = drivers.find((d) => d.driverId === selectedDriverId) ?? null;
      const res = await fleetApi.assignDriver(
        driverModalVehicle.vehicleId,
        chosen ? chosen.driverId : null,
        chosen ? chosen.fullName : null
      );
      if (res.success) {
        message.success(
          chosen
            ? `Assigned ${chosen.fullName} to ${driverModalVehicle.vehicleNumber}`
            : `Unassigned driver from ${driverModalVehicle.vehicleNumber}`
        );
        setDriverModalVehicle(null);
        await loadData();
      } else {
        message.error(res.error?.message || "Failed to update driver assignment");
      }
    } finally {
      setSavingDriver(false);
    }
  };

  const handleOpenTransfer = (vehicle: NormalizedVehicle) => {
    setTransferVehicle(vehicle);
    setSelectedOwnerId(vehicle.vehicleOwnerId);
  };

  const handleSaveTransfer = async () => {
    if (!transferVehicle || !selectedOwnerId) return;
    const owner = owners.find((o) => o.vehicleOwnerId === selectedOwnerId);
    if (!owner) return;
    setSavingTransfer(true);
    try {
      const res = await fleetApi.transferOwnership(
        transferVehicle.vehicleId,
        owner.vehicleOwnerId,
        owner.companyName || owner.fullName
      );
      if (res.success) {
        message.success(
          `Transferred ${transferVehicle.vehicleNumber} to ${owner.companyName || owner.fullName}`
        );
        setTransferVehicle(null);
        await loadData();
      } else {
        message.error(res.error?.message || "Ownership transfer failed");
      }
    } finally {
      setSavingTransfer(false);
    }
  };

  const handleSaveStatus = async () => {
    if (!statusModalVehicle) return;
    setSavingStatus(true);
    try {
      const res = await fleetApi.updateVehicleStatus(statusModalVehicle.vehicleId, nextStatus);
      if (res.success) {
        message.success(`Updated status to ${nextStatus}`);
        setStatusModalVehicle(null);
        await loadData();
      } else {
        message.error(res.error?.message || "Status update failed");
      }
    } finally {
      setSavingStatus(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.driverId) {
      message.warning("Please unassign the driver before deleting this vehicle.");
      setDeleteTarget(null);
      return;
    }
    setDeleting(true);
    try {
      const res = await fleetApi.deleteVehicle(deleteTarget.vehicleId);
      if (res.success) {
        message.success("Vehicle deleted");
        setDeleteTarget(null);
        await loadData();
      } else {
        message.error(res.error?.message || "Failed to delete vehicle");
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleExport = async () => {
    try {
      await exportRowsToExcel(
        filteredVehicles.map((v) => ({
          "Vehicle Number": v.vehicleNumber,
          "Plate Type": v.plateType,
          "Vehicle Type": v.vehicleTypeName || "",
          Category: v.vehicleCategoryName || "",
          Owner: v.vehicleOwnerName || "",
          Driver: v.driverName || "Unassigned",
          Capacity: `${v.capacity} ${v.unitName || "Ton"}`,
          Status: v.status,
          "Approval Status": v.approvalStatus,
          "Subscription Plan": v.subscriptionPlanName || "Basic",
          "BlueBook Expiry": v.blueBookExpiry || "",
          "Insurance Expiry": v.insuranceExpiry || "",
          "Route Permit Expiry": v.routePermitExpiry || "",
          "Fitness Expiry": v.fitnessExpiry || "",
        })),
        `lodbod-${activeTab}-vehicles.xlsx`,
        "Vehicles"
      );
      message.success("Exported vehicles to Excel");
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Export failed");
    }
  };

  const columns: ColumnsType<NormalizedVehicle> = [
    {
      title: "Vehicle Type",
      key: "vehicleTypeName",
      render: (_, r) => (
        <Space direction="vertical" size={2}>
          <span>{r.vehicleTypeName || "—"}</span>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {r.capacity} {r.unitName || "Ton"}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "Vehicle No.",
      dataIndex: "vehicleNumber",
      key: "vehicleNumber",
      render: (val: string, record) => (
        <Space direction="vertical" size={2}>
          <Link
            href={`/vehicle/details/${record.vehicleId}`}
            style={{ fontWeight: 700, color: color.TEXT_COLOR }}
          >
            {val}
          </Link>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {record.plateType} {record.plateColor ? `• ${record.plateColor}` : ""}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "Plan",
      key: "subscriptionPlanName",
      render: (_, r) => (
        <Tooltip title="Manage Vehicle Subscription Plan">
          <Link href={`/vehicle/subscription-plan/${r.vehicleId}`}>
            <Tag color="orange" icon={<CreditCardOutlined />} style={{ cursor: "pointer" }}>
              {r.subscriptionPlanName || "Basic"}
            </Tag>
          </Link>
        </Tooltip>
      ),
    },
    {
      title: "Driver",
      key: "driverName",
      render: (_, r) => (
        <Space size={6}>
          <span>{r.driverName || <Tag>Unassigned</Tag>}</span>
          {canUpdate && (
            <Tooltip title="Assign / Unassign Driver">
              <Button
                type="text"
                size="small"
                icon={<UserSwitchOutlined />}
                onClick={() => handleOpenDriverModal(r)}
              />
            </Tooltip>
          )}
        </Space>
      ),
    },
    {
      title: "Sthaniya",
      dataIndex: "sthaniyaName",
      key: "sthaniyaName",
      render: (val?: string) => val || "—",
    },
    {
      title: "Vehicle Status",
      key: "status",
      render: (_, r) => {
        const checks = [
          { label: "BlueBook", health: getExpiryHealth(r.blueBookExpiry) },
          { label: "Insurance", health: getExpiryHealth(r.insuranceExpiry) },
        ];
        const hasExpired = checks.some((c) => c.health.status === "EXPIRED");
        const hasSoon = checks.some((c) => c.health.status === "EXPIRING_SOON");
        return (
          <Space size={4} wrap>
            <span
              style={{ cursor: canUpdate ? "pointer" : "default" }}
              onClick={() => {
                if (!canUpdate) return;
                setStatusModalVehicle(r);
                setNextStatus(r.status);
              }}
            >
              <StatusTag status={r.status} />
            </span>
            <StatusTag status={r.approvalStatus} />
            <Tooltip
              title={
                <div>
                  <div>BlueBook: {formatDualDate(r.blueBookExpiry)}</div>
                  <div>Insurance: {formatDualDate(r.insuranceExpiry)}</div>
                  <div>Route Permit: {formatDualDate(r.routePermitExpiry)}</div>
                  <div>Fitness: {formatDualDate(r.fitnessExpiry)}</div>
                </div>
              }
            >
              <Tag color={hasExpired ? "error" : hasSoon ? "warning" : "success"}>
                {hasExpired ? "Expired Docs" : hasSoon ? "Expiring Soon" : "Compliant"}
              </Tag>
            </Tooltip>
          </Space>
        );
      },
    },
    {
      title: activeTab === "contract" ? "Contract Vehicle" : "Ownership",
      key: "ownership",
      render: (_, r) => (
        <Space direction="vertical" size={2}>
          <span>{r.vehicleOwnerName || "—"}</span>
          {activeTab === "contract" && <Tag color="purple">Contract</Tag>}
        </Space>
      ),
    },
    {
      title: "Action",
      key: "actions",
      fixed: "right",
      width: 240,
      render: (_, r) => (
        <Space size={4} wrap>
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            style={{ color: color.PRIMARY, fontWeight: 600 }}
            onClick={() => router.push(`/vehicle/details/${r.vehicleId}`)}
          >
            View
          </Button>
          {canUpdate && (
            <>
              <Button
                type="link"
                size="small"
                icon={<EditOutlined />}
                onClick={() => router.push(`/vehicle/edit/${r.vehicleId}`)}
              >
                Edit
              </Button>
              <Tooltip title="Transfer Ownership">
                <Button
                  type="link"
                  size="small"
                  icon={<SwapOutlined />}
                  onClick={() => handleOpenTransfer(r)}
                />
              </Tooltip>
              <Tooltip title="Delete Vehicle">
                <Button
                  type="link"
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => setDeleteTarget(r)}
                />
              </Tooltip>
            </>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Vehicles"
        subtitle="Manage regular and contract fleet vehicles, drivers, compliance documents, and subscriptions"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Vehicles" }]}
        extra={
          <Space wrap>
            <Button icon={<DownloadOutlined />} onClick={() => void handleExport()}>
              Export Excel
            </Button>
            {canCreate && (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => router.push("/vehicle/create")}
              >
                Create Vehicle
              </Button>
            )}
          </Space>
        }
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => setActiveTab(k as "regular" | "contract")}
        items={[
          {
            key: "regular",
            label: `Regular Vehicles (${vehicles.filter((v) => !v.isContractVehicle).length})`,
          },
          {
            key: "contract",
            label: `Contract Vehicles (${vehicles.filter((v) => Boolean(v.isContractVehicle)).length})`,
          },
        ]}
        style={{ marginBottom: 12 }}
      />

      <DataTable<NormalizedVehicle>
        rowKey="vehicleId"
        columns={columns}
        dataSource={filteredVehicles}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search plate number, driver, owner, type..."
        onSearchChange={setSearch}
        onOpenFilter={() => setFilterOpen(true)}
        onRefresh={() => void loadData()}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Vehicles"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setAppliedFilters(draftFilters);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraftFilters({});
          setAppliedFilters({});
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="Plate Type">
            <Select
              allowClear
              value={draftFilters.plateType}
              onChange={(v) => setDraftFilters((p) => ({ ...p, plateType: v }))}
              options={[
                { label: "Provincial", value: "PROVINCIAL" },
                { label: "Zonal", value: "ZONAL" },
                { label: "Embossed", value: "EMBOSSED" },
              ]}
            />
          </Form.Item>
          <Form.Item label="Approval Status">
            <Select
              allowClear
              value={draftFilters.approvalStatus}
              onChange={(v) => setDraftFilters((p) => ({ ...p, approvalStatus: v }))}
              options={[
                { label: "Approved", value: "APPROVED" },
                { label: "Pending", value: "PENDING" },
                { label: "TQMS Pending", value: "TQMS_PENDING" },
                { label: "Rejected", value: "REJECTED" },
                { label: "Edit Requested", value: "EDIT_REQUESTED" },
              ]}
            />
          </Form.Item>
          <Form.Item label="Vehicle Operational Status">
            <Select
              allowClear
              value={draftFilters.status}
              onChange={(v) => setDraftFilters((p) => ({ ...p, status: v }))}
              options={[
                { label: "En Route", value: "EN_ROUTE" },
                { label: "Journey Started", value: "JOURNEY_STARTED" },
                { label: "Parked", value: "PARK" },
                { label: "Off Duty", value: "OFF_DUTY" },
                { label: "Maintenance", value: "MAINTENANCE" },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>

      {/* Assign / Unassign Driver Modal */}
      <Modal
        open={Boolean(driverModalVehicle)}
        title={`Assign Driver — ${driverModalVehicle?.vehicleNumber ?? ""}`}
        onCancel={() => setDriverModalVehicle(null)}
        onOk={() => void handleSaveDriver()}
        confirmLoading={savingDriver}
        okText="Save Assignment"
        centered
      >
        <div style={{ marginTop: 12 }}>
          <Typography.Text>Select Driver (clear to unassign):</Typography.Text>
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            style={{ width: "100%", marginTop: 8 }}
            placeholder="Select a driver..."
            value={selectedDriverId ?? undefined}
            onChange={(val) => setSelectedDriverId(val ?? null)}
            options={drivers.map((d) => ({
              label: `${d.fullName} (${d.contactNumber})`,
              value: d.driverId,
            }))}
          />
        </div>
      </Modal>

      {/* Transfer Ownership Modal */}
      <Modal
        open={Boolean(transferVehicle)}
        title={`Transfer Ownership — ${transferVehicle?.vehicleNumber ?? ""}`}
        onCancel={() => setTransferVehicle(null)}
        onOk={() => void handleSaveTransfer()}
        confirmLoading={savingTransfer}
        okText="Transfer Ownership"
        centered
      >
        <div style={{ marginTop: 12 }}>
          <Typography.Text>New Vehicle Owner:</Typography.Text>
          <Select
            showSearch
            optionFilterProp="label"
            style={{ width: "100%", marginTop: 8 }}
            placeholder="Select new owner..."
            value={selectedOwnerId ?? undefined}
            onChange={(val) => setSelectedOwnerId(val)}
            options={owners.map((o) => ({
              label: `${o.companyName || o.fullName} (${o.contactNumber})`,
              value: o.vehicleOwnerId,
            }))}
          />
        </div>
      </Modal>

      {/* Change Operational Status Modal */}
      <Modal
        open={Boolean(statusModalVehicle)}
        title={`Update Vehicle Status — ${statusModalVehicle?.vehicleNumber ?? ""}`}
        onCancel={() => setStatusModalVehicle(null)}
        onOk={() => void handleSaveStatus()}
        confirmLoading={savingStatus}
        okText="Update Status"
        centered
      >
        <div style={{ marginTop: 12 }}>
          <Typography.Text>Operational Status:</Typography.Text>
          <Select
            style={{ width: "100%", marginTop: 8 }}
            value={nextStatus}
            onChange={setNextStatus}
            options={[
              { label: "Parked", value: "PARK" },
              { label: "Journey Started", value: "JOURNEY_STARTED" },
              { label: "En Route", value: "EN_ROUTE" },
              { label: "Off Duty", value: "OFF_DUTY" },
              { label: "Maintenance", value: "MAINTENANCE" },
            ]}
          />
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Vehicle"
        description={
          deleteTarget?.driverId
            ? `Vehicle ${deleteTarget.vehicleNumber} currently has driver ${deleteTarget.driverName} assigned. Please unassign the driver before deleting.`
            : `Are you sure you want to delete vehicle ${deleteTarget?.vehicleNumber}?`
        }
        danger
        confirmText="Delete"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default VehicleListView;
