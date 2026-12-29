"use client";

import React from "react";
import { Card, Col, Row, Statistic, Tag } from "antd";
import {
  CarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  PercentageOutlined,
  RiseOutlined,
  ShoppingOutlined,
  TeamOutlined,
  TrophyOutlined,
} from "@ant-design/icons";
import type { DashboardSummaryDto } from "@/core/contracts/domain";
import { color, elevation } from "@/core/theme/tokens";

const TONE_MAP: Record<string, { accent: string; bg: string }> = {
  primary: { accent: color.PRIMARY, bg: "#FFF5F1" },
  success: { accent: color.SUCCESS, bg: color.LIGHT_SUCCESS },
  warning: { accent: color.WARNING, bg: color.LIGHT_WARNING },
  danger: { accent: color.DANGER, bg: color.ERROR_BG },
  info: { accent: color.INFO, bg: "#EFFBFC" },
};

function getKpiIcon(key: string, accent: string) {
  const style = { fontSize: 20, color: accent };
  if (key.includes("rate") || key.includes("delivery")) return <PercentageOutlined style={style} />;
  if (key.includes("vehicle") || key.includes("fleet") || key.includes("in_job")) {
    return <CarOutlined style={style} />;
  }
  if (key.includes("point")) return <TrophyOutlined style={style} />;
  if (key.includes("owner") || key.includes("shipper") || key.includes("user")) {
    return <TeamOutlined style={style} />;
  }
  if (key.includes("completed")) return <CheckCircleOutlined style={style} />;
  if (key.includes("bid")) return <ClockCircleOutlined style={style} />;
  if (key.includes("trip")) return <RiseOutlined style={style} />;
  return <ShoppingOutlined style={style} />;
}

export function KpiCardGrid({ kpis }: { kpis: DashboardSummaryDto["kpis"] }) {
  if (!kpis || kpis.length === 0) return null;

  return (
    <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
      {kpis.map((kpi) => {
        const tone = TONE_MAP[kpi.tone ?? "primary"] ?? TONE_MAP.primary;
        return (
          <Col key={kpi.key} xs={24} sm={12} lg={6}>
            <Card
              styles={{ body: { padding: "18px 20px" } }}
              style={{
                borderRadius: 12,
                borderColor: color.BORDER_GREY,
                height: "100%",
                boxShadow: elevation.CARD_SHADOW,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <Statistic
                  title={
                    <span style={{ color: color.TEXT, fontSize: 13, fontWeight: 500 }}>
                      {kpi.label}
                    </span>
                  }
                  value={kpi.value}
                  valueStyle={{
                    color: color.TEXT_COLOR,
                    fontWeight: 700,
                    fontSize: 26,
                    marginTop: 4,
                    fontVariantNumeric: "tabular-nums",
                  }}
                />
                <div
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 10,
                    backgroundColor: tone.bg,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {getKpiIcon(kpi.key, tone.accent)}
                </div>
              </div>
              {kpi.delta && (
                <div style={{ marginTop: 10 }}>
                  <Tag
                    style={{
                      backgroundColor: tone.bg,
                      color: tone.accent,
                      border: "none",
                      fontWeight: 600,
                      fontSize: 11,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {kpi.delta}
                  </Tag>
                </div>
              )}
            </Card>
          </Col>
        );
      })}
    </Row>
  );
}

export default KpiCardGrid;
