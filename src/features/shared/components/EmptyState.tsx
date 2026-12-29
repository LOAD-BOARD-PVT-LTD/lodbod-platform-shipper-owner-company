"use client";

import React from "react";
import { Button, Empty } from "antd";
import { color } from "@/core/theme/tokens";

export interface EmptyStateProps {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  title = "No records found",
  description = "Try adjusting your filters or create a new entry.",
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div style={{ padding: "40px 16px", textAlign: "center" }}>
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          <div>
            <div style={{ fontWeight: 600, fontSize: 14, color: color.TEXT_COLOR, marginBottom: 4 }}>
              {title}
            </div>
            <div style={{ fontSize: 13, color: color.CONTENT }}>{description}</div>
          </div>
        }
      >
        {actionLabel && onAction && (
          <Button type="primary" onClick={onAction}>
            {actionLabel}
          </Button>
        )}
      </Empty>
    </div>
  );
}

export default EmptyState;
