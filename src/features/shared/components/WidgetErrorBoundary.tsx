"use client";

import React from "react";
import { Button, Card, Result } from "antd";
import { reportClientError } from "@/core/observability/errorReporter";

interface WidgetErrorBoundaryProps {
  title?: string;
  children: React.ReactNode;
}

interface WidgetErrorBoundaryState {
  hasError: boolean;
}

export class WidgetErrorBoundary extends React.Component<
  WidgetErrorBoundaryProps,
  WidgetErrorBoundaryState
> {
  state: WidgetErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): WidgetErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    reportClientError(error, {
      boundary: `widget:${this.props.title ?? "unknown"}`,
    });
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <Card size="small" style={{ borderRadius: 12 }}>
          <Result
            status="warning"
            title={this.props.title ? `${this.props.title} unavailable` : "Widget unavailable"}
            subTitle="This section encountered an error while rendering."
            extra={
              <Button size="small" type="primary" onClick={this.handleRetry}>
                Retry
              </Button>
            }
          />
        </Card>
      );
    }

    return this.props.children;
  }
}

export default WidgetErrorBoundary;
