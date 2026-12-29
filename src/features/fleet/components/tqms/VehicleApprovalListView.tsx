"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckOutlined,
  CloseOutlined,
  EditOutlined,
  EyeOutlined,
  SwapOutlined,
} from "@ant-design/icons";
import { Button, Modal, Select, Space, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { VehicleDto, VehicleOwnerDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { normalizeVehicleOwner } from "@/features/users-roles/normalizers";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { fleetApi } from "../../api/fleetApi";
import { normalizeVehicle, type NormalizedVehicle } from "../../api/fleetNormalizers";
import { formatDualDate } from "../../utils/plateNumber";
import AccessRestrictedCard from "../AccessRestrictedCard";
import ReviewActionModal, { type ReviewActionKind } from "./ReviewActionModal";

export type ApprovalQueueMode =
  | "tqms-pending"
  | "tqms-all"
  | "lodbod-pending"
  | "pending"
  | "rejected"
  | "declined"
  | "edit-requested"
  | "approval"
  | "awaiting-approval"
  | "awaiting-admin-approval";

const QUEUE_META: Record<
  ApprovalQueueMode,
  {
    title: string;
    subtitle: string;
    statusFilter?: VehicleDto["approvalStatus"][];
    queryParams?: Record<string, string | number | boolean>;
    source: "tqms" | "rejected" | "vehicles";
    detailBasePath: "/pending/vehicle-details" | "/vehicle-details" | "/vehicle/details";
  }
> = {
  "tqms-pending": {
    title: "Pending Vehicles",
    subtitle: "Vehicles awaiting TQMS verification before onboarding",
    statusFilter: ["TQMS_PENDING", "PENDING"],
    queryParams: { status: "pending" },
    source: "vehicles",
    detailBasePath: "/pending/vehicle-details",
  },
  "tqms-all": {
    title: "TQMS Vehicles",
    subtitle: "All vehicles synced with TQMS verification registry",
    source: "vehicles",
    detailBasePath: "/vehicle-details",
  },
  "lodbod-pending": {
    title: "Load Board Pending Vehicles",
    subtitle: "Vehicles synced from TQMS awaiting LODBOD administrative approval",
    statusFilter: ["PENDING", "AWAITING_ADMIN", "TQMS_PENDING"],
    queryParams: { adminApproval: false },
    source: "vehicles",
    detailBasePath: "/vehicle/details",
  },
  pending: {
    title: "Pending Vehicles",
    subtitle: "Vehicles awaiting verification and onboarding approval",
    statusFilter: ["PENDING", "TQMS_PENDING", "AWAITING_ADMIN"],
    queryParams: { status: "pending" },
    source: "tqms",
    detailBasePath: "/pending/vehicle-details",
  },
  rejected: {
    title: "Rejected Vehicle List",
    subtitle: "Vehicles rejected during TQMS or platform review",
    statusFilter: ["REJECTED"],
    queryParams: { status: "rejected" },
    source: "rejected",
    detailBasePath: "/vehicle/details",
  },
  declined: {
    title: "Declined Vehicles",
    subtitle: "Vehicles declined by co-owners or verification reviewers",
    statusFilter: ["DECLINED", "REJECTED"],
    queryParams: { status: "declined" },
    source: "rejected",
    detailBasePath: "/vehicle/details",
  },
  "edit-requested": {
    title: "Edit Requested Vehicle List",
    subtitle: "Vehicles requiring plate number or document corrections",
    statusFilter: ["EDIT_REQUESTED"],
    queryParams: { status: "edit_requested" },
    source: "vehicles",
    detailBasePath: "/vehicle/details",
  },
  approval: {
    title: "Approval Vehicle List",
    subtitle: "Review and approve pending fleet vehicles",
    statusFilter: ["PENDING", "AWAITING_ADMIN", "TQMS_PENDING"],
    queryParams: { status: "approval_pending" },
    source: "vehicles",
    detailBasePath: "/vehicle/details",
  },
  "awaiting-approval": {
    title: "Awaiting Approval Vehicle",
    subtitle: "Vehicles pending reviewer approval",
    statusFilter: ["PENDING", "AWAITING_ADMIN", "TQMS_PENDING"],
    queryParams: { status: "approval_pending" },
    source: "vehicles",
    detailBasePath: "/vehicle/details",
  },
  "awaiting-admin-approval": {
    title: "Awaiting Admin Approval Vehicles",
    subtitle: "Vehicles verified by owners and awaiting final admin sign-off",
    statusFilter: ["AWAITING_ADMIN", "PENDING", "TQMS_PENDING"],
    queryParams: { adminApproval: false },
    source: "vehicles",
    detailBasePath: "/vehicle/details",
  },
};

export function VehicleApprovalListView({ mode }: { mode: ApprovalQueueMode }) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canAccess = hasPermission(userProfile, [
    "tqms:list_all",
    "tqms:list",
    "vehicle:list_all",
    "vehicle:list",
    "vehicle:approve",
  ]);
  const canReview = hasPermission(userProfile, [
    "tqms:update",
    "vehicle:approve",
    "vehicle:update",
  ]);
  const meta = QUEUE_META[mode];

  const [vehicles, setVehicles] = useState<NormalizedVehicle[]>([]);
  const [owners, setOwners] = useState<VehicleOwnerDto[]>([]);
  const [loading, setLoading] = useState(canAccess);
  const [search, setSearch] = useState("");
  const [plateFilter, setPlateFilter] = useState<string | undefined>(undefined);
  const [appliedPlate, setAppliedPlate] = useState<string | undefined>(undefined);
  const [filterOpen, setFilterOpen] = useState(false);

  const [reviewState, setReviewState] = useState<{
    open: boolean;
    action: ReviewActionKind;
    vehicle: NormalizedVehicle | null;
  }>({ open: false, action: "APPROVE", vehicle: null });
  const [submitting, setSubmitting] = useState(false);

  const [quickConfirm, setQuickConfirm] = useState<{
    vehicle: NormalizedVehicle;
    action: "accepted" | "declined" | "approved";
    title: string;
    description: string;
  } | null>(null);

  const [changeOwnerTarget, setChangeOwnerTarget] = useState<NormalizedVehicle | null>(null);
  const [newOwnerContact, setNewOwnerContact] = useState<string | undefined>(undefined);
  const [changingOwner, setChangingOwner] = useState(false);

  const fetchQueueData = useCallback(async () => {
    const [res, ownRes] = await Promise.all([
      meta.source === "tqms"
        ? fleetApi.listTqmsVehicles({ page: 1, limit: 100, ...(meta.queryParams ?? {}) })
        : meta.source === "rejected"
        ? fleetApi.listRejectedVehicles({ page: 1, limit: 100, ...(meta.queryParams ?? {}) })
        : fleetApi.listVehicles({ page: 1, limit: 100, ...(meta.queryParams ?? {}) }),
      mode === "rejected"
        ? fleetApi.listVehicleOwnersV2({ page: 1, limit: 100 })
        : Promise.resolve(null),
    ]);

    return {
      vehiclesList:
        res.success && res.data
          ? unwrapList<unknown>(res.data, ["items", "vehicles", "data"]).map(
              normalizeVehicle
            )
          : [],
      ownersList:
        ownRes && ownRes.success && ownRes.data
          ? unwrapList<unknown>(ownRes.data, ["vehicleOwners", "data", "items"]).map(
              normalizeVehicleOwner
            )
          : null,
    };
  }, [meta.source, meta.queryParams, mode]);

  const loadData = useCallback(async () => {
    if (!canAccess) return;
    setLoading(true);
    try {
      const { vehiclesList, ownersList } = await fetchQueueData();
      setVehicles(vehiclesList);
      if (ownersList) setOwners(ownersList);
    } finally {
      setLoading(false);
    }
  }, [canAccess, fetchQueueData]);

  useEffect(() => {
    if (!canAccess) return;
    let active = true;
    (async () => {
      try {
        const { vehiclesList, ownersList } = await fetchQueueData();
        if (!active) return;
        setVehicles(vehiclesList);
        if (ownersList) setOwners(ownersList);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [canAccess, fetchQueueData]);

  const filteredData = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (meta.statusFilter && meta.statusFilter.length > 0) {
        if (!meta.statusFilter.includes(v.approvalStatus)) {
          return false;
        }
      }
      if (appliedPlate && v.plateType !== appliedPlate) return false;
      if (!q) return true;
      return (
        v.vehicleNumber.toLowerCase().includes(q) ||
        (v.vehicleOwnerName ?? "").toLowerCase().includes(q) ||
        (v.vehicleTypeName ?? "").toLowerCase().includes(q) ||
        (v.sthaniyaName ?? "").toLowerCase().includes(q)
      );
    });
  }, [vehicles, meta.statusFilter, appliedPlate, search]);

  const handleReviewSubmit = async (values: {
    action: ReviewActionKind;
    reason?: string;
    requestedVehicleNumber?: string;
  }) => {
    if (!reviewState.vehicle) return;
    setSubmitting(true);
    try {
      const res = await fleetApi.submitVehicleApproval({
        vehicleId: reviewState.vehicle.vehicleId,
        action: values.action,
        reason: values.reason,
        requestedVehicleNumber: values.requestedVehicleNumber,
      });
      if (res.success) {
        message.success(
          values.action === "APPROVE"
            ? "Vehicle approved successfully"
            : values.action === "REJECT"
            ? "Vehicle rejected"
            : "Edit request sent to vehicle owner"
        );
        setReviewState({ open: false, action: "APPROVE", vehicle: null });
        await loadData();
      } else {
        message.error(res.error?.message || "Failed to update approval status");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickAction = async () => {
    if (!quickConfirm) return;
    setSubmitting(true);
    try {
      const contactNumber =
        quickConfirm.vehicle.vehicleOwnerEntries?.[0]?.contactNumber ?? "";
      const res = await fleetApi.vehicleAction(quickConfirm.vehicle.vehicleId, {
        action: quickConfirm.action,
        contactNumber,
      });
      if (res.success) {
        message.success("Vehicle action completed");
        setQuickConfirm(null);
        await loadData();
      } else {
        message.error(res.error?.message || "Action failed");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmChangeOwner = async () => {
    if (!changeOwnerTarget || !newOwnerContact) {
      message.warning("Please select a new owner");
      return;
    }
    setChangingOwner(true);
    try {
      const chosenOwner = owners.find((o) => o.contactNumber === newOwnerContact);
      const prevOwner = changeOwnerTarget.vehicleOwnerEntries?.[0];
      const res = await fleetApi.shiftVehicleOwner(changeOwnerTarget.vehicleId, {
        newOwnerContactNumber: newOwnerContact,
        contactNumber: prevOwner?.contactNumber ?? "",
        action: "change_owner",
      });
      let finalSuccess = res.success;
      let finalErrMsg = res.error?.message;
      if (!res.success && chosenOwner) {
        const transferRes = await fleetApi.transferOwnership(
          changeOwnerTarget.vehicleId,
          chosenOwner.vehicleOwnerId,
          chosenOwner.companyName || chosenOwner.fullName,
          changeOwnerTarget.vehicleOwnerId
        );
        finalSuccess = transferRes.success;
        finalErrMsg = transferRes.error?.message || finalErrMsg;
      }
      if (finalSuccess) {
        message.success("Vehicle owner updated");
        setChangeOwnerTarget(null);
        setNewOwnerContact(undefined);
        await loadData();
      } else {
        message.error(finalErrMsg || "Failed to change vehicle owner");
      }
    } finally {
      setChangingOwner(false);
    }
  };

  const renderOwnerName = (r: NormalizedVehicle) => {
    if (r.vehicleOwnerEntries && r.vehicleOwnerEntries.length > 0) {
      return r.vehicleOwnerEntries.map((o) => o.ownerName || "—").join(", ");
    }
    return r.vehicleOwnerName || "—";
  };

  const renderOwnerContact = (r: NormalizedVehicle) => {
    if (r.vehicleOwnerEntries && r.vehicleOwnerEntries.length > 0) {
      return r.vehicleOwnerEntries.map((o) => o.contactNumber || "—").join(", ");
    }
    return "—";
  };

  const renderSthaniya = (r: NormalizedVehicle) => {
    if (r.sthaniyaList && r.sthaniyaList.length > 0) {
      return r.sthaniyaList.join(", ");
    }
    return r.sthaniyaName || "—";
  };

  const columns: ColumnsType<NormalizedVehicle> = useMemo(() => {
    if (mode === "awaiting-approval" || mode === "lodbod-pending" || mode === "awaiting-admin-approval") {
      return [
        {
          title: "Vehicle Owner",
          key: "vehicleOwner",
          render: (_, r) => renderOwnerName(r),
        },
        {
          title: "Contact Number",
          key: "contactNumber",
          render: (_, r) => renderOwnerContact(r),
        },
        {
          title: "Sthaniya",
          key: "sthaniya",
          render: (_, r) => renderSthaniya(r),
        },
        {
          title: "Vehicle Number",
          dataIndex: "vehicleNumber",
          key: "vehicleNumber",
          render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
        },
        {
          title: "Vehicle Type",
          dataIndex: "vehicleTypeName",
          key: "vehicleTypeName",
          render: (val?: string) => val || "—",
        },
        {
          title: "Created At",
          dataIndex: "createdAt",
          key: "createdAt",
          render: (val: string) => formatDualDate(val),
        },
        {
          title: "Action",
          key: "action",
          fixed: "right",
          width: 220,
          render: (_, record) => (
            <Space size={4}>
              <Button
                type="link"
                size="small"
                icon={<EyeOutlined />}
                style={{ color: color.PRIMARY, fontWeight: 600 }}
                onClick={() => router.push(`${meta.detailBasePath}/${record.vehicleId}?review=1`)}
              >
                View
              </Button>
              {canReview && mode === "lodbod-pending" && (
                <Button
                  type="link"
                  size="small"
                  icon={<CheckOutlined />}
                  style={{ color: color.SUCCESS, fontWeight: 600 }}
                  onClick={() =>
                    setQuickConfirm({
                      vehicle: record,
                      action: "approved",
                      title: "Accept Vehicle",
                      description: `Are you sure you want to accept vehicle ${record.vehicleNumber}?`,
                    })
                  }
                >
                  Accept
                </Button>
              )}
            </Space>
          ),
        },
      ];
    }

    if (mode === "edit-requested") {
      return [
        {
          title: "Vehicle Owner",
          key: "vehicleOwner",
          render: (_, r) => renderOwnerName(r),
        },
        {
          title: "Contact Number",
          key: "contactNumber",
          render: (_, r) => renderOwnerContact(r),
        },
        {
          title: "Previous Vehicle Number",
          dataIndex: "vehicleNumber",
          key: "previousVehicleNumber",
          render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
        },
        {
          title: "Requested Vehicle Number",
          key: "requestedVehicleNumber",
          render: (_, r) =>
            r.vehicleOwnerEntries?.find((o) => o.editRequestedNumber)?.editRequestedNumber || "—",
        },
        {
          title: "Vehicle Type",
          dataIndex: "vehicleTypeName",
          key: "vehicleTypeName",
          render: (val?: string) => val || "—",
        },
        {
          title: "Plate Type",
          dataIndex: "plateType",
          key: "plateType",
        },
        {
          title: "Plate Color",
          dataIndex: "plateColor",
          key: "plateColor",
          render: (val?: string) => val || "—",
        },
        {
          title: "Sthaniya",
          key: "sthaniya",
          render: (_, r) => renderSthaniya(r),
        },
        {
          title: "Requested Date",
          key: "requestDate",
          render: (_, r) =>
            formatDualDate(
              r.vehicleOwnerEntries?.find((o) => o.requestDate)?.requestDate || r.createdAt
            ),
        },
        {
          title: "Action",
          key: "action",
          fixed: "right",
          width: 240,
          render: (_, record) => (
            <Space size={4}>
              {canReview && (
                <Button
                  type="link"
                  size="small"
                  icon={<CheckOutlined />}
                  style={{ color: color.PRIMARY, fontWeight: 600 }}
                  onClick={() =>
                    setQuickConfirm({
                      vehicle: record,
                      action: "accepted",
                      title: "Accept Edit Request",
                      description: "Are you sure you want to accept this request?",
                    })
                  }
                >
                  Accept
                </Button>
              )}
              <Button
                type="link"
                size="small"
                icon={<EyeOutlined />}
                style={{ color: color.PRIMARY, fontWeight: 600 }}
                onClick={() => router.push(`${meta.detailBasePath}/${record.vehicleId}?review=1`)}
              >
                View
              </Button>
              {canReview && (
                <Button
                  type="link"
                  size="small"
                  danger
                  icon={<CloseOutlined />}
                  onClick={() =>
                    setQuickConfirm({
                      vehicle: record,
                      action: "declined",
                      title: "Decline Edit Request",
                      description: "Are you sure you want to decline this request?",
                    })
                  }
                >
                  Decline
                </Button>
              )}
            </Space>
          ),
        },
      ];
    }

    if (mode === "rejected") {
      return [
        {
          title: "Vehicle Owner",
          key: "vehicleOwner",
          render: (_, r) => renderOwnerName(r),
        },
        {
          title: "Contact Number",
          key: "contactNumber",
          render: (_, r) => renderOwnerContact(r),
        },
        {
          title: "Reject Reason",
          key: "rejectReason",
          render: (_, r) =>
            r.vehicleOwnerEntries?.find((o) => o.rejectionReason)?.rejectionReason || "—",
        },
        {
          title: "Vehicle Number",
          dataIndex: "vehicleNumber",
          key: "vehicleNumber",
          render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
        },
        {
          title: "Vehicle Type",
          dataIndex: "vehicleTypeName",
          key: "vehicleTypeName",
          render: (val?: string) => val || "—",
        },
        {
          title: "Plate Type",
          dataIndex: "plateType",
          key: "plateType",
        },
        {
          title: "Plate Color",
          dataIndex: "plateColor",
          key: "plateColor",
          render: (val?: string) => val || "—",
        },
        {
          title: "Sthaniya",
          key: "sthaniya",
          render: (_, r) => renderSthaniya(r),
        },
        {
          title: "Action",
          key: "action",
          fixed: "right",
          width: 220,
          render: (_, record) => (
            <Space size={4}>
              <Button
                type="link"
                size="small"
                icon={<EyeOutlined />}
                style={{ color: color.PRIMARY, fontWeight: 600 }}
                onClick={() => router.push(`${meta.detailBasePath}/${record.vehicleId}?review=1`)}
              >
                View
              </Button>
              {canReview && (
                <Button
                  type="link"
                  size="small"
                  icon={<SwapOutlined />}
                  onClick={() => setChangeOwnerTarget(record)}
                >
                  Change Owner
                </Button>
              )}
            </Space>
          ),
        },
      ];
    }

    if (mode === "tqms-pending") {
      return [
        {
          title: "TQMS Vehicle ID",
          dataIndex: "tqmsId",
          key: "tqmsId",
          render: (val?: string | number | null, r?: NormalizedVehicle) =>
            val ?? r?.vehicleId ?? "—",
        },
        {
          title: "Vehicle Number",
          dataIndex: "vehicleNumber",
          key: "vehicleNumber",
          render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
        },
        {
          title: "Vehicle Type",
          dataIndex: "vehicleTypeName",
          key: "vehicleTypeName",
          render: (val?: string) => val || "—",
        },
        {
          title: "Vehicle Owner",
          key: "vehicleOwner",
          render: (_, r) => renderOwnerName(r),
        },
        {
          title: "Contact Number",
          key: "contactNumber",
          render: (_, r) => renderOwnerContact(r),
        },
        {
          title: "Sthaniya",
          key: "sthaniya",
          render: (_, r) => renderSthaniya(r),
        },
        {
          title: "Action",
          key: "action",
          fixed: "right",
          width: 140,
          render: (_, record) => (
            <Button
              type="link"
              size="small"
              icon={<EyeOutlined />}
              style={{ color: color.PRIMARY, fontWeight: 600 }}
              onClick={() => router.push(`${meta.detailBasePath}/${record.vehicleId}?review=1`)}
            >
              View
            </Button>
          ),
        },
      ];
    }

    return [
      {
        title: "Vehicle Number",
        dataIndex: "vehicleNumber",
        key: "vehicleNumber",
        render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
      },
      {
        title: "Vehicle Type",
        dataIndex: "vehicleTypeName",
        key: "vehicleTypeName",
        render: (val?: string) => val || "—",
      },
      {
        title: "Plate Type",
        dataIndex: "plateType",
        key: "plateType",
      },
      {
        title: "Vehicle Owner",
        key: "vehicleOwnerName",
        render: (_, r) => renderOwnerName(r),
      },
      {
        title: "Approval Status",
        dataIndex: "approvalStatus",
        key: "approvalStatus",
        render: (val: string) => <StatusTag status={val} />,
      },
      {
        title: "Created At",
        dataIndex: "createdAt",
        key: "createdAt",
        render: (val: string) => formatDualDate(val),
      },
      {
        title: "Action",
        key: "actions",
        fixed: "right",
        width: 280,
        render: (_, record) => (
          <Space size={4} wrap>
            <Button
              type="link"
              size="small"
              icon={<EyeOutlined />}
              style={{ color: color.PRIMARY, fontWeight: 600 }}
              onClick={() => router.push(`${meta.detailBasePath}/${record.vehicleId}?review=1`)}
            >
              View
            </Button>
            {canReview && record.approvalStatus !== "APPROVED" && (
              <Button
                type="link"
                size="small"
                icon={<CheckOutlined />}
                style={{ color: color.SUCCESS, fontWeight: 600 }}
                onClick={() =>
                  setReviewState({ open: true, action: "APPROVE", vehicle: record })
                }
              >
                Approve
              </Button>
            )}
            {canReview && (
              <Button
                type="link"
                size="small"
                icon={<EditOutlined />}
                onClick={() =>
                  setReviewState({ open: true, action: "EDIT_REQUEST", vehicle: record })
                }
              >
                Edit Req
              </Button>
            )}
            {canReview && record.approvalStatus !== "REJECTED" && (
              <Button
                type="link"
                size="small"
                danger
                icon={<CloseOutlined />}
                onClick={() =>
                  setReviewState({ open: true, action: "REJECT", vehicle: record })
                }
              >
                Reject
              </Button>
            )}
          </Space>
        ),
      },
    ];
  }, [mode, meta.detailBasePath, router, canReview]);

  if (!canAccess) {
    return (
      <AccessRestrictedCard
        subtitle={`You do not have permission to access ${meta.title}.`}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={meta.title}
        subtitle={meta.subtitle}
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: meta.title }]}
      />

      <DataTable<NormalizedVehicle>
        rowKey="vehicleId"
        columns={columns}
        dataSource={filteredData}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search vehicle number, owner, type..."
        onSearchChange={setSearch}
        onOpenFilter={() => setFilterOpen(true)}
        activeFilterCount={appliedPlate ? 1 : 0}
        onRefresh={() => void loadData()}
        scrollX={1100}
      />

      <FilterDrawer
        open={filterOpen}
        title={`Filter ${meta.title}`}
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setAppliedPlate(plateFilter);
          setFilterOpen(false);
        }}
        onReset={() => {
          setPlateFilter(undefined);
          setAppliedPlate(undefined);
          setFilterOpen(false);
        }}
      >
        <div>
          <Typography.Text strong>Plate Type</Typography.Text>
          <Select
            allowClear
            style={{ width: "100%", marginTop: 8 }}
            placeholder="Select plate type"
            value={plateFilter}
            onChange={setPlateFilter}
            options={[
              { label: "Provincial", value: "PROVINCIAL" },
              { label: "Zonal", value: "ZONAL" },
              { label: "Embossed", value: "EMBOSSED" },
            ]}
          />
        </div>
      </FilterDrawer>

      <ReviewActionModal
        open={reviewState.open}
        action={reviewState.action}
        vehicleNumber={reviewState.vehicle?.vehicleNumber}
        plateType={reviewState.vehicle?.plateType}
        loading={submitting}
        onCancel={() => setReviewState({ open: false, action: "APPROVE", vehicle: null })}
        onSubmit={handleReviewSubmit}
      />

      <ConfirmModal
        open={Boolean(quickConfirm)}
        title={quickConfirm?.title || "Confirm"}
        description={quickConfirm?.description}
        danger={quickConfirm?.action === "declined"}
        confirmText="Confirm"
        loading={submitting}
        onConfirm={handleQuickAction}
        onCancel={() => setQuickConfirm(null)}
      />

      <Modal
        open={Boolean(changeOwnerTarget)}
        title="Change Vehicle Owner"
        onCancel={() => {
          setChangeOwnerTarget(null);
          setNewOwnerContact(undefined);
        }}
        onOk={() => void handleConfirmChangeOwner()}
        confirmLoading={changingOwner}
        okText="Save"
        cancelText="Cancel"
        centered
      >
        <div style={{ marginTop: 12 }}>
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="Select a new owner"
            style={{ width: "100%" }}
            value={newOwnerContact}
            onChange={setNewOwnerContact}
            options={owners
              .filter((o) => Boolean(o.contactNumber))
              .map((o) => ({
                label: `${o.companyName || o.fullName} (${o.contactNumber})`,
                value: o.contactNumber,
              }))}
          />
        </div>
      </Modal>
    </div>
  );
}

export default VehicleApprovalListView;
