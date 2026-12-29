"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Col, Modal, Row, Space, Typography } from "antd";
import { CarOutlined, TrophyOutlined, UserOutlined } from "@ant-design/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bar } from "react-chartjs-2";
import type { BootstrapPayload } from "@/core/contracts/auth";
import type { DashboardSummaryDto } from "@/core/contracts/domain";
import { color, elevation } from "@/core/theme/tokens";
import ChartCard from "@/features/shared/components/ChartCard";
import MapCanvas from "@/features/shared/components/MapCanvas";
import AnnouncementsPanel from "./AnnouncementsPanel";
import { ensureChartsRegistered } from "./chartSetup";
import {
  NoOfVehiclesCard,
  OnTimeDeliveryRateCard,
} from "./DashboardAnalyticsCharts";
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
  const displayName =
    user.company?.companyName ||
    [user.firstName, user.middleName, user.lastName].filter(Boolean).join(" ");
  const [pendingModalOpen, setPendingModalOpen] = useState(false);

  const pointsBalance = (() => {
    const kpiPoints = summary.kpis.find((k) => k.key === "points_balance")?.value;
    if (typeof kpiPoints === "number" && Number.isFinite(kpiPoints)) return kpiPoints;
    return user.points ?? 0;
  })();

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

  const hasChartSeries = summary.chartSeries.labels.length > 0;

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
      <Card
        styles={{ body: { padding: "18px 20px" } }}
        style={{
          marginBottom: 20,
          borderRadius: 12,
          borderColor: color.BORDER_GREY,
          boxShadow: elevation.CARD_SHADOW,
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div
              style={{
                width: 46,
                height: 46,
                borderRadius: 12,
                backgroundColor: "#FFF5F1",
                color: color.PRIMARY,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 22,
                flexShrink: 0,
              }}
            >
              <UserOutlined />
            </div>
            <div>
              <Typography.Title
                level={3}
                style={{ margin: 0, color: color.TEXT_COLOR, fontWeight: 700 }}
              >
                Welcome Back, {displayName}
              </Typography.Title>
              <Typography.Text style={{ color: color.TEXT }}>
                Monitor fleet utilization, active trips, points balance, and load opportunities.
              </Typography.Text>
            </div>
          </div>

          <Space wrap size={12}>
            <Link href="/point-report" style={{ textDecoration: "none" }}>
              <div
                style={{
                  padding: "8px 16px",
                  borderRadius: 10,
                  backgroundColor: "#FFF5F1",
                  border: `1px solid ${color.PRIMARY}`,
                  display: "flex",
                  flexDirection: "column",
                  minWidth: 120,
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: color.PRIMARY,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <TrophyOutlined /> Points
                </span>
                <span
                  style={{
                    fontSize: 20,
                    fontWeight: 700,
                    color: color.TEXT_COLOR,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {pointsBalance.toLocaleString()}
                </span>
              </div>
            </Link>

            <Link href="/orders">
              <Button
                type="primary"
                size="large"
                icon={<CarOutlined />}
                style={{ fontWeight: 600 }}
              >
                Browse Load Requests
              </Button>
            </Link>
          </Space>
        </div>
      </Card>

      <KpiCardGrid kpis={summary.kpis} />

      <Row gutter={[16, 16]}>
        {hasChartSeries ? (
          <>
            <Col xs={24} lg={14}>
              <ChartCard title="Fleet Earnings" subtitle="Monthly freight revenue (NPR)">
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
              <ChartCard title="Fleet Utilization" subtitle="Trips fulfilled per month">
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
          </>
        ) : (
          <>
            <Col xs={24} lg={12}>
              <NoOfVehiclesCard summary={summary} />
            </Col>
            <Col xs={24} lg={12}>
              <OnTimeDeliveryRateCard summary={summary} />
            </Col>
          </>
        )}
      </Row>

      <Row gutter={[16, 16]} style={{ marginTop: 20 }}>
        <Col xs={24} lg={16}>
          <ChartCard
            title="Vehicle Locations"
            subtitle={`${summary.vehicleLocations.length} fleet units tracked`}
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
        style={{ marginTop: 20, borderRadius: 12, borderColor: color.BORDER_GREY }}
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
