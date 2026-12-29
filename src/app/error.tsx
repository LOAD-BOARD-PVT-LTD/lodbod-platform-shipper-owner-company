"use client";

import React, { useEffect } from "react";
import { Button, Result } from "antd";
import {
  getSafeErrorMessage,
  reportClientError,
} from "@/core/observability/errorReporter";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError(error, { boundary: "global", digest: error.digest });
  }, [error]);

  const subtitle = getSafeErrorMessage(
    error,
    "An unexpected error occurred. Please try again."
  );

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <Result
        status="error"
        title="Something went wrong"
        subTitle={error.digest ? `${subtitle} (Ref: ${error.digest})` : subtitle}
        extra={
          <Button type="primary" onClick={() => reset()}>
            Try Again
          </Button>
        }
      />
    </div>
  );
}
