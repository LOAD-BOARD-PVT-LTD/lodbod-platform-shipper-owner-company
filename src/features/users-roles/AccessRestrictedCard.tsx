"use client";

import React from "react";
import { Button, Card, Result } from "antd";
import Link from "next/link";

export function AccessRestrictedCard({
  subtitle = "You do not have permission to view or manage this section.",
}: {
  subtitle?: string;
}) {
  return (
    <Card style={{ borderRadius: 10 }}>
      <Result
        status="403"
        title="Access Restricted"
        subTitle={subtitle}
        extra={
          <Link href="/">
            <Button type="primary">Back to Dashboard</Button>
          </Link>
        }
      />
    </Card>
  );
}

export default AccessRestrictedCard;
