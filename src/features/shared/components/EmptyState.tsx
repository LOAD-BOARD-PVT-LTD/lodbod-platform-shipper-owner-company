"use client";

import React from "react";
import { Button, Empty } from "antd";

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
        description={
          <div>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>{title}</div>
            <div style={{ fontSize: 13, color: "#606a71" }}>{description}</div>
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
