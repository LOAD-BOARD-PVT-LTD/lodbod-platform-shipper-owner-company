"use client";

import React from "react";
import { Button, Result } from "antd";

export default function PortalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div style={{ padding: 48 }}>
      <Result
        status="warning"
        title="Unable to load this section"
        subTitle={error.message || "Please try refreshing or returning to the dashboard."}
        extra={
          <Button type="primary" onClick={() => reset()}>
            Retry
          </Button>
        }
      />
    </div>
  );
}
