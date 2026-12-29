"use client";

import React, { useMemo, useState } from "react";
import { Empty, Progress, Select, Space, Tag, Typography } from "antd";
import { Doughnut, Line } from "react-chartjs-2";
import type { DashboardSummaryDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import ChartCard from "@/features/shared/components/ChartCard";
import { ensureChartsRegistered } from "./chartSetup";

ensureChartsRegistered();

const PALETTE = [
  color.SUCCESS,
  color.INFO,
  color.PRIMARY,
  "#8F2CF3",
  color.WARNING,
  color.LIGHT_GRAY,
];

function parseDeliveryMetrics(summary: DashboardSummaryDto): {
  onTimePct: number;
  delayedPct: number;
  hasData: boolean;
  caption: string;
} {
  const rateKpi = summary.kpis.find(
    (k) =>
      k.key.includes("delivery_rate") ||
      k.key.includes("on_time") ||
      k.label.toLowerCase().includes("on-time")
  );
  if (rateKpi) {
    const rawNum = parseFloat(String(rateKpi.value).replace("%", ""));
    const match = rateKpi.delta?.match(/(\d+)\s*\/\s*(\d+).*?(\d+)\s*delayed/i);
    if (match) {
      const onTime = Number(match[1]);
      const total = Number(match[2]);
      const delayed = Number(match[3]);
      if (total > 0) {
        const pct = Math.round((onTime / total) * 100);
        return {
          onTimePct: pct,
          delayedPct: Math.max(0, 100 - pct),
          hasData: true,
          caption: `${onTime} on time • ${delayed} delayed (${total} total)`,
        };
      }
      return {
        onTimePct: 0,
        delayedPct: 0,
        hasData: false,
        caption: "No completed deliveries yet",
      };
    }

    const slashMatch = rateKpi.delta?.match(/(\d+)\s+on time\s*\/\s*(\d+)\s+delayed/i);
    if (slashMatch) {
      const onTime = Number(slashMatch[1]);
      const delayed = Number(slashMatch[2]);
      const total = onTime + delayed;
      if (total > 0) {
        const pct = Math.round((onTime / total) * 100);
        return {
          onTimePct: pct,
          delayedPct: Math.max(0, 100 - pct),
          hasData: true,
          caption: `${onTime} on time • ${delayed} delayed`,
        };
      }
    }

    if (Number.isFinite(rawNum) && rawNum > 0) {
      const pct = Math.min(100, Math.max(0, Math.round(rawNum)));
      return {
        onTimePct: pct,
        delayedPct: Math.max(0, 100 - pct),
        hasData: true,
        caption: rateKpi.delta || `${pct}% on-time delivery`,
      };
    }
  }

  const totalTrips = summary.chartSeries.trips.reduce((s, n) => s + n, 0);
  const totalOrders = summary.chartSeries.orders.reduce((s, n) => s + n, 0);
  if (totalOrders > 0 && totalTrips > 0) {
    const pct = Math.min(100, Math.round((totalTrips / totalOrders) * 100));
    return {
      onTimePct: pct,
      delayedPct: Math.max(0, 100 - pct),
      hasData: true,
      caption: `${totalTrips} fulfilled of ${totalOrders} orders`,
    };
  }

  return {
    onTimePct: 0,
    delayedPct: 0,
    hasData: false,
    caption: "No Data Yet",
  };
}

export function NoOfVehiclesCard({ summary }: { summary: DashboardSummaryDto }) {
  const breakdown = summary.vehicleStatusBreakdown;
  const totalCount = useMemo(() => {
    const fromBreakdown = breakdown.reduce((sum, item) => sum + item.count, 0);
    if (fromBreakdown > 0) return fromBreakdown;
    const vehKpi = summary.kpis.find((k) => k.key === "total_vehicles");
    return vehKpi ? Number(vehKpi.value) || 0 : summary.vehicleLocations.length;
  }, [breakdown, summary.kpis, summary.vehicleLocations.length]);

  const hasChartData = breakdown.some((b) => b.count > 0);

  const doughnutData = {
    labels: hasChartData ? breakdown.map((v) => v.label) : ["No Vehicles"],
    datasets: [
      {
        data: hasChartData ? breakdown.map((v) => v.count) : [1],
        backgroundColor: hasChartData
          ? breakdown.map((_, idx) => PALETTE[idx % PALETTE.length])
          : ["#E4E7EC"],
        borderWidth: 2,
        borderColor: color.WHITE,
      },
    ],
  };

  return (
    <ChartCard
      title="No of Vehicles"
      subtitle="Current active fleet distribution"
      extra={
        <Typography.Text
          strong
          style={{
            fontSize: 22,
            color: color.TEXT_COLOR,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {totalCount.toLocaleString()}
        </Typography.Text>
      }
    >
      <div style={{ height: 220, display: "flex", justifyContent: "center" }}>
        <Doughnut
          data={doughnutData}
          options={{
            responsive: true,
            maintainAspectRatio: false,
            rotation: -90,
            circumference: 180,
            cutout: "62%",
            plugins: {
              legend: { display: false },
              tooltip: { enabled: hasChartData },
            },
          }}
        />
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          marginTop: 12,
          justifyContent: "center",
        }}
      >
        {hasChartData ? (
          breakdown.map((item, idx) => (
            <Space key={item.label} size={6}>
              <span
                style={{
                  display: "inline-block",
                  width: 10,
                  height: 10,
                  borderRadius: "50%",
                  backgroundColor: PALETTE[idx % PALETTE.length],
                }}
              />
              <Typography.Text style={{ fontSize: 12, color: color.TEXT }}>
                {item.label}:{" "}
                <strong style={{ color: color.TEXT_COLOR, fontVariantNumeric: "tabular-nums" }}>
                  {item.count}
                </strong>
              </Typography.Text>
            </Space>
          ))
        ) : (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            No vehicle telemetry recorded yet
          </Typography.Text>
        )}
      </div>
    </ChartCard>
  );
}

export function OnTimeDeliveryRateCard({ summary }: { summary: DashboardSummaryDto }) {
  const metrics = useMemo(() => parseDeliveryMetrics(summary), [summary]);

  const data = {
    labels: metrics.hasData ? ["On Time", "Delayed"] : ["No Data Yet"],
    datasets: [
      {
        data: metrics.hasData ? [metrics.onTimePct, metrics.delayedPct] : [1],
        backgroundColor: metrics.hasData ? ["#98C971", "#F3722C"] : ["#E4E7EC"],
        borderColor: color.WHITE,
        borderWidth: 2,
      },
    ],
  };

  return (
    <ChartCard
      title="On Time Delivery Rate"
      subtitle={metrics.caption}
      extra={
        <Tag
          color={metrics.hasData ? "success" : "default"}
          style={{ fontWeight: 700, fontSize: 13, fontVariantNumeric: "tabular-nums" }}
        >
          {metrics.hasData ? `${metrics.onTimePct}%` : "N/A"}
        </Tag>
      }
    >
      <div style={{ height: 220, display: "flex", justifyContent: "center" }}>
        <Doughnut
          data={data}
          options={{
            responsive: true,
            maintainAspectRatio: false,
            rotation: -90,
            circumference: 180,
            cutout: "62%",
            plugins: {
              legend: { display: false },
              tooltip: { enabled: metrics.hasData },
            },
          }}
        />
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 16,
          marginTop: 12,
          justifyContent: "center",
        }}
      >
        {metrics.hasData ? (
          <>
            <Space size={6}>
              <span
                style={{
                  display: "inline-block",
                  width: 10,
                  height: 10,
                  borderRadius: "50%",
                  backgroundColor: "#98C971",
                }}
              />
              <Typography.Text style={{ fontSize: 12, fontVariantNumeric: "tabular-nums" }}>
                On-Time ({metrics.onTimePct}%)
              </Typography.Text>
            </Space>
            <Space size={6}>
              <span
                style={{
                  display: "inline-block",
                  width: 10,
                  height: 10,
                  borderRadius: "50%",
                  backgroundColor: "#F3722C",
                }}
              />
              <Typography.Text style={{ fontSize: 12, fontVariantNumeric: "tabular-nums" }}>
                Delayed ({metrics.delayedPct}%)
              </Typography.Text>
            </Space>
          </>
        ) : (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            No Data Yet
          </Typography.Text>
        )}
      </div>
    </ChartCard>
  );
}

export function PlatformSummaryCard({ summary }: { summary: DashboardSummaryDto }) {
  const [period, setPeriod] = useState<"Monthly" | "Yearly">("Monthly");
  const hasTrend = summary.chartSeries.labels.length > 0;

  const trendData = useMemo(() => {
    const multiplier = period === "Yearly" ? 12 : 1;
    return {
      labels: summary.chartSeries.labels,
      datasets: [
        {
          label: "Orders",
          data: summary.chartSeries.orders.map((v) => v * multiplier),
          borderColor: color.PRIMARY,
          backgroundColor: "rgba(234, 90, 41, 0.14)",
          fill: true,
          tension: 0.35,
        },
        {
          label: "Trips",
          data: summary.chartSeries.trips.map((v) => v * multiplier),
          borderColor: color.SUCCESS,
          backgroundColor: "rgba(26, 156, 70, 0.1)",
          fill: true,
          tension: 0.35,
        },
      ],
    };
  }, [summary.chartSeries, period]);

  const ownerCount = summary.vehicleOwnerSummary?.length ?? 0;
  const shipperCount = summary.shipperSummary?.length ?? 0;
  const driverCount = summary.driverSummary?.length ?? 0;
  const totalSummaryEntities = ownerCount + shipperCount + driverCount;

  return (
    <ChartCard
      title="Summary"
      subtitle={
        hasTrend
          ? `${period} platform dispatch & order volume`
          : "Active platform participants & operational overview"
      }
      extra={
        <Select
          size="small"
          value={period}
          onChange={(val) => setPeriod(val)}
          style={{ width: 108 }}
          options={[
            { label: "Monthly", value: "Monthly" },
            { label: "Yearly", value: "Yearly" },
          ]}
        />
      }
    >
      {hasTrend ? (
        <div style={{ height: 260 }}>
          <Line
            data={trendData}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { position: "bottom" } },
            }}
          />
        </div>
      ) : (
        <Space direction="vertical" size={14} style={{ width: "100%", paddingTop: 6 }}>
          {summary.kpis.slice(0, 3).map((kpi) => (
            <div
              key={kpi.key}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "10px 12px",
                borderRadius: 8,
                backgroundColor: "#F9FAFB",
                border: `1px solid ${color.BORDER_GREY}`,
              }}
            >
              <div>
                <Typography.Text strong style={{ color: color.TEXT_COLOR }}>
                  {kpi.label}
                </Typography.Text>
                {kpi.delta && (
                  <div style={{ fontSize: 12, color: color.TEXT }}>{kpi.delta}</div>
                )}
              </div>
              <Typography.Text
                strong
                style={{
                  fontSize: 18,
                  color: color.PRIMARY,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {kpi.value}
              </Typography.Text>
            </div>
          ))}
          {totalSummaryEntities > 0 && (
            <div style={{ paddingTop: 4 }}>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Sampled Directory Share (Owners / Shippers / Drivers)
              </Typography.Text>
              <Progress
                percent={Math.min(
                  100,
                  Math.round((ownerCount / Math.max(1, totalSummaryEntities)) * 100)
                )}
                success={{
                  percent: Math.min(
                    100,
                    Math.round((shipperCount / Math.max(1, totalSummaryEntities)) * 100)
                  ),
                }}
                showInfo={false}
                style={{ marginTop: 6 }}
              />
            </div>
          )}
        </Space>
      )}
    </ChartCard>
  );
}

export function TotalOrdersChartCard({ summary }: { summary: DashboardSummaryDto }) {
  const [dimension, setDimension] = useState<"Material" | "Orders">("Material");

  const materialBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const order of summary.recentOrders) {
      for (const m of order.shipmentMaterials ?? []) {
        const key = m.trim();
        if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).map(([label, count]) => ({ label, count }));
  }, [summary.recentOrders]);

  const totalOrdersCount = useMemo(() => {
    const kpi = summary.kpis.find((k) => k.key === "total_orders");
    if (kpi && Number.isFinite(Number(kpi.value))) return Number(kpi.value);
    return summary.recentOrders.length;
  }, [summary.kpis, summary.recentOrders.length]);

  const hasMaterials = materialBreakdown.length > 0;
  const hasTrend = summary.chartSeries.labels.length > 0;

  const doughnutData = {
    labels: hasMaterials ? materialBreakdown.map((m) => m.label) : ["No Material Data"],
    datasets: [
      {
        data: hasMaterials ? materialBreakdown.map((m) => m.count) : [1],
        backgroundColor: hasMaterials
          ? materialBreakdown.map((_, i) => PALETTE[i % PALETTE.length])
          : ["#E4E7EC"],
        borderColor: color.WHITE,
        borderWidth: 2,
      },
    ],
  };

  const trendData = {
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

  return (
    <ChartCard
      title="Total Orders Shipped"
      subtitle="Materials & shipment trend breakdown"
      extra={
        <Space size={10}>
          <Typography.Text
            strong
            style={{
              fontSize: 20,
              color: color.TEXT_COLOR,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {totalOrdersCount.toLocaleString()}
          </Typography.Text>
          <Select
            size="small"
            value={dimension}
            onChange={(val) => setDimension(val)}
            style={{ width: 112 }}
            options={[
              { label: "Material", value: "Material" },
              { label: "Trend", value: "Orders" },
            ]}
          />
        </Space>
      }
    >
      {dimension === "Orders" && hasTrend ? (
        <div style={{ height: 245 }}>
          <Line
            data={trendData}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { position: "bottom" } },
            }}
          />
        </div>
      ) : hasMaterials ? (
        <div style={{ height: 245, display: "flex", justifyContent: "center" }}>
          <Doughnut
            data={doughnutData}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { position: "right" } },
            }}
          />
        </div>
      ) : hasTrend ? (
        <div style={{ height: 245 }}>
          <Line
            data={trendData}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { position: "bottom" } },
            }}
          />
        </div>
      ) : (
        <div
          style={{
            height: 245,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="No shipped material breakdown yet"
          />
        </div>
      )}
    </ChartCard>
  );
}
