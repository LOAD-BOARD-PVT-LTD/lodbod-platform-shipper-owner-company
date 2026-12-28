"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckOutlined,
  CloseOutlined,
  EditOutlined,
  EyeOutlined } from "@ant-design/icons";
import { Button,
  Select,
  Space,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import type { VehicleDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/users-roles/utils";
import { fleetApi } from "../../api/fleetApi";
import { normalizeVehicle } from "../../api/fleetNormalizers";
import { formatDualDate } from "../../utils/plateNumber";
import ReviewActionModal, { type ReviewActionKind } from "./ReviewActionModal";
import { appMessage as message } from "@/core/theme/feedback";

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
    source: "tqms" | "rejected" | "vehicles";
    detailBasePath: "/pending/vehicle-details" | "/vehicle-details" | "/vehicle/details";
  }
> = {
  "tqms-pending": {
    title: "TQMS Pending Vehicles",
    subtitle: "Vehicles awaiting TQMS verification before onboarding",
    statusFilter: ["TQMS_PENDING", "PENDING"],
    source: "tqms",
    detailBasePath: "/pending/vehicle-details",
  },
  "tqms-all": {
    title: "TQMS Vehicles",
    subtitle: "All vehicles synced with TQMS verification registry",
    source: "vehicles",
    detailBasePath: "/vehicle-details",
  },
  "lodbod-pending": {
    title: "LODBOD Pending Vehicles",
    subtitle: "Vehicles synced from TQMS awaiting LODBOD administrative approval",
    statusFilter: ["PENDING", "AWAITING_ADMIN", "TQMS_PENDING"],
    source: "tqms",
    detailBasePath: "/pending/vehicle-details",
  },
  pending: {
    title: "Pending Vehicles",
    subtitle: "Vehicles awaiting verification and onboarding approval",
    statusFilter: ["PENDING", "TQMS_PENDING", "AWAITING_ADMIN"],
    source: "tqms",
    detailBasePath: "/pending/vehicle-details",
  },
  rejected: {
    title: "Rejected Vehicles",
    subtitle: "Vehicles rejected during TQMS or platform review",
    statusFilter: ["REJECTED"],
    source: "rejected",
    detailBasePath: "/vehicle-details",
  },
  declined: {
    title: "Declined Vehicles",
    subtitle: "Vehicles declined by co-owners or verification reviewers",
    statusFilter: ["DECLINED", "REJECTED"],
    source: "rejected",
    detailBasePath: "/vehicle-details",
  },
  "edit-requested": {
    title: "Edit Requested Vehicles",
    subtitle: "Vehicles requiring plate number or document corrections",
    statusFilter: ["EDIT_REQUESTED"],
    source: "vehicles",
    detailBasePath: "/vehicle-details",
  },
  approval: {
    title: "Vehicle Approval Queue",
    subtitle: "Review and approve pending fleet vehicles",
    statusFilter: ["PENDING", "AWAITING_ADMIN", "TQMS_PENDING"],
    source: "vehicles",
    detailBasePath: "/vehicle/details",
  },
  "awaiting-approval": {
    title: "Awaiting Approval Vehicles",
    subtitle: "Vehicles pending reviewer approval",
    statusFilter: ["PENDING", "AWAITING_ADMIN", "TQMS_PENDING"],
    source: "vehicles",
    detailBasePath: "/vehicle-details",
  },
  "awaiting-admin-approval": {
    title: "Awaiting Admin Approval Vehicles",
    subtitle: "Vehicles verified by owners and awaiting final admin sign-off",
    statusFilter: ["AWAITING_ADMIN", "PENDING", "TQMS_PENDING"],
    source: "vehicles",
    detailBasePath: "/vehicle-details",
  },
};

export function VehicleApprovalListView({ mode }: { mode: ApprovalQueueMode }) {
  const router = useRouter();
  const meta = QUEUE_META[mode];

  const [vehicles, setVehicles] = useState<VehicleDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [plateFilter, setPlateFilter] = useState<string | undefined>(undefined);
  const [appliedPlate, setAppliedPlate] = useState<string | undefined>(undefined);
  const [filterOpen, setFilterOpen] = useState(false);

  const [reviewState, setReviewState] = useState<{
    open: boolean;
    action: ReviewActionKind;
    vehicle: VehicleDto | null;
  }>({ open: false, action: "APPROVE", vehicle: null });
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res =
        meta.source === "tqms"
          ? await fleetApi.listTqmsVehicles({ page: 1, limit: 100 })
          : meta.source === "rejected"
          ? await fleetApi.listRejectedVehicles({ page: 1, limit: 100 })
          : await fleetApi.listVehicles({ page: 1, limit: 100 });

      if (res.success && res.data) {
        setVehicles(
          unwrapList<unknown>(res.data, ["items", "vehicles", "data"]).map(
            normalizeVehicle
          )
        );
      } else {
        setVehicles([]);
      }
    } finally {
      setLoading(false);
    }
  }, [meta.source]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res =
          meta.source === "tqms"
            ? await fleetApi.listTqmsVehicles({ page: 1, limit: 100 })
            : meta.source === "rejected"
            ? await fleetApi.listRejectedVehicles({ page: 1, limit: 100 })
            : await fleetApi.listVehicles({ page: 1, limit: 100 });

        if (!active) return;
        if (res.success && res.data) {
          setVehicles(
            unwrapList<unknown>(res.data, ["items", "vehicles", "data"]).map(
              normalizeVehicle
            )
          );
        } else {
          setVehicles([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [meta.source]);

  const filteredData = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (meta.statusFilter && meta.statusFilter.length > 0) {
        if (!meta.statusFilter.includes(v.approvalStatus)) {
          // For TQMS/Pending queues in mock data, include non-approved items if exact queue has none
          if (v.approvalStatus === "APPROVED") return false;
        }
      }
      if (appliedPlate && v.plateType !== appliedPlate) return false;
      if (!q) return true;
      return (
        v.vehicleNumber.toLowerCase().includes(q) ||
        (v.vehicleOwnerName ?? "").toLowerCase().includes(q) ||
        (v.vehicleTypeName ?? "").toLowerCase().includes(q)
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

  const columns: ColumnsType<VehicleDto> = [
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
      dataIndex: "vehicleOwnerName",
      key: "vehicleOwnerName",
      render: (val?: string) => val || "—",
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
      title: "Actions",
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
          {record.approvalStatus !== "APPROVED" && (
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
          {record.approvalStatus !== "REJECTED" && (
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

  return (
    <div>
      <PageHeader
        title={meta.title}
        subtitle={meta.subtitle}
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: meta.title }]}
      />

      <DataTable<VehicleDto>
        rowKey="vehicleId"
        columns={columns}
        dataSource={filteredData}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search vehicle number, owner, type..."
        onSearchChange={setSearch}
        onOpenFilter={() => setFilterOpen(true)}
        onRefresh={() => void loadData()}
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
    </div>
  );
}

export default VehicleApprovalListView;
