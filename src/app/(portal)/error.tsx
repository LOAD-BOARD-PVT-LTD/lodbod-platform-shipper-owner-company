"use client";

import React, { useEffect } from "react";
import { Button, Result } from "antd";
import {
  getSafeErrorMessage,
  reportClientError,
} from "@/core/observability/errorReporter";

export default function PortalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError(error, { boundary: "portal", digest: error.digest });
  }, [error]);

  const subtitle = getSafeErrorMessage(
    error,
    "Please try refreshing or returning to the dashboard."
  );

  return (
    <div style={{ padding: 48 }}>
      <Result
        status="warning"
        title="Unable to load this section"
        subTitle={error.digest ? `${subtitle} (Ref: ${error.digest})` : subtitle}
        extra={
          <Button type="primary" onClick={() => reset()}>
            Retry
          </Button>
        }
      />
    </div>
  );
}
