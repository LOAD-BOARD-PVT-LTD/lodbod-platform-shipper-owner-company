"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckOutlined, CloseOutlined, SwapOutlined } from "@ant-design/icons";
import {
  Button,
  Card,
  Col,
  Descriptions,
  Empty,
  Modal,
  Row,
  Select,
  Space,
  Typography,
} from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { VehicleDto } from "@/core/contracts/domain";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { fleetApi } from "../../api/fleetApi";
import {
  normalizeShiftRequest,
  normalizeVehicle,
  type NormalizedShiftRequest,
} from "../../api/fleetNormalizers";
import { formatDualDate } from "../../utils/plateNumber";

export function VehicleShiftRequestDetailsView({ requestId }: { requestId: string }) {
  const router = useRouter();
  const [requestItem, setRequestItem] = useState<NormalizedShiftRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmAction, setConfirmAction] = useState<"APPROVED" | "REJECTED" | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [reassignOpen, setReassignOpen] = useState(false);
  const [availableVehicles, setAvailableVehicles] = useState<VehicleDto[]>([]);
  const [loadingVehicles, setLoadingVehicles] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | undefined>();

  const fetchRequestItem = useCallback(async (): Promise<NormalizedShiftRequest | null> => {
    const directRes = await fleetApi.getShiftRequest(requestId);
    if (directRes.success && directRes.data && !Array.isArray(directRes.data)) {
      return normalizeShiftRequest(directRes.data);
    }
    const listRes = await fleetApi.listShiftRequests({ page: 1, limit: 100 });
    if (listRes.success && listRes.data) {
      const list = unwrapList<unknown>(listRes.data, [
        "items",
        "allVehicleRequest",
        "shiftRequests",
        "data",
      ]).map(normalizeShiftRequest);
      return list.find((r) => String(r.shiftRequestId) === String(requestId)) ?? null;
    }
    return null;
  }, [requestId]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const found = await fetchRequestItem();
        if (active) setRequestItem(found);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchRequestItem]);

  const handleConfirm = async () => {
    if (!requestItem || !confirmAction) return;
    setSubmitting(true);
    try {
      const shiftStatus = confirmAction === "APPROVED" ? "accepted" : "rejected";
      let res = await fleetApi.updateShiftRequest(
        requestItem.shiftRequestId,
        confirmAction
      );
      if (!res.success && requestItem.tripId) {
        res = await fleetApi.shiftTripVehicle(requestItem.tripId, {
          status: shiftStatus,
          shiftRequestId: requestItem.shiftRequestId,
        });
      }
      if (res.success) {
        message.success(
          `Request ${confirmAction === "APPROVED" ? "approved" : "rejected"} successfully`
        );
        setConfirmAction(null);
        router.push("/vehicle-shift-requests");
      } else {
        message.error(res.error?.message || "Failed to update request status");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenReassign = async () => {
    setReassignOpen(true);
    setLoadingVehicles(true);
    try {
      const res = await fleetApi.listVehicles({ page: 1, limit: 100, vehicleFor: "trip" });
      if (res.success && res.data) {
        setAvailableVehicles(
          unwrapList<unknown>(res.data, ["items", "vehicles", "data"]).map(
            normalizeVehicle
          )
        );
      }
    } finally {
      setLoadingVehicles(false);
    }
  };

  const handleConfirmReassign = async () => {
    if (!requestItem || !selectedVehicleId) {
      message.error("Please select a vehicle to assign.");
      return;
    }
    setSubmitting(true);
    try {
      const chosen = availableVehicles.find((v) => v.vehicleId === selectedVehicleId);
      const res = await fleetApi.shiftTripVehicle(requestItem.tripId || requestItem.shiftRequestId, {
        vehicleId: selectedVehicleId,
        requestedVehicleNumber: chosen?.vehicleNumber,
        status: "accepted",
      });
      if (res.success) {
        message.success("Vehicle reassignment request submitted successfully.");
        setReassignOpen(false);
        router.push("/vehicle-shift-requests");
      } else {
        message.error(res.error?.message || "Failed to assign vehicle");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const prevVeh = requestItem?.previousVehicle;
  const reqVeh = requestItem?.requestedVehicleDetail;

  return (
    <div>
      <PageHeader
        title="Vehicle Shift Requests"
        subtitle="Track and manage vehicle shift requests"
        backHref="/vehicle-shift-requests"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicle Shift Requests", href: "/vehicle-shift-requests" },
          { title: `#${requestId}` },
        ]}
        extra={
          requestItem?.status === "PENDING" && (
            <Space>
              <Button icon={<SwapOutlined />} onClick={() => void handleOpenReassign()}>
                Reassign Vehicle
              </Button>
              <Button
                type="primary"
                icon={<CheckOutlined />}
                onClick={() => setConfirmAction("APPROVED")}
              >
                Approve
              </Button>
              <Button
                danger
                icon={<CloseOutlined />}
                onClick={() => setConfirmAction("REJECTED")}
              >
                Reject
              </Button>
            </Space>
          )
        }
      />

      <Card
        loading={loading}
        style={{ borderRadius: 12, borderColor: color.BORDER_GREY }}
      >
        {!requestItem ? (
          <Empty description="Shift request not found" />
        ) : (
          <Space direction="vertical" size={20} style={{ width: "100%" }}>
            <Descriptions bordered column={{ xs: 1, md: 2 }} size="small">
              <Descriptions.Item label="Shift Request ID">
                #{requestItem.shiftRequestId}
              </Descriptions.Item>
              <Descriptions.Item label="Status">
                <StatusTag status={requestItem.status} />
              </Descriptions.Item>
              <Descriptions.Item label="Vehicle Owner">
                {requestItem.vehicleOwnerName || requestItem.requestedBy}
              </Descriptions.Item>
              <Descriptions.Item label="Trip">
                <Link href={`/trip/details/${requestItem.tripId}`}>
                  {requestItem.tripCode}
                </Link>
              </Descriptions.Item>
              <Descriptions.Item label="Current Vehicle No.">
                {requestItem.currentVehicleNumber}
              </Descriptions.Item>
              <Descriptions.Item label="Requested Vehicle No.">
                <Typography.Text strong>{requestItem.requestedVehicleNumber}</Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label="Reason" span={{ xs: 1, md: 2 }}>
                {requestItem.reason || "—"}
              </Descriptions.Item>
              <Descriptions.Item label="Requested At" span={{ xs: 1, md: 2 }}>
                {formatDualDate(requestItem.createdAt)}
              </Descriptions.Item>
            </Descriptions>

            {(prevVeh || reqVeh) && (
              <Row gutter={[16, 16]}>
                <Col xs={24} md={12}>
                  <Card size="small" title="Current Vehicle">
                    <Descriptions column={1} size="small">
                      <Descriptions.Item label="Vehicle No.">
                        {String(prevVeh?.vehicleNumber ?? requestItem.currentVehicleNumber)}
                      </Descriptions.Item>
                      <Descriptions.Item label="Plate Type">
                        {String(prevVeh?.plateType ?? "—")}
                      </Descriptions.Item>
                      <Descriptions.Item label="Model Number">
                        {String(prevVeh?.modelNo ?? "—")}
                      </Descriptions.Item>
                      <Descriptions.Item label="Engine No.">
                        {String(prevVeh?.engineNumber ?? "—")}
                      </Descriptions.Item>
                      <Descriptions.Item label="Chassis No.">
                        {String(prevVeh?.chassisNumber ?? "—")}
                      </Descriptions.Item>
                    </Descriptions>
                  </Card>
                </Col>
                <Col xs={24} md={12}>
                  <Card size="small" title="Requested Vehicle">
                    <Descriptions column={1} size="small">
                      <Descriptions.Item label="Vehicle No.">
                        {String(reqVeh?.vehicleNumber ?? requestItem.requestedVehicleNumber)}
                      </Descriptions.Item>
                      <Descriptions.Item label="Availability">
                        {reqVeh ? (
                          <StatusTag status={String(reqVeh.vehicleStatus ?? "PARK")} />
                        ) : (
                          "Not Found in Fleet"
                        )}
                      </Descriptions.Item>
                      <Descriptions.Item label="Plate Type">
                        {String(reqVeh?.plateType ?? "—")}
                      </Descriptions.Item>
                      <Descriptions.Item label="Model Number">
                        {String(reqVeh?.modelNo ?? "—")}
                      </Descriptions.Item>
                    </Descriptions>
                  </Card>
                </Col>
              </Row>
            )}
          </Space>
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

      <Modal
        open={reassignOpen}
        title="Assign a Different Vehicle"
        onCancel={() => {
          setReassignOpen(false);
          setSelectedVehicleId(undefined);
        }}
        onOk={() => void handleConfirmReassign()}
        confirmLoading={submitting}
        okText="Assign"
        centered
      >
        <Typography.Paragraph type="secondary">
          Select another available vehicle to shift this request to.
        </Typography.Paragraph>
        <Select
          showSearch
          loading={loadingVehicles}
          optionFilterProp="label"
          placeholder="Search and select a vehicle"
          style={{ width: "100%" }}
          value={selectedVehicleId}
          onChange={setSelectedVehicleId}
          options={availableVehicles
            .filter((v) => v.vehicleNumber !== requestItem?.currentVehicleNumber)
            .map((v) => ({
              label: `${v.vehicleNumber} (${v.status})`,
              value: v.vehicleId,
            }))}
        />
      </Modal>
    </div>
  );
}

export default VehicleShiftRequestDetailsView;
