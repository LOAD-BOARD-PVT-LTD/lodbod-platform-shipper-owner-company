"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BellOutlined,
  CloseOutlined,
  DownOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuOutlined,
  MenuUnfoldOutlined,
  SettingOutlined,
  UserOutlined,
} from "@ant-design/icons";
import {
  Avatar,
  Badge,
  Button,
  Drawer,
  Dropdown,
  Grid,
  Layout,
  Menu,
  Space,
  Typography,
} from "antd";
import type { MenuProps } from "antd";
import { usePathname, useRouter } from "next/navigation";
import { getPrimaryRoleCode, hasPermission } from "@/core/auth/rbac";
import type { BootstrapPayload } from "@/core/contracts/auth";
import { useAppStore } from "@/core/store/useAppStore";
import { color, elevation, typography } from "@/core/theme/tokens";
import { bffFetch, bffProxy, registerUnauthorizedHandler } from "@/features/shared/utils/bffClient";
import {
  NotificationsDrawer,
  normalizeNotificationsResponse,
} from "./NotificationsDrawer";
import { PortalGateProvider, usePortalGates } from "./PortalGateContext";
import {
  buildHrefLookup,
  buildSidebarMenu,
  findActiveKey,
  toAntdItems,
} from "./sidebarMenuBuilder";

const { Sider, Content } = Layout;

function AppShellInner({
  initialBootstrap,
  children,
}: {
  initialBootstrap: BootstrapPayload;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.lg;

  const { slots } = usePortalGates();
  const hydrateBootstrap = useAppStore((s) => s.hydrateBootstrap);
  const unreadNotifications = useAppStore((s) => s.unreadNotifications);
  const notifications = useAppStore((s) => s.notifications);
  const setNotifications = useAppStore((s) => s.setNotifications);
  const markNotificationRead = useAppStore((s) => s.markNotificationRead);
  const markAllNotificationsRead = useAppStore((s) => s.markAllNotificationsRead);
  const notificationsOpen = useAppStore((s) => s.notificationsOpen);
  const setNotificationsOpen = useAppStore((s) => s.setNotificationsOpen);
  const resetSessionState = useAppStore((s) => s.resetSessionState);

  const [remoteBootstrap, setRemoteBootstrap] = useState<BootstrapPayload | null>(null);
  const bootstrap = remoteBootstrap ?? initialBootstrap;
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [userOpenKeys, setUserOpenKeys] = useState<string[] | null>(null);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    hydrateBootstrap(remoteBootstrap ?? initialBootstrap);
  }, [initialBootstrap, remoteBootstrap, hydrateBootstrap]);

  useEffect(() => {
    let cancelled = false;
    void bffFetch<BootstrapPayload>("bootstrap")
      .then((res) => {
        if (cancelled) return;
        if (res.success && res.data) {
          setRemoteBootstrap(res.data);
          hydrateBootstrap(res.data);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [hydrateBootstrap]);

  useEffect(() => {
    let redirecting = false;
    registerUnauthorizedHandler((nextPath) => {
      if (redirecting) return;
      redirecting = true;
      resetSessionState();
      void bffFetch("auth/logout", { method: "POST" })
        .catch(() => undefined)
        .finally(() => {
          router.replace(`/login?next=${encodeURIComponent(nextPath)}`);
          router.refresh();
        });
    });
    return () => registerUnauthorizedHandler(null);
  }, [resetSessionState, router]);

  const { topItems, bottomItems } = useMemo(
    () => buildSidebarMenu(bootstrap, unreadNotifications),
    [bootstrap, unreadNotifications]
  );

  const allItems = useMemo(() => [...topItems, ...bottomItems], [topItems, bottomItems]);
  const hrefMap = useMemo(() => buildHrefLookup(allItems), [allItems]);

  const activeMatch = useMemo(
    () => findActiveKey(allItems, pathname) ?? { key: "dashboard", parents: [], label: "Dashboards" },
    [allItems, pathname]
  );

  const effectiveOpenKeys = useMemo(() => {
    if (collapsed && !isMobile) return [];
    if (userOpenKeys !== null) return userOpenKeys;
    return activeMatch.parents;
  }, [collapsed, isMobile, userOpenKeys, activeMatch.parents]);

  const openNotificationsDrawer = async () => {
    setNotificationsOpen(true);
    setLoadingNotifications(true);
    try {
      const res = await bffProxy<unknown>("notification/v2", {
        query: { page: 1, limit: 20 },
      });
      if (res.success && res.data) {
        const { items, unreadCount } = normalizeNotificationsResponse(res.data);
        setNotifications(items, unreadCount);
      }
    } finally {
      setLoadingNotifications(false);
    }
  };

  const handleMenuClick: MenuProps["onClick"] = ({ key }) => {
    if (key === "notifications") {
      setMobileDrawerOpen(false);
      void openNotificationsDrawer();
      return;
    }
    const href = hrefMap.get(key);
    if (href) {
      setMobileDrawerOpen(false);
      router.push(href);
    }
  };

  const handleMarkSeen = async (id: number, linkUrl?: string) => {
    markNotificationRead(id);
    await bffProxy(`notification/seen/${id}`, { method: "PUT" }).catch(() => undefined);
    if (linkUrl) {
      setNotificationsOpen(false);
      router.push(linkUrl);
    }
  };

  const handleMarkAllSeen = async () => {
    markAllNotificationsRead();
    await bffProxy("notification/seen/all", { method: "PUT" }).catch(() => undefined);
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await bffFetch("auth/logout", { method: "POST" });
      resetSessionState();
      router.replace("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  const user = bootstrap.userProfile.user;
  const roleCode = getPrimaryRoleCode(bootstrap.userProfile) ?? "";
  const canUpdateProfile = hasPermission(bootstrap.userProfile, "profile:update");
  const displayName =
    user.company?.companyName ||
    [user.firstName, user.middleName, user.lastName].filter(Boolean).join(" ");
  const roleName = user.roles?.[0]?.roleName ?? "Member";

  const hideSidebarByRoute =
    pathname === "/additional-information" ||
    pathname === "/additional-information-vehicle-owner";
  const showSidebar = !slots.hideSidebar && !hideSidebarByRoute;

  const profileMenuItems: MenuProps["items"] = [
    ...(roleCode !== "SUPER_ADMIN"
      ? [
          {
            key: "profile",
            icon: <UserOutlined />,
            label: "My Profile",
            onClick: () => router.push("/user-profile"),
          },
        ]
      : []),
    ...(canUpdateProfile
      ? [
          {
            key: "settings",
            icon: <SettingOutlined />,
            label: "Settings",
            onClick: () => router.push("/settings?tab=password"),
          },
        ]
      : []),
    { type: "divider" as const },
    {
      key: "logout",
      icon: <LogoutOutlined />,
      danger: true,
      label: loggingOut ? "Signing Out..." : "Sign Out",
      onClick: () => void handleLogout(),
    },
  ];

  const sidebarContent = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        backgroundColor: color.WHITE,
      }}
    >
      <div
        style={{
          height: 64,
          padding: collapsed && !isMobile ? "0 16px" : "0 18px",
          display: "flex",
          alignItems: "center",
          justifyContent: collapsed && !isMobile ? "center" : "space-between",
          borderBottom: `1px solid ${color.BORDER_GREY}`,
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          aria-label="Go to dashboard"
          style={{
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 8,
            border: "none",
            background: "transparent",
            padding: 0,
          }}
          onClick={() => {
            setMobileDrawerOpen(false);
            router.push("/");
          }}
        >
          <img
            src="/images/lodbodlogo.png"
            alt="LODBOD"
            width={collapsed && !isMobile ? 34 : 114}
            height={34}
            style={{ width: collapsed && !isMobile ? 34 : 114, height: "auto", objectFit: "contain" }}
          />
        </button>
        {isMobile && (
          <Button
            type="text"
            icon={<CloseOutlined />}
            onClick={() => setMobileDrawerOpen(false)}
            aria-label="Close navigation menu"
          />
        )}
      </div>

      <nav
        aria-label="Main navigation"
        style={{ flex: 1, overflowY: "auto", padding: "10px 0" }}
      >
        <Menu
          className="lodbod-sidebar-menu"
          mode="inline"
          selectedKeys={[activeMatch.key]}
          openKeys={effectiveOpenKeys}
          onOpenChange={(keys) => setUserOpenKeys(keys)}
          onClick={handleMenuClick}
          items={toAntdItems(topItems)}
          style={{
            borderInlineEnd: "none",
            fontSize: typography.fontSizes.sm,
            fontWeight: typography.fontWeights.medium,
          }}
        />
      </nav>

      <div style={{ borderTop: `1px solid ${color.BORDER_GREY}`, paddingTop: 6, flexShrink: 0 }}>
        <Menu
          className="lodbod-sidebar-menu"
          mode="inline"
          selectedKeys={[activeMatch.key]}
          onClick={handleMenuClick}
          items={toAntdItems(bottomItems)}
          style={{
            borderInlineEnd: "none",
            fontSize: typography.fontSizes.sm,
            fontWeight: typography.fontWeights.medium,
          }}
        />
        <div
          style={{
            borderTop: `1px solid ${color.HR_GREY}`,
            padding: "12px 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: collapsed && !isMobile ? "center" : "space-between",
            gap: 8,
            backgroundColor: "#FAFAFA",
          }}
        >
          {(!collapsed || isMobile) && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <Avatar
                size={34}
                style={{ backgroundColor: color.PRIMARY, flexShrink: 0 }}
                icon={<UserOutlined />}
              />
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: 13,
                    color: color.TEXT_COLOR,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {displayName}
                </div>
                <div
                  style={{
                    fontSize: 11,
                    color: color.TEXT,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {user.email}
                </div>
              </div>
            </div>
          )}
          <Button
            type="text"
            icon={<LogoutOutlined />}
            loading={loggingOut}
            onClick={handleLogout}
            aria-label="Log out"
            title="Log out"
            style={{ color: color.DANGER, flexShrink: 0 }}
          />
        </div>
      </div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: color.LIGHT }}>
      <a
        href="#main-content"
        style={{
          position: "absolute",
          left: -9999,
          top: 8,
          zIndex: 1000,
          background: color.PRIMARY,
          color: color.WHITE,
          padding: "8px 14px",
          borderRadius: 6,
        }}
        onFocus={(e) => {
          e.currentTarget.style.left = "8px";
        }}
        onBlur={(e) => {
          e.currentTarget.style.left = "-9999px";
        }}
      >
        Skip to main content
      </a>
      {slots.cancellationBanner}
      {slots.digitalContractBanner}
      {slots.blockedAccountGate}
      {slots.approvalPendingGate}
      {slots.digitalContractModal}

      <Layout style={{ flex: 1, minHeight: "100vh", background: color.LIGHT }}>
        {showSidebar && !isMobile && (
          <Sider
            trigger={null}
            collapsible
            collapsed={collapsed}
            width={264}
            collapsedWidth={76}
            style={{
              backgroundColor: color.WHITE,
              borderRight: `1px solid ${color.BORDER_GREY}`,
              position: "sticky",
              top: 0,
              height: "100vh",
              overflow: "hidden",
              zIndex: 20,
              boxShadow: "1px 0 0 rgba(16, 24, 40, 0.02)",
            }}
          >
            {sidebarContent}
          </Sider>
        )}

        {showSidebar && isMobile && (
          <Drawer
            placement="left"
            open={mobileDrawerOpen}
            onClose={() => setMobileDrawerOpen(false)}
            closable={false}
            width={280}
            styles={{ body: { padding: 0 } }}
          >
            {sidebarContent}
          </Drawer>
        )}

        <Layout style={{ flex: 1, background: color.LIGHT, minWidth: 0 }}>
          {showSidebar && (
            <header
              style={{
                height: 64,
                position: "sticky",
                top: 0,
                zIndex: 15,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: isMobile ? "0 16px" : "0 24px",
                background: "rgba(255, 255, 255, 0.92)",
                backdropFilter: "blur(8px)",
                WebkitBackdropFilter: "blur(8px)",
                borderBottom: `1px solid ${color.BORDER_GREY}`,
              }}
            >
              <Space size={12} align="center">
                {isMobile ? (
                  <>
                    <Button
                      type="text"
                      icon={<MenuOutlined />}
                      onClick={() => setMobileDrawerOpen(true)}
                      aria-label="Open menu"
                    />
                    <img
                      src="/images/lodbodlogo.png"
                      alt="LODBOD"
                      width={92}
                      height={28}
                      style={{ width: 92, height: "auto" }}
                    />
                  </>
                ) : (
                  <>
                    <Button
                      type="text"
                      icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
                      onClick={() => setCollapsed((c) => !c)}
                      aria-label="Toggle sidebar"
                    />
                    <Typography.Text
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: color.TEXT,
                      }}
                    >
                      {activeMatch.label}
                    </Typography.Text>
                  </>
                )}
              </Space>

              <Space size={12} align="center">
                <Badge count={unreadNotifications} size="small" offset={[-2, 4]}>
                  <Button
                    type="text"
                    icon={<BellOutlined style={{ fontSize: 17 }} />}
                    onClick={() => void openNotificationsDrawer()}
                    aria-label="Open notifications"
                    style={{
                      borderRadius: 8,
                      color: color.TEXT,
                    }}
                  />
                </Badge>

                <Dropdown menu={{ items: profileMenuItems }} trigger={["click"]} placement="bottomRight">
                  <button
                    type="button"
                    aria-label="Account menu"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "4px 10px 4px 6px",
                      borderRadius: 999,
                      border: `1px solid ${color.BORDER_GREY}`,
                      background: color.WHITE,
                      cursor: "pointer",
                      boxShadow: elevation.CARD_SHADOW,
                    }}
                  >
                    <Avatar
                      size={28}
                      style={{ backgroundColor: color.PRIMARY, fontSize: 12, fontWeight: 700 }}
                      icon={<UserOutlined />}
                    />
                    {!isMobile && (
                      <div style={{ textAlign: "left", lineHeight: 1.2 }}>
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: color.TEXT_COLOR,
                            maxWidth: 150,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {displayName}
                        </div>
                        <div style={{ fontSize: 10, fontWeight: 700, color: color.PRIMARY }}>
                          {roleName}
                        </div>
                      </div>
                    )}
                    <DownOutlined style={{ fontSize: 10, color: color.CONTENT }} />
                  </button>
                </Dropdown>
              </Space>
            </header>
          )}

          <Content
            id="main-content"
            style={{
              padding: isMobile ? "16px" : "22px 24px",
              flex: 1,
              minWidth: 0,
            }}
          >
            {children}
          </Content>
        </Layout>
      </Layout>

      <NotificationsDrawer
        open={notificationsOpen}
        loading={loadingNotifications}
        isMobile={isMobile}
        notifications={notifications}
        onClose={() => setNotificationsOpen(false)}
        onMarkAllRead={() => void handleMarkAllSeen()}
        onSelectItem={(id, linkUrl) => void handleMarkSeen(id, linkUrl)}
      />
    </div>
  );
}

export function AppShell({
  initialBootstrap,
  children,
}: {
  initialBootstrap: BootstrapPayload;
  children: React.ReactNode;
}) {
  return (
    <PortalGateProvider>
      <AppShellInner initialBootstrap={initialBootstrap}>{children}</AppShellInner>
    </PortalGateProvider>
  );
}

export default AppShell;
