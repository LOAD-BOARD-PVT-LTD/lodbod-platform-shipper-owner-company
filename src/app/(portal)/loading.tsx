import React from "react";
import { Skeleton } from "antd";

export default function PortalLoading() {
  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#f7f8f9" }}>
      <div
        style={{
          width: 280,
          background: "#ffffff",
          borderRight: "1px solid #e4e4e4",
          padding: 20,
        }}
      >
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
      <div style={{ flex: 1, padding: 24 }}>
        <Skeleton active paragraph={{ rows: 8 }} />
      </div>
    </div>
  );
}
