"use client";

import React, { useState } from "react";
import { Button, Col, Modal, Row, Typography } from "antd";
import { ExclamationCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import { Bar, Line } from "react-chartjs-2";
import { hasPermission } from "@/core/auth/rbac";
import type { BootstrapPayload } from "@/core/contracts/auth";
import type { DashboardSummaryDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import ChartCard from "@/features/shared/components/ChartCard";
import AnnouncementsPanel from "./AnnouncementsPanel";
import { ensureChartsRegistered } from "./chartSetup";
import KpiCardGrid from "./KpiCardGrid";
import OngoingTripsTable from "./OngoingTripsTable";
import RecentOrdersTable from "./RecentOrdersTable";

ensureChartsRegistered();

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

  const shipmentTrendData = {
    labels: summary.chartSeries.labels,
    datasets: [
      {
        label: "Orders Created",
        data: summary.chartSeries.orders,
        borderColor: color.PRIMARY,
        backgroundColor: "rgba(234, 90, 41, 0.16)",
        fill: true,
        tension: 0.35,
      },
      {
        label: "Shipments Completed",
        data: summary.chartSeries.trips,
        borderColor: color.SUCCESS,
        backgroundColor: "rgba(26, 156, 70, 0.1)",
        fill: true,
        tension: 0.35,
      },
    ],
  };

  const logisticsSpendData = {
    labels: summary.chartSeries.labels,
    datasets: [
      {
        label: "Freight Spend (NPR)",
        data: summary.chartSeries.revenue,
        backgroundColor: color.PRIMARY,
        borderRadius: 6,
      },
    ],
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
            Track, manage and view your shipments and bid requests.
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
        <Col xs={24} lg={14}>
          <ChartCard
            title="Shipment & Order Trend"
            subtitle="Monthly orders vs. fulfilled trips"
          >
            <div style={{ height: 260 }}>
              <Line
                data={shipmentTrendData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { position: "bottom" } },
                }}
              />
            </div>
          </ChartCard>
        </Col>
        <Col xs={24} lg={10}>
          <ChartCard
            title="Monthly Freight Spend"
            subtitle="Estimated freight outlay (NPR)"
          >
            <div style={{ height: 260 }}>
              <Bar
                data={logisticsSpendData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { position: "bottom" } },
                }}
              />
            </div>
          </ChartCard>
        </Col>
      </Row>

      <OngoingTripsTable trips={summary.ongoingTrips} title="Ongoing Shipments" />
      {canViewOrders && <RecentOrdersTable orders={summary.recentOrders} />}

      <div style={{ marginTop: 20 }}>
        <AnnouncementsPanel announcements={summary.announcements} />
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
            Please complete your additional profile information to create and manage
            shipment requests.
          </Typography.Paragraph>
        </div>
      </Modal>
    </div>
  );
}

export default ShipperDashboard;
