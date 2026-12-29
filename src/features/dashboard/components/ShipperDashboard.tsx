"use client";

import React, { useState } from "react";
import { Button, Col, Modal, Row, Typography } from "antd";
import { ExclamationCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { BootstrapPayload } from "@/core/contracts/auth";
import type { DashboardSummaryDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import WidgetErrorBoundary from "@/features/shared/components/WidgetErrorBoundary";
import AnnouncementsPanel from "./AnnouncementsPanel";
import {
  OnTimeDeliveryRateCard,
  TotalOrdersChartCard,
} from "./DashboardAnalyticsCharts";
import KpiCardGrid from "./KpiCardGrid";
import OngoingTripsTable from "./OngoingTripsTable";
import RecentOrdersTable from "./RecentOrdersTable";

export function ShipperDashboard({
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
  const canCreateRequest = hasPermission(bootstrap.userProfile, "bid_request:create");
  const canViewOrders = hasPermission(bootstrap.userProfile, [
    "order:list_all",
    "order:list",
  ]);

  const handleCreateOrder = () => {
    if (user.isAdditionalInfoSkipped && user.address === null) {
      setAdditionalModal(true);
      return;
    }
    router.push("/orders/create");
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
          <Typography.Title
            level={2}
            style={{ margin: 0, color: color.TEXT_COLOR, fontWeight: 700 }}
          >
            Welcome Back, {displayName}
          </Typography.Title>
          <Typography.Text style={{ color: color.TEXT }}>
            Track, manage and view your shipments.
          </Typography.Text>
        </div>

        {canCreateRequest && (
          <Button
            type="primary"
            size="large"
            icon={<PlusOutlined />}
            onClick={handleCreateOrder}
            style={{ fontWeight: 600 }}
          >
            Create New Request
          </Button>
        )}
      </div>

      <KpiCardGrid kpis={summary.kpis} />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10}>
          <WidgetErrorBoundary title="On-Time Delivery Rate">
            <OnTimeDeliveryRateCard summary={summary} />
          </WidgetErrorBoundary>
        </Col>
        <Col xs={24} lg={14}>
          <WidgetErrorBoundary title="Total Orders Chart">
            <TotalOrdersChartCard summary={summary} />
          </WidgetErrorBoundary>
        </Col>
      </Row>

      <WidgetErrorBoundary title="Ongoing Shipments">
        <OngoingTripsTable trips={summary.ongoingTrips} title="Ongoing Shipments" />
      </WidgetErrorBoundary>
      {canViewOrders && (
        <WidgetErrorBoundary title="Recent Orders">
          <RecentOrdersTable orders={summary.recentOrders} />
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
            Please complete the additional information to access and bid on an order.
          </Typography.Paragraph>
        </div>
      </Modal>
    </div>
  );
}

export default ShipperDashboard;
