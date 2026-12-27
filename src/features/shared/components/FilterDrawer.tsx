"use client";

import React from "react";
import { Button, Drawer, Space } from "antd";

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
      title={title}
      width={380}
      forceRender
      footer={
        <div style={{ display: "flex", justifyContent: "space-between" }}>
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
