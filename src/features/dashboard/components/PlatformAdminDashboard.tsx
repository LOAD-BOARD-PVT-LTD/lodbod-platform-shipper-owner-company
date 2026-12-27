"use client";

import React from "react";
import { Col, Row, Typography } from "antd";
import { Doughnut, Line } from "react-chartjs-2";
import type { BootstrapPayload } from "@/core/contracts/auth";
import type { DashboardSummaryDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import ChartCard from "@/features/shared/components/ChartCard";
import MapCanvas from "@/features/shared/components/MapCanvas";
import AnnouncementsPanel from "./AnnouncementsPanel";
import { ensureChartsRegistered } from "./chartSetup";
import KpiCardGrid from "./KpiCardGrid";
import OngoingTripsTable from "./OngoingTripsTable";
import RecentOrdersTable from "./RecentOrdersTable";

ensureChartsRegistered();

export function PlatformAdminDashboard({
  bootstrap,
  summary,
}: {
  bootstrap: BootstrapPayload;
  summary: DashboardSummaryDto;
}) {
  const firstName = bootstrap.userProfile.user.firstName;

  const trendData = {
    labels: summary.chartSeries.labels,
    datasets: [
      {
        label: "Orders",
        data: summary.chartSeries.orders,
        borderColor: color.PRIMARY,
        backgroundColor: "rgba(234, 90, 41, 0.14)",
        fill: true,
        tension: 0.35,
      },
      {
        label: "Trips",
        data: summary.chartSeries.trips,
        borderColor: color.SUCCESS,
        backgroundColor: "rgba(26, 156, 70, 0.1)",
        fill: true,
        tension: 0.35,
      },
    ],
  };

  const doughnutData = {
    labels: summary.vehicleStatusBreakdown.map((v) => v.label),
    datasets: [
      {
        data: summary.vehicleStatusBreakdown.map((v) => v.count),
        backgroundColor: [
          color.SUCCESS,
          color.INFO,
          color.PRIMARY,
          color.LIGHT_GRAY,
        ],
        borderWidth: 2,
        borderColor: color.WHITE,
      },
    ],
  };

  return (
    <div>
      <div style={{ marginBottom: 20 }}>
        <Typography.Title
          level={2}
          style={{ margin: 0, color: color.TEXT_COLOR, fontWeight: 700 }}
        >
          Welcome Back, {firstName}
        </Typography.Title>
        <Typography.Text style={{ color: color.TEXT }}>
          Track, manage and view Shippers, Drivers, Vehicles &amp; live platform operations.
        </Typography.Text>
      </div>

      <KpiCardGrid kpis={summary.kpis} />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={15}>
          <ChartCard
            title="Orders & Trips Trend"
            subtitle="6-month platform dispatch volume"
          >
            <div style={{ height: 270 }}>
              <Line
                data={trendData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { position: "bottom" } },
                }}
              />
            </div>
          </ChartCard>
        </Col>
        <Col xs={24} lg={9}>
          <ChartCard
            title="Vehicle Status"
            subtitle="Current active fleet distribution"
          >
            <div style={{ height: 270, display: "flex", justifyContent: "center" }}>
              <Doughnut
                data={doughnutData}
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

      <Row gutter={[16, 16]} style={{ marginTop: 20 }}>
        <Col xs={24} lg={16}>
          <ChartCard
            title="Live Fleet Locations"
            subtitle={`${summary.vehicleLocations.length} vehicles reporting GPS telemetry`}
          >
            <MapCanvas
              vehicles={summary.vehicleLocations}
              tileUrl={bootstrap.runtimeConfig.tileUrl}
              height={340}
              zoom={7}
            />
          </ChartCard>
        </Col>
        <Col xs={24} lg={8}>
          <AnnouncementsPanel announcements={summary.announcements} />
        </Col>
      </Row>

      <OngoingTripsTable trips={summary.ongoingTrips} />
      <RecentOrdersTable orders={summary.recentOrders} />
    </div>
  );
}

export default PlatformAdminDashboard;
