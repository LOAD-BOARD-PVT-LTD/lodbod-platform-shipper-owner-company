"use client";

import React from "react";
import { Col, Row, Typography } from "antd";
import Link from "next/link";
import type { BootstrapPayload } from "@/core/contracts/auth";
import type { DashboardSummaryDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import ChartCard from "@/features/shared/components/ChartCard";
import MapCanvas from "@/features/shared/components/MapCanvas";
import AdminSummaryTables from "./AdminSummaryTables";
import AnnouncementsPanel from "./AnnouncementsPanel";
import {
  NoOfVehiclesCard,
  OnTimeDeliveryRateCard,
  PlatformSummaryCard,
} from "./DashboardAnalyticsCharts";
import KpiCardGrid from "./KpiCardGrid";
import OngoingTripsTable from "./OngoingTripsTable";
import RecentOrdersTable from "./RecentOrdersTable";

export function PlatformAdminDashboard({
  bootstrap,
  summary,
}: {
  bootstrap: BootstrapPayload;
  summary: DashboardSummaryDto;
}) {
  const firstName = bootstrap.userProfile.user.firstName;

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
        <Col xs={24} lg={10}>
          <PlatformSummaryCard summary={summary} />
        </Col>
        <Col xs={24} md={12} lg={7}>
          <NoOfVehiclesCard summary={summary} />
        </Col>
        <Col xs={24} md={12} lg={7}>
          <OnTimeDeliveryRateCard summary={summary} />
        </Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginTop: 20 }}>
        <Col xs={24} lg={16}>
          <ChartCard
            title="Vehicle Location"
            subtitle={`${summary.vehicleLocations.length} vehicles reporting GPS telemetry`}
            extra={
              <Link
                href="/live-tracking"
                style={{ color: color.PRIMARY, fontWeight: 600, fontSize: 13 }}
              >
                Open Live Tracking
              </Link>
            }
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

      <AdminSummaryTables userProfile={bootstrap.userProfile} summary={summary} />

      <OngoingTripsTable trips={summary.ongoingTrips} />
      <RecentOrdersTable orders={summary.recentOrders} />
    </div>
  );
}

export default PlatformAdminDashboard;
