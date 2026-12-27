"use client";

import "@ant-design/v5-patch-for-react-19";
import React from "react";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { App, ConfigProvider } from "antd";
import { color, typography } from "./tokens";
import { AntdFeedbackBridge } from "./feedback";

export function ThemeRegistry({ children }: { children: React.ReactNode }) {
  return (
    <AntdRegistry>
      <ConfigProvider
        theme={{
          token: {
            colorPrimary: color.PRIMARY,
            fontFamily: "var(--font-inter), 'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
            colorBgBase: color.WHITE,
            colorBgLayout: color.LIGHT,
            colorSuccess: color.SUCCESS,
            colorError: color.DANGER,
            colorWarning: color.WARNING,
            colorInfo: color.INFO,
            colorPrimaryHover: color.SECONDARY,
            fontSizeHeading1: typography.fontSizes.lg,
            fontSizeHeading2: typography.fontSizes.md,
            fontSizeHeading3: typography.fontSizes.sm,
            fontSize: typography.fontSizes.sm,
            borderRadius: 8,
          },
          components: {
            Radio: {
              colorPrimary: color.PRIMARY,
            },
            Button: {
              colorPrimary: color.PRIMARY,
              colorPrimaryHover: color.SECONDARY,
            },
            Skeleton: {
              gradientFromColor: "#f0f0f0",
              gradientToColor: "#b8b6b6",
            },
            Menu: {
              itemSelectedBg: color.DARK,
              itemSelectedColor: color.WHITE,
              itemHoverBg: color.DARK,
              itemHoverColor: color.WHITE,
              itemColor: color.SIDEBAR_TEXT,
            },
          },
        }}
      >
        <App>
          <AntdFeedbackBridge />
          {children}
        </App>
      </ConfigProvider>
    </AntdRegistry>
  );
}

export default ThemeRegistry;
