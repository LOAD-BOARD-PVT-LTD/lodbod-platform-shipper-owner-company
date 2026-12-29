"use client";

import React from "react";
import { Bar } from "react-chartjs-2";
import type { DashboardSummaryDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import ChartCard from "@/features/shared/components/ChartCard";
import { ensureChartsRegistered } from "./chartSetup";

ensureChartsRegistered();

export function VehicleOwnerEarningsCard({
  summary,
}: {
  summary: DashboardSummaryDto;
}) {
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

  return (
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
  );
}

export function VehicleOwnerUtilizationCard({
  summary,
}: {
  summary: DashboardSummaryDto;
}) {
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

  return (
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
  );
}
