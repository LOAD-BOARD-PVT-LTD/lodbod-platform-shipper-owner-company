"use client";

import React from "react";
import { ArrowLeftOutlined } from "@ant-design/icons";
import { Breadcrumb, Button, Space, Typography } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { color } from "@/core/theme/tokens";

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: Array<{ title: string; href?: string }>;
  extra?: React.ReactNode;
  backHref?: string;
  showBack?: boolean;
}

export function PageHeader({
  title,
  subtitle,
  breadcrumbs,
  extra,
  backHref,
  showBack = false,
}: PageHeaderProps) {
  const router = useRouter();

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        marginBottom: 20,
        paddingBottom: 14,
        borderBottom: `1px solid ${color.BORDER_GREY}`,
      }}
    >
      {breadcrumbs && breadcrumbs.length > 0 && (
        <Breadcrumb
          items={breadcrumbs.map((b) => ({
            title: b.href ? (
              <Link href={b.href} style={{ color: color.CONTENT, fontSize: 12 }}>
                {b.title}
              </Link>
            ) : (
              <span style={{ color: color.TEXT, fontSize: 12, fontWeight: 500 }}>{b.title}</span>
            ),
          }))}
        />
      )}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <Space align="center" size={12}>
          {(showBack || backHref) && (
            <Button
              type="default"
              icon={<ArrowLeftOutlined />}
              onClick={() => (backHref ? router.push(backHref) : router.back())}
              aria-label="Go back"
              style={{ borderColor: color.BORDER_GREY }}
            />
          )}
          <div>
            <Typography.Title
              level={3}
              style={{
                margin: 0,
                color: color.TEXT_COLOR,
                fontWeight: 700,
                fontSize: 22,
                lineHeight: 1.3,
                letterSpacing: "-0.015em",
              }}
            >
              {title}
            </Typography.Title>
            {subtitle && (
              <Typography.Text style={{ color: color.CONTENT, fontSize: 13, display: "block", marginTop: 2 }}>
                {subtitle}
              </Typography.Text>
            )}
          </div>
        </Space>
        {extra && <Space wrap size={[8, 8]}>{extra}</Space>}
      </div>
    </div>
  );
}

export default PageHeader;
