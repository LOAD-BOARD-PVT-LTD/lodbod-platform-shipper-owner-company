"use client";

import React from "react";
import { Card } from "antd";
import { color } from "@/core/theme/tokens";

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
        <div>
          <div style={{ fontWeight: 600, color: color.TEXT_COLOR }}>{title}</div>
          {subtitle && (
            <div style={{ fontSize: 12, fontWeight: 400, color: color.TEXT }}>{subtitle}</div>
          )}
        </div>
      }
      extra={extra}
      style={{
        borderRadius: 10,
        borderColor: color.BORDER_GREY,
        height: "100%",
      }}
    >
      {children}
    </Card>
  );
}

export default ChartCard;
