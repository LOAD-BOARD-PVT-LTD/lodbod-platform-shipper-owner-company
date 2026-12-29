"use client";

import "@ant-design/v5-patch-for-react-19";
import React, { useEffect, useSyncExternalStore } from "react";
import { App, ConfigProvider } from "antd";
import { installGlobalErrorListeners } from "@/core/observability/errorReporter";
import { color, elevation, typography } from "./tokens";
import { AntdFeedbackBridge } from "./feedback";

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function ThemeRegistry({ children }: { children: React.ReactNode }) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot
  );

  useEffect(() => {
    return installGlobalErrorListeners();
  }, []);

  if (!mounted) {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{
          minHeight: "100vh",
          background: color.LIGHT,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          color: color.TEXT,
          fontSize: 14,
          fontFamily: "var(--font-jakarta), var(--font-inter), sans-serif",
        }}
      >
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: color.PRIMARY,
            color: "#FFFFFF",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontWeight: 800,
            fontSize: 18,
            letterSpacing: "-0.04em",
          }}
        >
          L
        </div>
        <span style={{ fontWeight: 600, color: color.TEXT_COLOR }}>Loading LODBOD…</span>
      </div>
    );
  }

  return (
    <ConfigProvider
      theme={{
          token: {
            colorPrimary: color.PRIMARY,
            colorPrimaryHover: color.PRIMARY_HOVER,
            colorPrimaryActive: color.SHADOW_ORANGE,
            colorLink: color.SECONDARY,
            fontFamily:
              "var(--font-jakarta), var(--font-inter), 'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
            colorBgBase: color.WHITE,
            colorBgLayout: color.LIGHT,
            colorBorder: color.BORDER_GREY,
            colorBorderSecondary: color.HR_GREY,
            colorText: color.TEXT_COLOR,
            colorTextSecondary: color.TEXT,
            colorTextTertiary: color.CONTENT,
            colorSuccess: color.SUCCESS,
            colorError: color.DANGER,
            colorWarning: color.WARNING,
            colorInfo: color.INFO,
            fontSizeHeading1: typography.fontSizes.twoxl,
            fontSizeHeading2: typography.fontSizes.xl,
            fontSizeHeading3: typography.fontSizes.lg,
            fontSize: typography.fontSizes.sm,
            borderRadius: 10,
            borderRadiusLG: 12,
            boxShadowSecondary: elevation.CARD_SHADOW,
          },
          components: {
            Card: {
              borderRadiusLG: 12,
              boxShadowTertiary: elevation.CARD_SHADOW,
            },
            Table: {
              headerBg: "#F8FAFC",
              headerColor: color.TEXT,
              rowHoverBg: color.ROW_HOVER,
              borderColor: color.BORDER_GREY,
              headerSplitColor: color.BORDER_GREY,
            },
            Radio: {
              colorPrimary: color.PRIMARY,
            },
            Button: {
              colorPrimary: color.PRIMARY,
              colorPrimaryHover: color.PRIMARY_HOVER,
              borderRadius: 8,
              controlHeight: 36,
            },
            Input: {
              borderRadius: 8,
              activeShadow: elevation.FOCUS_RING,
            },
            Select: {
              borderRadius: 8,
            },
            Tabs: {
              inkBarColor: color.PRIMARY,
              itemSelectedColor: color.PRIMARY,
              itemHoverColor: color.PRIMARY_HOVER,
            },
            Skeleton: {
              gradientFromColor: "#F2F4F7",
              gradientToColor: "#E4E7EC",
            },
            Menu: {
              itemSelectedBg: color.PRIMARY_SOFT,
              itemSelectedColor: color.PRIMARY,
              subMenuItemSelectedColor: color.PRIMARY,
              itemHoverBg: "#FFF7F3",
              itemHoverColor: color.TEXT_COLOR,
              itemColor: color.SIDEBAR_TEXT,
              itemBorderRadius: 8,
              itemMarginInline: 10,
              itemHeight: 40,
            },
          },
        }}
      >
      <App>
        <AntdFeedbackBridge />
        {children}
      </App>
    </ConfigProvider>
  );
}

export default ThemeRegistry;
