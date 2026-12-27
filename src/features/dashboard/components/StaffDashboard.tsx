"use client";

import React from "react";
import { Button, Col, Row, Space, Tag, Typography } from "antd";
import { PlusOutlined } from "@ant-design/icons";
import Link from "next/link";
import { hasPermission } from "@/core/auth/rbac";
import type { BootstrapPayload } from "@/core/contracts/auth";
import type { DashboardSummaryDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import ChartCard from "@/features/shared/components/ChartCard";
import MapCanvas from "@/features/shared/components/MapCanvas";
import { Line } from "react-chartjs-2";
import AnnouncementsPanel from "./AnnouncementsPanel";
import { ensureChartsRegistered } from "./chartSetup";
import KpiCardGrid from "./KpiCardGrid";
import OngoingTripsTable from "./OngoingTripsTable";
import RecentOrdersTable from "./RecentOrdersTable";

ensureChartsRegistered();

export function StaffDashboard({
  bootstrap,
  summary,
}: {
  bootstrap: BootstrapPayload;
  summary: DashboardSummaryDto;
}) {
  const user = bootstrap.userProfile.user;
  const displayName = user.company?.companyName || user.firstName;
  const roleLabel = user.roles?.[0]?.roleName || "Dispatch Staff";
  const canCreateTrip = hasPermission(bootstrap.userProfile, "trip:create");
  const canCreateRequest = hasPermission(bootstrap.userProfile, "bid_request:create");

  const dispatchTrendData = {
    labels: summary.chartSeries.labels,
    datasets: [
      {
        label: "Dispatched Orders",
        data: summary.chartSeries.orders,
        borderColor: color.PRIMARY,
        backgroundColor: "rgba(234, 90, 41, 0.14)",
        fill: true,
        tension: 0.35,
      },
      {
        label: "Active Trips",
        data: summary.chartSeries.trips,
        borderColor: color.INFO,
        backgroundColor: "rgba(0, 154, 174, 0.1)",
        fill: true,
        tension: 0.35,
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
          <Space align="center" size={8}>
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
              Coordinate dispatch schedules, shipment tracking, and ongoing trips.
            </Typography.Text>
          </div>
        </div>

        <Space wrap>
          {canCreateRequest && (
            <Link href="/orders/create">
              <Button type="primary" size="large" icon={<PlusOutlined />} style={{ fontWeight: 600 }}>
                Create Request
              </Button>
            </Link>
          )}
          {canCreateTrip && (
            <Link href="/trip/create">
              <Button size="large" icon={<PlusOutlined />} style={{ fontWeight: 600 }}>
                Create New Trip
              </Button>
            </Link>
          )}
        </Space>
      </div>

      <KpiCardGrid kpis={summary.kpis} />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <ChartCard
            title="Dispatch & Trip Activity"
            subtitle="Monthly shipment dispatch performance"
          >
            <div style={{ height: 300 }}>
              <Line
                data={dispatchTrendData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { position: "bottom" } },
                }}
              />
            </div>
          </ChartCard>
        </Col>
        <Col xs={24} lg={12}>
          <ChartCard
            title="Live Shipment Tracking"
            subtitle="Active fleet vehicles assigned to your dispatches"
          >
            <MapCanvas
              vehicles={summary.vehicleLocations}
              tileUrl={bootstrap.runtimeConfig.tileUrl}
              height={300}
              zoom={7}
            />
          </ChartCard>
        </Col>
      </Row>

      <OngoingTripsTable trips={summary.ongoingTrips} title="Ongoing Trips" />
      <RecentOrdersTable orders={summary.recentOrders} title="Recent Dispatch Orders" />

      <div style={{ marginTop: 20 }}>
        <AnnouncementsPanel announcements={summary.announcements} />
      </div>
    </div>
  );
}

export default StaffDashboard;
