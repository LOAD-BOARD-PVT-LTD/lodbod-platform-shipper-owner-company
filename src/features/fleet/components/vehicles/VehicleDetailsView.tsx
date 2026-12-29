"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckOutlined,
  CloseOutlined,
  CreditCardOutlined,
  EditOutlined,
  EyeOutlined,
} from "@ant-design/icons";
import {
  Button,
  Card,
  Descriptions,
  Empty,
  List,
  Modal,
  Space,
  Tabs,
  Tag,
  Typography,
} from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { fleetApi } from "../../api/fleetApi";
import { normalizeVehicle, type NormalizedVehicle } from "../../api/fleetNormalizers";
import { formatDualDate, getExpiryHealth } from "../../utils/plateNumber";
import ReviewActionModal, { type ReviewActionKind } from "../tqms/ReviewActionModal";

export function VehicleDetailsView({
  vehicleId,
  reviewMode = false,
  tqmsEndpoint = false,
}: {
  vehicleId: string;
  reviewMode?: boolean;
  tqmsEndpoint?: boolean;
}) {
  const router = useRouter();
  const [vehicle, setVehicle] = useState<NormalizedVehicle | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string } | null>(null);

  const [reviewState, setReviewState] = useState<{
    open: boolean;
    action: ReviewActionKind;
  }>({ open: false, action: "APPROVE" });
  const [submitting, setSubmitting] = useState(false);

  const fetchVehicle = useCallback(async (): Promise<NormalizedVehicle | null> => {
    const res = tqmsEndpoint
      ? await fleetApi.getPendingVehicleDetail(vehicleId)
      : await fleetApi.getVehicle(vehicleId);
    if (res.success && res.data) {
      return normalizeVehicle(res.data);
    }
    if (tqmsEndpoint) {
      const fallback = await fleetApi.getTqmsVehicleDetail(vehicleId);
      return fallback.success && fallback.data ? normalizeVehicle(fallback.data) : null;
    }
    return null;
  }, [vehicleId, tqmsEndpoint]);

  const loadVehicle = useCallback(async () => {
    setLoading(true);
    try {
      const v = await fetchVehicle();
      setVehicle(v);
    } finally {
      setLoading(false);
    }
  }, [fetchVehicle]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const v = await fetchVehicle();
        if (active) setVehicle(v);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchVehicle]);

  const handleReviewSubmit = async (values: {
    action: ReviewActionKind;
    reason?: string;
    requestedVehicleNumber?: string;
  }) => {
    if (!vehicle) return;
    setSubmitting(true);
    try {
      const res = await fleetApi.submitVehicleApproval({
        vehicleId: vehicle.vehicleId,
        action: values.action,
        reason: values.reason,
        requestedVehicleNumber: values.requestedVehicleNumber,
      });
      if (res.success) {
        message.success("Vehicle review status updated");
        setReviewState({ open: false, action: "APPROVE" });
        await loadVehicle();
      } else {
        message.error(res.error?.message || "Failed to update vehicle review status");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const showApprovalFooter =
    reviewMode || (vehicle && vehicle.approvalStatus !== "APPROVED");

  const renderExpiryTag = (isoDate?: string | null) => {
    const health = getExpiryHealth(isoDate);
    const tagColor =
      health.status === "EXPIRED"
        ? "error"
        : health.status === "EXPIRING_SOON"
        ? "warning"
        : health.status === "VALID"
        ? "success"
        : "default";
    return (
      <Space>
        <span>{formatDualDate(isoDate)}</span>
        <Tag color={tagColor}>{health.label}</Tag>
      </Space>
    );
  };

  return (
    <div>
      <PageHeader
        title={vehicle ? `Vehicle: ${vehicle.vehicleNumber}` : "Vehicle Details"}
        subtitle={vehicle?.vehicleTypeName || "Fleet vehicle profile and compliance status"}
        showBack
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicles", href: "/vehicle" },
          { title: vehicle?.vehicleNumber || vehicleId },
        ]}
        extra={
          vehicle && (
            <Space wrap>
              <Link href={`/vehicle/subscription-plan/${vehicle.vehicleId}`}>
                <Button icon={<CreditCardOutlined />}>Subscription Plan</Button>
              </Link>
              <Button
                type="primary"
                icon={<EditOutlined />}
                onClick={() => router.push(`/vehicle/edit/${vehicle.vehicleId}`)}
              >
                Edit Vehicle
              </Button>
            </Space>
          )
        }
      />

      <Card loading={loading} style={{ borderRadius: 12, borderColor: color.BORDER_GREY }}>
        {!vehicle ? (
          <Empty description="Vehicle not found" />
        ) : (
          <Tabs
            items={[
              {
                key: "details",
                label: "Vehicle Details",
                children: (
                  <Space direction="vertical" style={{ width: "100%" }} size={20}>
                    <Descriptions bordered column={{ xs: 1, md: 2 }} size="small">
                      <Descriptions.Item label="Vehicle Number">
                        <Typography.Text strong>{vehicle.vehicleNumber}</Typography.Text>
                      </Descriptions.Item>
                      <Descriptions.Item label="Plate Type">
                        {vehicle.plateType} {vehicle.plateColor ? `(${vehicle.plateColor})` : ""}
                      </Descriptions.Item>
                      <Descriptions.Item label="Vehicle Category">
                        {vehicle.vehicleCategoryName || "—"}
                      </Descriptions.Item>
                      <Descriptions.Item label="Vehicle Type">
                        {vehicle.vehicleTypeName || "—"}
                      </Descriptions.Item>
                      <Descriptions.Item label="Capacity">
                        {vehicle.capacity} {vehicle.unitName || "Ton"}
                      </Descriptions.Item>
                      <Descriptions.Item label="No. of Tires">
                        {vehicle.tireCount ?? "—"}
                      </Descriptions.Item>
                      <Descriptions.Item label="Engine Number">
                        {vehicle.engineNumber || "—"}
                      </Descriptions.Item>
                      <Descriptions.Item label="Chassis Number">
                        {vehicle.chassisNumber || "—"}
                      </Descriptions.Item>
                      <Descriptions.Item label="Company Name">
                        {vehicle.companyName || "—"}
                      </Descriptions.Item>
                      <Descriptions.Item label="Model Number">
                        {vehicle.modelNo || "—"}
                      </Descriptions.Item>
                      <Descriptions.Item label="Tare Weight (kg)">
                        {vehicle.tareWeight ?? "—"}
                      </Descriptions.Item>
                      <Descriptions.Item label="GPS ID">
                        {vehicle.gpsId || "—"}
                      </Descriptions.Item>
                      <Descriptions.Item label="Contract Vehicle">
                        <Tag color={vehicle.isContractVehicle ? "blue" : "default"}>
                          {vehicle.isContractVehicle ? "Contract Vehicle" : "Regular Vehicle"}
                        </Tag>
                      </Descriptions.Item>
                      <Descriptions.Item label="Operational Status">
                        <StatusTag status={vehicle.status} />
                      </Descriptions.Item>
                      <Descriptions.Item label="Approval Status">
                        <StatusTag status={vehicle.approvalStatus} />
                      </Descriptions.Item>
                      <Descriptions.Item label="Assigned Driver">
                        {vehicle.driverName || "Unassigned"}
                      </Descriptions.Item>
                      <Descriptions.Item label="Registration Date">
                        {formatDualDate(vehicle.registrationDate || vehicle.createdAt)}
                      </Descriptions.Item>
                      <Descriptions.Item label="Registered At">
                        {formatDualDate(vehicle.createdAt)}
                      </Descriptions.Item>
                    </Descriptions>

                    <div>
                      <Typography.Title level={5} style={{ marginBottom: 8 }}>
                        Sthaniya
                      </Typography.Title>
                      {vehicle.sthaniyaList && vehicle.sthaniyaList.length > 0 ? (
                        <Space wrap>
                          {vehicle.sthaniyaList.map((s) => (
                            <Tag key={s} color="geekblue">
                              {s}
                            </Tag>
                          ))}
                        </Space>
                      ) : vehicle.sthaniyaName ? (
                        <Tag color="geekblue">{vehicle.sthaniyaName}</Tag>
                      ) : (
                        <Typography.Text type="secondary">No any Sthaniya</Typography.Text>
                      )}
                    </div>
                  </Space>
                ),
              },
              {
                key: "documents",
                label: "Documents",
                children: (
                  <Space direction="vertical" style={{ width: "100%" }} size={16}>
                    <Descriptions bordered column={1} size="small">
                      <Descriptions.Item label="BlueBook Expiry">
                        {renderExpiryTag(vehicle.blueBookExpiry)}
                      </Descriptions.Item>
                      <Descriptions.Item label="Insurance Expiry">
                        {renderExpiryTag(vehicle.insuranceExpiry)}
                      </Descriptions.Item>
                      <Descriptions.Item label="Route Permit Expiry">
                        {renderExpiryTag(vehicle.routePermitExpiry)}
                      </Descriptions.Item>
                      <Descriptions.Item label="CheckPass / Fitness Expiry">
                        {renderExpiryTag(vehicle.fitnessExpiry)}
                      </Descriptions.Item>
                    </Descriptions>

                    {vehicle.documents && vehicle.documents.length > 0 ? (
                      <List
                        bordered
                        dataSource={vehicle.documents}
                        renderItem={(doc) => (
                          <List.Item
                            actions={[
                              <Button
                                key="view"
                                type="link"
                                icon={<EyeOutlined />}
                                onClick={() =>
                                  setPreviewDoc({ title: doc.type, url: doc.fileUrl })
                                }
                              >
                                View
                              </Button>,
                            ]}
                          >
                            <List.Item.Meta
                              title={doc.type}
                              description={
                                doc.expiryDate
                                  ? `Expiry: ${formatDualDate(doc.expiryDate)}`
                                  : "Uploaded document"
                              }
                            />
                          </List.Item>
                        )}
                      />
                    ) : (
                      <Typography.Text type="secondary">
                        No uploaded document attachments recorded on this profile.
                      </Typography.Text>
                    )}
                  </Space>
                ),
              },
              {
                key: "owner",
                label: "Owner Details",
                children:
                  vehicle.vehicleOwnerEntries && vehicle.vehicleOwnerEntries.length > 0 ? (
                    <List
                      bordered
                      dataSource={vehicle.vehicleOwnerEntries}
                      renderItem={(entry) => (
                        <List.Item>
                          <Descriptions column={{ xs: 1, md: 2 }} size="small" style={{ width: "100%" }}>
                            <Descriptions.Item label="Owner Name">
                              <Space>
                                <Typography.Text strong>{entry.ownerName || "—"}</Typography.Text>
                                {entry.isMainPaperOwner && <Tag color="orange">Main Owner</Tag>}
                              </Space>
                            </Descriptions.Item>
                            <Descriptions.Item label="Owner Type">
                              {entry.ownerType || "BENEFICIARY"}{" "}
                              {entry.subType ? `(${entry.subType})` : ""}
                            </Descriptions.Item>
                            <Descriptions.Item label="Contact Number">
                              {entry.contactNumber || "—"}
                            </Descriptions.Item>
                            <Descriptions.Item label="Address">
                              {entry.address || "—"}
                            </Descriptions.Item>
                          </Descriptions>
                        </List.Item>
                      )}
                    />
                  ) : (
                    <Descriptions bordered column={1} size="small">
                      <Descriptions.Item label="Owner Name / Company">
                        {vehicle.vehicleOwnerName || "—"}
                      </Descriptions.Item>
                      <Descriptions.Item label="Owner ID">
                        #{vehicle.vehicleOwnerId}
                      </Descriptions.Item>
                    </Descriptions>
                  ),
              },
              {
                key: "subscription",
                label: "Subscription Plan",
                children: (
                  <Space direction="vertical" size={16} style={{ width: "100%" }}>
                    <Descriptions bordered column={{ xs: 1, md: 2 }} size="small">
                      <Descriptions.Item label="Current Plan">
                        <Tag color="orange">{vehicle.subscriptionPlanName || "Basic"}</Tag>
                      </Descriptions.Item>
                      <Descriptions.Item label="Subscription Expiry">
                        {renderExpiryTag(vehicle.subscriptionExpiryDate)}
                      </Descriptions.Item>
                    </Descriptions>
                    <div>
                      <Link href={`/vehicle/subscription-plan/${vehicle.vehicleId}`}>
                        <Button type="primary" icon={<CreditCardOutlined />}>
                          Manage / Upgrade Subscription Plan
                        </Button>
                      </Link>
                    </div>
                  </Space>
                ),
              },
            ]}
          />
        )}

        {showApprovalFooter && vehicle && (
          <div
            style={{
              marginTop: 24,
              paddingTop: 16,
              borderTop: `1px solid ${color.BORDER_GREY}`,
              display: "flex",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 12,
            }}
          >
            <Space>
              <Button
                type="primary"
                icon={<CheckOutlined />}
                onClick={() => setReviewState({ open: true, action: "APPROVE" })}
              >
                Approve Vehicle
              </Button>
              <Button
                icon={<EditOutlined />}
                onClick={() => setReviewState({ open: true, action: "EDIT_REQUEST" })}
              >
                Request Edit
              </Button>
            </Space>
            <Button
              danger
              icon={<CloseOutlined />}
              onClick={() => setReviewState({ open: true, action: "REJECT" })}
            >
              Reject Vehicle
            </Button>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(previewDoc)}
        title={previewDoc?.title || "Document Preview"}
        footer={null}
        onCancel={() => setPreviewDoc(null)}
        centered
      >
        {previewDoc && (
          <img
            src={previewDoc.url}
            alt={previewDoc.title}
            style={{ width: "100%", borderRadius: 8 }}
          />
        )}
      </Modal>

      {vehicle && (
        <ReviewActionModal
          open={reviewState.open}
          action={reviewState.action}
          vehicleNumber={vehicle.vehicleNumber}
          plateType={vehicle.plateType}
          loading={submitting}
          onCancel={() => setReviewState({ open: false, action: "APPROVE" })}
          onSubmit={handleReviewSubmit}
        />
      )}
    </div>
  );
}

export default VehicleDetailsView;
