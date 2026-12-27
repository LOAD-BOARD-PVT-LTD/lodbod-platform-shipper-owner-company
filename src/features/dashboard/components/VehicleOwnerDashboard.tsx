"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Col, Modal, Row, Space, Tag, Typography } from "antd";
import { CarOutlined, TrophyOutlined } from "@ant-design/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bar } from "react-chartjs-2";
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

export function VehicleOwnerDashboard({
  bootstrap,
  summary,
}: {
  bootstrap: BootstrapPayload;
  summary: DashboardSummaryDto;
}) {
  const router = useRouter();
  const user = bootstrap.userProfile.user;
  const displayName = user.company?.companyName || user.firstName;
  const [pendingModalOpen, setPendingModalOpen] = useState(false);

  useEffect(() => {
    if (bootstrap.pendingVehicleCount <= 0 || typeof window === "undefined") {
      return;
    }
    const key = `${user.userId}_vehicleOnboardingModalShown`;
    if (window.sessionStorage.getItem(key)) {
      return;
    }
    const timer = window.setTimeout(() => {
      setPendingModalOpen(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [bootstrap.pendingVehicleCount, user.userId]);

  const dismissPendingModal = (goToPending: boolean) => {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(`${user.userId}_vehicleOnboardingModalShown`, "1");
    }
    setPendingModalOpen(false);
    if (goToPending) {
      router.push("/pending-vehicle");
    }
  };

  const earningsChartData = {
    labels: summary.chartSeries.labels,
    datasets: [
      {
        label: "Monthly Earnings (NPR)",
        data: summary.chartSeries.revenue,
        backgroundColor: color.PRIMARY,
        borderRadius: 6,
      },
    ],
  };

  const utilizationChartData = {
    labels: summary.chartSeries.labels,
    datasets: [
      {
        label: "Completed Trips",
        data: summary.chartSeries.trips,
        backgroundColor: color.SUCCESS,
        borderRadius: 6,
      },
    ],
  };

  const pendingLoads = summary.recentOrders.filter(
    (o) => o.status === "BIDDING" || o.status === "NEW"
  );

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
            Monitor fleet utilization, active trips, earnings, and load opportunities.
          </Typography.Text>
        </div>

        <Space wrap>
          <Tag
            icon={<TrophyOutlined />}
            color="orange"
            style={{ padding: "6px 12px", fontSize: 13, fontWeight: 600 }}
          >
            LODBOD Points: {(user.points ?? 1250).toLocaleString()}
          </Tag>
          <Link href="/orders">
            <Button type="primary" size="large" icon={<CarOutlined />} style={{ fontWeight: 600 }}>
              Browse Load Requests
            </Button>
          </Link>
        </Space>
      </div>

      <KpiCardGrid kpis={summary.kpis} />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <ChartCard
            title="Fleet Earnings"
            subtitle="Monthly freight revenue (NPR)"
          >
            <div style={{ height: 260 }}>
              <Bar
                data={earningsChartData}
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
            title="Fleet Utilization"
            subtitle="Trips fulfilled per month"
          >
            <div style={{ height: 260 }}>
              <Bar
                data={utilizationChartData}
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
            title="Vehicle Locations"
            subtitle={`${summary.vehicleLocations.length} fleet units tracked`}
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

      <Card
        title="Pending Load Bids & Open Requests"
        extra={
          <Link href="/orders">
            <Button type="link" style={{ paddingInline: 0, fontWeight: 600 }}>
              Go to Bids
            </Button>
          </Link>
        }
        style={{ marginTop: 20, borderRadius: 10, borderColor: color.BORDER_GREY }}
      >
        <RecentOrdersTable
          orders={pendingLoads.length > 0 ? pendingLoads : summary.recentOrders}
          title="Available & Active Load Orders"
        />
      </Card>

      <Modal
        title="Vehicle Onboarding Pending"
        open={pendingModalOpen}
        onOk={() => dismissPendingModal(true)}
        onCancel={() => dismissPendingModal(false)}
        okText="Review Pending Vehicles"
        cancelText="Later"
        centered
      >
        <Typography.Paragraph style={{ margin: 0 }}>
          You have <strong>{bootstrap.pendingVehicleCount}</strong> pending vehicle
          onboarding request(s). Please review and complete verification.
        </Typography.Paragraph>
      </Modal>
    </div>
  );
}

export default VehicleOwnerDashboard;
