import React from "react";
import { Skeleton } from "antd";

export default function PortalLoading() {
  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#F8FAFC" }}>
      <div
        style={{
          width: 264,
          background: "#FFFFFF",
          borderRight: "1px solid #EAECF0",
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
