"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckOutlined,
  CloseOutlined } from "@ant-design/icons";
import { Button,
  Card,
  Descriptions,
  Empty,
  Space,
  Typography,
} from "antd";
import Link from "next/link";
import type { VehicleShiftRequestDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/users-roles/utils";
import { fleetApi } from "../../api/fleetApi";
import { normalizeShiftRequest } from "../../api/fleetNormalizers";
import { formatDualDate } from "../../utils/plateNumber";
import { appMessage as message } from "@/core/theme/feedback";

export function VehicleShiftRequestDetailsView({ requestId }: { requestId: string }) {
  const [requestItem, setRequestItem] = useState<VehicleShiftRequestDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmAction, setConfirmAction] = useState<"APPROVED" | "REJECTED" | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fleetApi.listShiftRequests({ page: 1, limit: 100 });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, ["items", "shiftRequests", "data"]).map(
          normalizeShiftRequest
        );
        const found = list.find(
          (r) => String(r.shiftRequestId) === String(requestId)
        );
        setRequestItem(found ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fleetApi.listShiftRequests({ page: 1, limit: 100 });
        if (active && res.success && res.data) {
          const list = unwrapList<unknown>(res.data, ["items", "shiftRequests", "data"]).map(
            normalizeShiftRequest
          );
          const found = list.find(
            (r) => String(r.shiftRequestId) === String(requestId)
          );
          setRequestItem(found ?? null);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [requestId]);

  const handleConfirm = async () => {
    if (!requestItem || !confirmAction) return;
    setSubmitting(true);
    try {
      const res = await fleetApi.updateShiftRequest(
        requestItem.shiftRequestId,
        confirmAction
      );
      if (res.success) {
        message.success(
          `Shift request ${confirmAction === "APPROVED" ? "approved" : "rejected"}`
        );
        setConfirmAction(null);
        await loadData();
      } else {
        message.error(res.error?.message || "Failed to update request");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={
          requestItem
            ? `Shift Request #${requestItem.shiftRequestId}`
            : "Shift Request Details"
        }
        backHref="/vehicle-shift-requests"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicle Shift Requests", href: "/vehicle-shift-requests" },
          { title: `#${requestId}` },
        ]}
        extra={
          requestItem?.status === "PENDING" && (
            <Space>
              <Button
                type="primary"
                icon={<CheckOutlined />}
                onClick={() => setConfirmAction("APPROVED")}
              >
                Approve Shift
              </Button>
              <Button
                danger
                icon={<CloseOutlined />}
                onClick={() => setConfirmAction("REJECTED")}
              >
                Reject Shift
              </Button>
            </Space>
          )
        }
      />

      <Card
        loading={loading}
        style={{ maxWidth: 820, borderRadius: 10, borderColor: color.BORDER_GREY }}
      >
        {!requestItem ? (
          <Empty description="Shift request not found" />
        ) : (
          <Descriptions bordered column={{ xs: 1, md: 2 }} size="small">
            <Descriptions.Item label="Shift Request ID">
              #{requestItem.shiftRequestId}
            </Descriptions.Item>
            <Descriptions.Item label="Status">
              <StatusTag status={requestItem.status} />
            </Descriptions.Item>
            <Descriptions.Item label="Trip">
              <Link href={`/trip/details/${requestItem.tripId}`}>
                {requestItem.tripCode}
              </Link>
            </Descriptions.Item>
            <Descriptions.Item label="Requested By">
              {requestItem.requestedBy}
            </Descriptions.Item>
            <Descriptions.Item label="Current Vehicle">
              {requestItem.currentVehicleNumber}
            </Descriptions.Item>
            <Descriptions.Item label="Requested Replacement Vehicle">
              <Typography.Text strong>{requestItem.requestedVehicleNumber}</Typography.Text>
            </Descriptions.Item>
            <Descriptions.Item label="Reason" span={{ xs: 1, md: 2 }}>
              {requestItem.reason}
            </Descriptions.Item>
            <Descriptions.Item label="Requested At" span={{ xs: 1, md: 2 }}>
              {formatDualDate(requestItem.createdAt)}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Card>

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={
          confirmAction === "APPROVED"
            ? "Approve Shift Request"
            : "Reject Shift Request"
        }
        description={
          requestItem
            ? `Confirm ${
                confirmAction === "APPROVED" ? "approving" : "rejecting"
              } vehicle shift for trip ${requestItem.tripCode}?`
            : undefined
        }
        danger={confirmAction === "REJECTED"}
        confirmText={confirmAction === "APPROVED" ? "Approve" : "Reject"}
        loading={submitting}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}

export default VehicleShiftRequestDetailsView;
