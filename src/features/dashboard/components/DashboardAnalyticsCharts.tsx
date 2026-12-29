"use client";

import dynamic from "next/dynamic";
import React from "react";
import { Card, Skeleton } from "antd";
import type { DashboardSummaryDto } from "@/core/contracts/domain";

function ChartSkeleton() {
  return (
    <Card style={{ borderRadius: 12, height: "100%" }}>
      <Skeleton active paragraph={{ rows: 5 }} />
    </Card>
  );
}

const DynamicNoOfVehicles = dynamic(
  () =>
    import("./DashboardAnalyticsChartsInner").then((m) => m.NoOfVehiclesCard),
  { ssr: false, loading: () => <ChartSkeleton /> }
);
const DynamicOnTimeDeliveryRate = dynamic(
  () =>
    import("./DashboardAnalyticsChartsInner").then(
      (m) => m.OnTimeDeliveryRateCard
    ),
  { ssr: false, loading: () => <ChartSkeleton /> }
);
const DynamicPlatformSummary = dynamic(
  () =>
    import("./DashboardAnalyticsChartsInner").then(
      (m) => m.PlatformSummaryCard
    ),
  { ssr: false, loading: () => <ChartSkeleton /> }
);
const DynamicTotalOrders = dynamic(
  () =>
    import("./DashboardAnalyticsChartsInner").then(
      (m) => m.TotalOrdersChartCard
    ),
  { ssr: false, loading: () => <ChartSkeleton /> }
);

export function NoOfVehiclesCard({ summary }: { summary: DashboardSummaryDto }) {
  return <DynamicNoOfVehicles summary={summary} />;
}

export function OnTimeDeliveryRateCard({ summary }: { summary: DashboardSummaryDto }) {
  return <DynamicOnTimeDeliveryRate summary={summary} />;
}

export function PlatformSummaryCard({ summary }: { summary: DashboardSummaryDto }) {
  return <DynamicPlatformSummary summary={summary} />;
}

export function TotalOrdersChartCard({ summary }: { summary: DashboardSummaryDto }) {
  return <DynamicTotalOrders summary={summary} />;
}
