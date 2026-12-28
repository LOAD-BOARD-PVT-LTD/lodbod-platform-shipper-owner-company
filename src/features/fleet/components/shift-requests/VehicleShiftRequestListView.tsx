"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckOutlined,
  CloseOutlined,
  EyeOutlined } from "@ant-design/icons";
import { Button,
  Space,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/users-roles/utils";
import { fleetApi } from "../../api/fleetApi";
import {
  normalizeShiftRequest,
  type NormalizedShiftRequest,
} from "../../api/fleetNormalizers";
import { appMessage as message } from "@/core/theme/feedback";

export function VehicleShiftRequestListView() {
  const router = useRouter();
  const [requests, setRequests] = useState<NormalizedShiftRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [actionTarget, setActionTarget] = useState<{
    req: NormalizedShiftRequest;
    status: "APPROVED" | "REJECTED";
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fleetApi.listShiftRequests({ page: 1, limit: 100 });
      if (res.success && res.data) {
        setRequests(
          unwrapList<unknown>(res.data, ["items", "shiftRequests", "data"]).map(
            normalizeShiftRequest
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
        const res = await fleetApi.listShiftRequests({ page: 1, limit: 100 });
        if (active && res.success && res.data) {
          setRequests(
            unwrapList<unknown>(res.data, ["items", "shiftRequests", "data"]).map(
              normalizeShiftRequest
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return requests;
    return requests.filter(
      (r) =>
        r.tripCode.toLowerCase().includes(q) ||
        r.currentVehicleNumber.toLowerCase().includes(q) ||
        r.requestedVehicleNumber.toLowerCase().includes(q) ||
        r.requestedBy.toLowerCase().includes(q)
    );
  }, [requests, search]);

  const handleConfirmAction = async () => {
    if (!actionTarget) return;
    setSubmitting(true);
    try {
      const res = await fleetApi.updateShiftRequest(
        actionTarget.req.shiftRequestId,
        actionTarget.status
      );
      if (res.success) {
        message.success(
          `Shift request ${
            actionTarget.status === "APPROVED" ? "approved" : "rejected"
          }`
        );
        setActionTarget(null);
        await loadData();
      } else {
        message.error(res.error?.message || "Failed to update shift request");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const columns: ColumnsType<NormalizedShiftRequest> = [
    {
      title: "Vehicle Owner",
      key: "vehicleOwnerName",
      render: (_, r) => (
        <Link href={`/trip/details/${r.tripId}`} style={{ fontWeight: 700 }}>
          {r.vehicleOwnerName || r.requestedBy || r.tripCode}
        </Link>
      ),
    },
    {
      title: "Current Vehicle No.",
      dataIndex: "currentVehicleNumber",
      key: "currentVehicleNumber",
    },
    {
      title: "Requested Vehicle No.",
      dataIndex: "requestedVehicleNumber",
      key: "requestedVehicleNumber",
      render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
    },
    {
      title: "Reason",
      dataIndex: "reason",
      key: "reason",
      ellipsis: true,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (val: string) => <StatusTag status={val} />,
    },
    {
      title: "Action",
      key: "actions",
      width: 220,
      render: (_, r) => (
        <Space size={4}>
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            style={{ color: color.PRIMARY, fontWeight: 600 }}
            onClick={() =>
              router.push(`/vehicle-shift-requests/details/${r.shiftRequestId}`)
            }
          >
            View
          </Button>
          {r.status === "PENDING" && (
            <>
              <Button
                type="link"
                size="small"
                icon={<CheckOutlined />}
                style={{ color: color.SUCCESS, fontWeight: 600 }}
                onClick={() => setActionTarget({ req: r, status: "APPROVED" })}
              >
                Approve
              </Button>
              <Button
                type="link"
                size="small"
                danger
                icon={<CloseOutlined />}
                onClick={() => setActionTarget({ req: r, status: "REJECTED" })}
              >
                Reject
              </Button>
            </>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Vehicle Shift Requests"
        subtitle="Review and approve vehicle substitution requests for active trips"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Vehicle Shift Requests" }]}
      />

      <DataTable<NormalizedShiftRequest>
        rowKey="shiftRequestId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search trip code, vehicle number, requester..."
        onSearchChange={setSearch}
        onRefresh={() => void loadData()}
      />

      <ConfirmModal
        open={Boolean(actionTarget)}
        title={
          actionTarget?.status === "APPROVED"
            ? "Approve Vehicle Shift"
            : "Reject Vehicle Shift"
        }
        description={
          actionTarget
            ? `${
                actionTarget.status === "APPROVED" ? "Approve" : "Reject"
              } shifting trip ${actionTarget.req.tripCode} from ${
                actionTarget.req.currentVehicleNumber
              } to ${actionTarget.req.requestedVehicleNumber}?`
            : undefined
        }
        danger={actionTarget?.status === "REJECTED"}
        confirmText={actionTarget?.status === "APPROVED" ? "Approve" : "Reject"}
        loading={submitting}
        onConfirm={handleConfirmAction}
        onCancel={() => setActionTarget(null)}
      />
    </div>
  );
}

export default VehicleShiftRequestListView;
