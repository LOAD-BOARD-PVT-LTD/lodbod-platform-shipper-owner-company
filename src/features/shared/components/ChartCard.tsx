"use client";

import React from "react";
import { Card } from "antd";
import { color, elevation } from "@/core/theme/tokens";

export interface ChartCardProps {
  title: string;
  subtitle?: string;
  extra?: React.ReactNode;
  children: React.ReactNode;
}

export function ChartCard({ title, subtitle, extra, children }: ChartCardProps) {
  return (
    <Card
      title={
        <div style={{ padding: "2px 0" }}>
          <div style={{ fontWeight: 600, fontSize: 15, color: color.TEXT_COLOR }}>{title}</div>
          {subtitle && (
            <div style={{ fontSize: 12, fontWeight: 400, color: color.CONTENT, marginTop: 2 }}>
              {subtitle}
            </div>
          )}
        </div>
      }
      extra={extra}
      style={{
        borderRadius: 12,
        borderColor: color.BORDER_GREY,
        boxShadow: elevation.CARD_SHADOW,
        height: "100%",
      }}
    >
      {children}
    </Card>
  );
}

export default ChartCard;
