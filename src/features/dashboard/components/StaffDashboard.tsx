"use client";

import React, { useState } from "react";
import { Button, Col, Modal, Row, Space, Tag, Typography } from "antd";
import { ExclamationCircleOutlined, PlusOutlined } from "@ant-design/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { BootstrapPayload } from "@/core/contracts/auth";
import type { DashboardSummaryDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import ChartCard from "@/features/shared/components/ChartCard";
import MapCanvas from "@/features/shared/components/MapCanvas";
import WidgetErrorBoundary from "@/features/shared/components/WidgetErrorBoundary";
import AnnouncementsPanel from "./AnnouncementsPanel";
import { PlatformSummaryCard } from "./DashboardAnalyticsCharts";
import KpiCardGrid from "./KpiCardGrid";
import OngoingTripsTable from "./OngoingTripsTable";
import RecentOrdersTable from "./RecentOrdersTable";

export function StaffDashboard({
  bootstrap,
  summary,
}: {
  bootstrap: BootstrapPayload;
  summary: DashboardSummaryDto;
}) {
  const router = useRouter();
  const [additionalModal, setAdditionalModal] = useState(false);

  const user = bootstrap.userProfile.user;
  const displayName = user.company?.companyName || user.firstName;
  const roleLabel = user.roles?.[0]?.roleName || "Dispatch Staff";
  const canCreateTrip = hasPermission(bootstrap.userProfile, "trip:create");
  const canCreateRequest = hasPermission(bootstrap.userProfile, "bid_request:create");
  const canViewOrders = hasPermission(bootstrap.userProfile, [
    "order:list_all",
    "order:list",
  ]);
  const hasTrackingAccess =
    Boolean(bootstrap.userProfile.tripAccess) ||
    hasPermission(bootstrap.userProfile, "shipment_tracking:list_all");

  const handleCreateTrip = () => {
    if (user.isAdditionalInfoSkipped && user.address === null) {
      setAdditionalModal(true);
      return;
    }
    router.push("/trip/create");
  };

  return (
    <div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div>
          <Space align="center" size={8} wrap>
            <Typography.Title
              level={2}
              style={{ margin: 0, color: color.TEXT_COLOR, fontWeight: 700 }}
            >
              Welcome Back, {displayName}
            </Typography.Title>
            <Tag color="orange">{roleLabel}</Tag>
          </Space>
          <div>
            <Typography.Text style={{ color: color.TEXT }}>
              Track, manage and view your shipments.
            </Typography.Text>
          </div>
        </div>

        <Space wrap>
          {canCreateRequest && (
            <Link href="/orders/create">
              <Button size="large" icon={<PlusOutlined />} style={{ fontWeight: 600 }}>
                Create New Request
              </Button>
            </Link>
          )}
          {canCreateTrip && (
            <Button
              type="primary"
              size="large"
              icon={<PlusOutlined />}
              onClick={handleCreateTrip}
              style={{ fontWeight: 600 }}
            >
              Create New Trip
            </Button>
          )}
        </Space>
      </div>

      <KpiCardGrid kpis={summary.kpis} />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <WidgetErrorBoundary title="Platform Summary">
            <PlatformSummaryCard summary={summary} />
          </WidgetErrorBoundary>
        </Col>
        <Col xs={24} lg={12}>
          <WidgetErrorBoundary title="Live Shipment Tracking">
            <ChartCard
              title="Live Shipment Tracking"
              subtitle={`${summary.vehicleLocations.length} active fleet vehicles tracked`}
              extra={
                hasTrackingAccess ? (
                  <Link
                    href="/shipment-tracking"
                    style={{ color: color.PRIMARY, fontWeight: 600, fontSize: 13 }}
                  >
                    Open Shipment Tracking
                  </Link>
                ) : undefined
              }
            >
              <MapCanvas
                vehicles={summary.vehicleLocations}
                tileUrl={bootstrap.runtimeConfig.tileUrl}
                height={300}
                zoom={7}
              />
            </ChartCard>
          </WidgetErrorBoundary>
        </Col>
      </Row>

      <WidgetErrorBoundary title="Ongoing Trips">
        <OngoingTripsTable trips={summary.ongoingTrips} title="Ongoing Trips" />
      </WidgetErrorBoundary>
      {canViewOrders && (
        <WidgetErrorBoundary title="Recent Dispatch Orders">
          <RecentOrdersTable orders={summary.recentOrders} title="Recent Dispatch Orders" />
        </WidgetErrorBoundary>
      )}

      <div style={{ marginTop: 20 }}>
        <WidgetErrorBoundary title="Announcements">
          <AnnouncementsPanel announcements={summary.announcements} />
        </WidgetErrorBoundary>
      </div>

      <Modal
        open={additionalModal}
        onCancel={() => setAdditionalModal(false)}
        width={420}
        centered
        footer={[
          <Button key="cancel" onClick={() => setAdditionalModal(false)}>
            Cancel
          </Button>,
          <Button
            key="proceed"
            type="primary"
            onClick={() => {
              setAdditionalModal(false);
              router.push("/additional-information");
            }}
          >
            Proceed
          </Button>,
        ]}
      >
        <div style={{ textAlign: "center", padding: "12px 0" }}>
          <ExclamationCircleOutlined
            style={{ fontSize: 48, color: color.WARNING, marginBottom: 12 }}
          />
          <Typography.Title level={4} style={{ marginBottom: 8 }}>
            Additional Information Required
          </Typography.Title>
          <Typography.Paragraph style={{ color: color.TEXT, margin: 0 }}>
            Please complete your additional profile information before creating new trips.
          </Typography.Paragraph>
        </div>
      </Modal>
    </div>
  );
}

export default StaffDashboard;
