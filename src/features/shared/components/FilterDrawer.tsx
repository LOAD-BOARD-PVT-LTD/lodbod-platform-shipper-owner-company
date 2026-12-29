"use client";

import React from "react";
import { Button, Drawer, Space } from "antd";
import { color } from "@/core/theme/tokens";

export interface FilterDrawerProps {
  open: boolean;
  title?: string;
  onClose: () => void;
  onApply: () => void;
  onReset: () => void;
  children: React.ReactNode;
}

export function FilterDrawer({
  open,
  title = "Filter Results",
  onClose,
  onApply,
  onReset,
  children,
}: FilterDrawerProps) {
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={<span style={{ fontWeight: 600, color: color.TEXT_COLOR }}>{title}</span>}
      width={380}
      styles={{
        header: { borderBottom: `1px solid ${color.BORDER_GREY}` },
        footer: { borderTop: `1px solid ${color.BORDER_GREY}`, padding: "12px 16px" },
      }}
      footer={
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Button onClick={onReset}>Reset</Button>
          <Space>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="primary" onClick={onApply}>
              Apply Filters
            </Button>
          </Space>
        </div>
      }
    >
      {children}
    </Drawer>
  );
}

export default FilterDrawer;
