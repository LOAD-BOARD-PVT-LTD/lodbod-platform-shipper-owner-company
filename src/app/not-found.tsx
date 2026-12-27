import React from "react";
import Link from "next/link";
import { Button, Result } from "antd";

export default function GlobalNotFound() {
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
        status="404"
        title="404"
        subTitle="Sorry, the page you requested does not exist."
        extra={
          <Link href="/">
            <Button type="primary">Back to Dashboard</Button>
          </Link>
        }
      />
    </div>
  );
}
