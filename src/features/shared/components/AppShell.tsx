"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BarChartOutlined,
  BellOutlined,
  CarOutlined,
  CheckCircleOutlined,
  CloseOutlined,
  CreditCardOutlined,
  DollarOutlined,
  EnvironmentOutlined,
  FileTextOutlined,
  IssuesCloseOutlined,
  LogoutOutlined,
  MenuOutlined,
  MoneyCollectOutlined,
  NotificationOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  ShopOutlined,
  SolutionOutlined,
  StopOutlined,
  SyncOutlined,
  TeamOutlined,
  UserOutlined,
  UsergroupDeleteOutlined,
} from "@ant-design/icons";
import {
  Avatar,
  Badge,
  Button,
  Drawer,
  Grid,
  Layout,
  List,
  Menu,
  Space,
  Tag,
  Typography,
} from "antd";
import type { MenuProps } from "antd";
import { usePathname, useRouter } from "next/navigation";
import {
  getPrimaryRoleCode,
  hasPermission,
  isCustomCreatedRole,
  isPlatformAdmin,
  isShipper,
  isStaff,
  isVehicleOwner,
} from "@/core/auth/rbac";
import type { BootstrapPayload } from "@/core/contracts/auth";
import type { NotificationDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { color, typography } from "@/core/theme/tokens";
import { bffFetch, bffProxy, registerUnauthorizedHandler } from "@/features/shared/utils/bffClient";
import { PortalGateProvider, usePortalGates } from "./PortalGateContext";

const { Sider, Content } = Layout;

interface MenuItemDef {
  key: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
  href?: string;
  children?: MenuItemDef[];
}

function buildSidebarMenu(
  bootstrap: BootstrapPayload,
  unreadCount: number
): { topItems: MenuItemDef[]; bottomItems: MenuItemDef[] } {
  const profile = bootstrap.userProfile;
  const roleCode = getPrimaryRoleCode(profile) ?? "";
  const createdRole = isCustomCreatedRole(profile);

  const can = (perm: string | string[]) => hasPermission(profile, perm);
  const hasAnyPermission = Array.isArray(profile.user.permissions) && profile.user.permissions.length > 0;

  const tripItems: MenuItemDef[] = [
    {
      key: "trip-all",
      label: roleCode === "VEHICLE_OWNER" ? "Created" : "All Trips",
      href: "/trip",
    },
    {
      key: "trip-completed",
      label: "Completed",
      href: "/completed-trip",
    },
  ];
  if (isVehicleOwner(profile)) {
    tripItems.push({
      key: "trip-schedule",
      label: "Schedule Trip",
      href: "/trip-schedule",
    });
  }

  const topItems: MenuItemDef[] = [
    {
      key: "dashboard",
      label: "Dashboards",
      icon: <BarChartOutlined />,
      href: "/",
    },
  ];

  if (can(["bid_request:list_all", "bid_request:list"])) {
    topItems.push({
      key: "orders-bids",
      label: roleCode === "VEHICLE_OWNER" ? "Bids" : "Requests and Bids",
      icon: <CreditCardOutlined />,
      href: "/orders",
    });
  }

  if (can(["order:list", "order:list_all"])) {
    topItems.push({
      key: "orders-list",
      label: "Orders",
      icon: <SolutionOutlined />,
      href: "/order",
    });
  }

  if (can("vehicle_owner:list_all")) {
    topItems.push({
      key: "vehicle-owner",
      label: "Vehicle Owner",
      icon: <CarOutlined />,
      href: "/vehicle-owner",
    });
  }

  if (can("vehicle_shift:list_all")) {
    topItems.push({
      key: "vehicle-shift-requests",
      label: "Vehicle Shift Requests",
      icon: <SyncOutlined />,
      href: "/vehicle-shift-requests",
    });
  }

  if (can("re_bid:list_all")) {
    topItems.push({
      key: "cancelled-bids",
      label: "Canceled Bids",
      icon: <StopOutlined />,
      href: "/order-cancel",
    });
  }

  const showTripMenu =
    (hasAnyPermission && roleCode === "SHIPPER" && Boolean(profile.tripAccess)) ||
    (roleCode.startsWith("STAFF_") &&
      can(["trip:list", "trip:list_all"]) &&
      Boolean(profile.user.staff?.shipperTripAccess)) ||
    (roleCode !== "SHIPPER" &&
      !roleCode.startsWith("STAFF_") &&
      can(["trip:list", "trip:list_all"]));

  if (showTripMenu) {
    topItems.push({
      key: "trip-group",
      label: "Trip",
      icon: <EnvironmentOutlined />,
      children: tripItems,
    });
  }

  if (can("shipper:list_all")) {
    topItems.push({
      key: "shipper",
      label: "Shipper",
      icon: <ShopOutlined />,
      href: "/shipper",
    });
  }

  if (can("user:list_all")) {
    topItems.push({
      key: "users",
      label: isShipper(profile) || isStaff(profile) ? "Staff" : "Users",
      icon: <TeamOutlined />,
      href: "/users",
    });
  }

  if (can(["driver:list", "driver:list_all"])) {
    topItems.push({
      key: "drivers",
      label: "Drivers",
      icon: <UserOutlined />,
      href: "/driver",
    });
  }

  if (
    can(["device_location:list", "device_location:list_all"]) &&
    roleCode !== "SHIPPER" &&
    !roleCode.startsWith("STAFF_")
  ) {
    topItems.push({
      key: "live-tracking",
      label: "Live Tracking",
      icon: <EnvironmentOutlined />,
      href: "/live-tracking",
    });
  }

  if (can("role:list_all")) {
    topItems.push({
      key: "roles",
      label: "Roles and Permissions",
      icon: <SafetyCertificateOutlined />,
      href: "/roles",
    });
  }

  if (can("customize_notification:detail")) {
    topItems.push({
      key: "custom-notifications",
      label: "Customized Notification",
      icon: <NotificationOutlined />,
      children: [
        { key: "custom-notif-shipper", label: "Shipper", href: "/customized-notifications-shipper" },
        {
          key: "custom-notif-owner",
          label: "Vehicle Owner",
          href: "/customized-notifications-vehicle-owner",
        },
        { key: "custom-notif-driver", label: "Driver", href: "/customized-notifications-driver" },
      ],
    });
  }

  if (can("subscription_table:list_all")) {
    topItems.push({
      key: "subscriptions",
      label: "Subscriptions",
      icon: <CreditCardOutlined />,
      href: "/subscriptions",
    });
  }

  if (can("vehicle:list") && roleCode === "VEHICLE_OWNER") {
    topItems.push({
      key: "owner-vehicles",
      label: "Vehicle",
      icon: <CarOutlined />,
      children: [
        { key: "owner-veh-list", label: "Vehicle", href: "/vehicle" },
        { key: "owner-veh-pending", label: "Pending", href: "/pending-vehicle" },
        { key: "owner-veh-approval", label: "Approval", href: "/approval" },
        { key: "owner-veh-edit-req", label: "Edit Requested", href: "/edit-requested-vehicle" },
      ],
    });
  }

  if (
    roleCode !== "VEHICLE_OWNER" &&
    (can(["vehicle:list_all", "vehicle_category:list_all", "vehicle:approve"]) ||
      (isPlatformAdmin(profile) && can("vehicle:list"))) &&
    (createdRole || isPlatformAdmin(profile))
  ) {
    const adminVehChildren: MenuItemDef[] = [];
    if (can("vehicle:list_all")) {
      adminVehChildren.push({ key: "admin-veh-list", label: "Vehicle", href: "/vehicle" });
    }
    if (can("vehicle_category:list_all")) {
      adminVehChildren.push({
        key: "admin-veh-cat",
        label: "Vehicle Category",
        href: "/vehicle-category",
      });
    }
    if (can("vehicle_type:list_all")) {
      adminVehChildren.push({
        key: "admin-veh-type",
        label: "Vehicle Type",
        href: "/vehicle-type",
      });
    }
    if (can("tqms:list_all")) {
      adminVehChildren.push(
        {
          key: "admin-veh-awaiting",
          label: "Awaiting Approval Vehicle",
          href: "/awaiting-approval-vehicle",
        },
        {
          key: "admin-veh-edit-req",
          label: "Edit Request Vehicle",
          href: "/edit-requested-vehicle",
        },
        {
          key: "admin-veh-rejected",
          label: "Rejected Vehicle",
          href: "/rejected-vehicle",
        }
      );
    }
    if (adminVehChildren.length > 0) {
      topItems.push({
        key: "admin-vehicles",
        label: "Vehicles",
        icon: <CarOutlined />,
        children: adminVehChildren,
      });
    }
  }

  if (can("vehicle:list_all") && can("tqms:list_all")) {
    topItems.push({
      key: "pending-verification",
      label: "Pending Verification",
      icon: <CheckCircleOutlined />,
      children: [
        { key: "tqms-owner", label: "Vehicle Owner", href: "/tqms-vehicle-owner" },
        {
          key: "tqms-pending-veh",
          label: "TQMS Pending Vehicle",
          href: "/tqms-pending-vehicle-all",
        },
      ],
    });
  }

  if (
    roleCode !== "SHIPPER" &&
    roleCode !== "VEHICLE_OWNER" &&
    can("digital_contract:update")
  ) {
    topItems.push({
      key: "contract-group",
      label: "Contract",
      icon: <FileTextOutlined />,
      children: [
        { key: "digital-contract", label: "Digital Contract", href: "/digital-contract" },
        { key: "contracts-list", label: "Contracts", href: "/contract" },
      ],
    });
  }

  if (can("account_approval:list_all")) {
    topItems.push({
      key: "awaiting-account-approval",
      label: "Awaiting Account Approval",
      icon: <IssuesCloseOutlined />,
      href: "/awaiting-account-approval",
    });
  }

  if (isPlatformAdmin(profile) && can("account_deletion_request:list_all")) {
    topItems.push({
      key: "user-delete-requests",
      label: "User Deletion Request",
      icon: <UsergroupDeleteOutlined />,
      href: "/user-delete-request-report",
    });
  }

  if (roleCode === "VEHICLE_OWNER" && hasAnyPermission && can(["vehicle:list", "trip:list", "profile:update"])) {
    topItems.push({
      key: "virtual-checkpoint",
      label: "Virtual Checkpoint",
      icon: <EnvironmentOutlined />,
      href: "/virtual-checkpoint",
    });
  }

  if (can("refund_policy:list_all")) {
    topItems.push({
      key: "refund-request",
      label: "Refund Request",
      icon: <MoneyCollectOutlined />,
      href: "/refund-request",
    });
  }

  if (
    (hasAnyPermission && roleCode === "SHIPPER" && Boolean(profile.tripAccess)) ||
    (roleCode.startsWith("STAFF_") && can("shipment_tracking:list_all"))
  ) {
    topItems.push({
      key: "shipment-tracking",
      label: "Shipment Tracking",
      icon: <EnvironmentOutlined />,
      href: "/shipment-tracking",
    });
  }

  if (
    can("promotion_code:list_all") ||
    (isVehicleOwner(profile) && hasAnyPermission && can(["profile:update", "vehicle:list", "bid_request:list"]))
  ) {
    topItems.push({
      key: "promotions",
      label: "Promotions",
      icon: <DollarOutlined />,
      href: "/promotions",
    });
  }

  if (can(["tutorial_content:list_all", "promotion_content:list_all"])) {
    const contentChildren: MenuItemDef[] = [];
    if (can("tutorial_content:list_all")) {
      contentChildren.push({
        key: "tutorial-content",
        label: "Tutorial Content",
        href: "/tutorial-content",
      });
    }
    if (can("promotion_content:list_all")) {
      contentChildren.push({
        key: "promotional-content",
        label: "Promotional Content",
        href: "/promotional-content",
      });
    }
    if (contentChildren.length > 0) {
      topItems.push({
        key: "content-group",
        label: "Content",
        icon: <FileTextOutlined />,
        children: contentChildren,
      });
    }
  }

  const reportChildren: MenuItemDef[] = [];
  if (can("report:list_all")) {
    reportChildren.push(
      { key: "rep-owner", label: "Vehicle Owner Report", href: "/vehicle-owner-report" },
      { key: "rep-driver", label: "Driver Report", href: "/driver-report" },
      { key: "rep-vehicle", label: "Vehicle Report", href: "/vehicle-report" }
    );
  }
  if (
    roleCode === "VEHICLE_OWNER" &&
    hasAnyPermission &&
    can(["vehicle:list", "trip:list", "driver:list", "report:list_all", "profile:update"])
  ) {
    reportChildren.push(
      { key: "rep-expiry", label: "Expiry Report", href: "/expiry-report" },
      { key: "rep-veh-history", label: "Vehicle Log History", href: "/vehicle-history" },
      { key: "rep-gps", label: "GPS Report", href: "/GPS-report" },
      { key: "rep-trip", label: "Trip Report", href: "/trip-report" },
      { key: "rep-vo-driver", label: "Driver Reports", href: "/driver-reports" }
    );
  }
  if (can("report:list_all")) {
    reportChildren.push(
      {
        key: "rep-checklist",
        label: "Vehicle Checklist",
        href: "/vehicle-Checklist-report",
      },
      { key: "rep-user-log", label: "User Log Report", href: "/user-log-report" }
    );
  }
  if (
    can("shipment_tracking_report:list_all") ||
    (roleCode === "SHIPPER" && hasAnyPermission && can(["order:list", "trip:list", "profile:update"]))
  ) {
    reportChildren.push({
      key: "rep-ship-track",
      label: "Shipment Tracking Report",
      href: "/shipment-tracking-report",
    });
  }
  if (
    can("shipment_calendar_report:list_all") ||
    (roleCode === "SHIPPER" && hasAnyPermission && can(["order:list", "trip:list", "profile:update"]))
  ) {
    reportChildren.push({
      key: "rep-ship-cal",
      label: "Shipment Calendar Report",
      href: "/shipment-calender",
    });
  }
  if (
    can("shipment_dispatch_report:list_all") ||
    (roleCode === "SHIPPER" && hasAnyPermission && can(["order:list", "trip:list", "profile:update"]))
  ) {
    reportChildren.push({
      key: "rep-ship-dispatch",
      label: "Shipment Dispatch Report",
      href: "/shipment-dispatch",
    });
  }
  if (can("report:list_all")) {
    reportChildren.push({
      key: "rep-tqms-sync",
      label: "LODBOD TQMS Sync",
      href: "/server-logs-report",
    });
    if (isPlatformAdmin(profile)) {
      reportChildren.push({
        key: "rep-blocked",
        label: "Blocked User",
        href: "/blocked-user-report",
      });
    }
    reportChildren.push({
      key: "rep-payment",
      label: "Payment Report",
      href: "/payment-report",
    });
  }
  if (can("payment_commission:list_all")) {
    reportChildren.push({
      key: "rep-commission",
      label: "Payment Commission Report",
      href: "/payment-commission-report",
    });
  }
  if (
    roleCode === "VEHICLE_OWNER" &&
    hasAnyPermission &&
    can(["vehicle:list", "trip:list", "profile:update"])
  ) {
    reportChildren.push({
      key: "rep-points",
      label: "Point Transaction Report",
      href: "/point-report",
    });
  }

  if (reportChildren.length > 0) {
    topItems.push({
      key: "reports-group",
      label: "Reports",
      icon: <FileTextOutlined />,
      children: reportChildren,
    });
  }

  const bottomItems: MenuItemDef[] = [
    {
      key: "notifications",
      icon: <BellOutlined />,
      label: (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span>Notification</span>
          {unreadCount > 0 && (
            <Badge
              count={unreadCount}
              size="small"
              style={{ backgroundColor: color.DANGER }}
            />
          )}
        </span>
      ),
    },
  ];

  if (roleCode !== "SUPER_ADMIN") {
    bottomItems.push({
      key: "my-profile",
      label: "My Profile",
      icon: <UserOutlined />,
      href: "/user-profile",
    });
  }

  if (can("profile:update")) {
    bottomItems.push({
      key: "settings",
      label: "Settings",
      icon: <SettingOutlined />,
      href: "/settings?tab=password",
    });
  }

  return { topItems, bottomItems };
}

function toAntdItems(items: MenuItemDef[]): MenuProps["items"] {
  return items.map((item) => ({
    key: item.key,
    icon: item.icon,
    label: item.label,
    children: item.children ? toAntdItems(item.children) : undefined,
  }));
}

function buildHrefLookup(items: MenuItemDef[], map = new Map<string, string>()) {
  for (const item of items) {
    if (item.href) map.set(item.key, item.href);
    if (item.children) buildHrefLookup(item.children, map);
  }
  return map;
}

function findActiveKey(
  items: MenuItemDef[],
  pathname: string,
  parents: string[] = []
): { key: string; parents: string[] } | null {
  for (const item of items) {
    if (item.href) {
      const cleanHref = item.href.split("?")[0];
      if (cleanHref === pathname || (cleanHref !== "/" && pathname.startsWith(`${cleanHref}/`))) {
        return { key: item.key, parents };
      }
    }
    if (item.children) {
      const match = findActiveKey(item.children, pathname, [...parents, item.key]);
      if (match) return match;
    }
  }
  return null;
}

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

  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [userOpenKeys, setUserOpenKeys] = useState<string[] | null>(null);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    hydrateBootstrap(initialBootstrap);
  }, [initialBootstrap, hydrateBootstrap]);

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
    () => buildSidebarMenu(initialBootstrap, unreadNotifications),
    [initialBootstrap, unreadNotifications]
  );

  const allItems = useMemo(() => [...topItems, ...bottomItems], [topItems, bottomItems]);
  const hrefMap = useMemo(() => buildHrefLookup(allItems), [allItems]);

  const activeMatch = useMemo(
    () => findActiveKey(allItems, pathname) ?? { key: "dashboard", parents: [] },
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
      const res = await bffProxy<unknown>(
        "notification/v2",
        { query: { page: 1, limit: 20 } }
      );
      if (res.success && res.data) {
        const raw = res.data as Record<string, unknown>;
        const items = Array.isArray(res.data)
          ? res.data
          : Array.isArray(raw.items)
          ? raw.items
          : Array.isArray(raw.notifications)
          ? raw.notifications
          : Array.isArray(raw.data)
          ? raw.data
          : [];
        const normalized: NotificationDto[] = items.map((n: unknown, idx: number) => {
          const obj = (n && typeof n === "object" ? n : {}) as Record<string, unknown>;
          return {
            notificationId: Number(obj.notificationId ?? obj.notification_id ?? obj.id ?? idx + 1),
            title: String(obj.title ?? obj.subject ?? "Notification"),
            body: String(obj.body ?? obj.message ?? ""),
            type: (String(obj.type ?? "other").toLowerCase() as NotificationDto["type"]),
            isRead: Boolean(obj.isRead ?? obj.is_read ?? obj.seen ?? false),
            linkUrl: typeof (obj.linkUrl ?? obj.link_url) === "string" ? String(obj.linkUrl ?? obj.link_url) : undefined,
            createdAt: String(obj.createdAt ?? obj.created_at ?? new Date().toISOString()),
          };
        });
        const rawUnread = raw.unreadCount ?? raw.unread_count;
        setNotifications(
          normalized,
          typeof rawUnread === "number" && Number.isFinite(rawUnread) ? rawUnread : undefined
        );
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

  const user = initialBootstrap.userProfile.user;
  const displayName =
    user.company?.companyName ||
    [user.firstName, user.middleName, user.lastName].filter(Boolean).join(" ");
  const roleName = user.roles?.[0]?.roleName ?? "Member";

  const hideSidebarByRoute =
    pathname === "/additional-information" ||
    pathname === "/additional-information-vehicle-owner";
  const showSidebar = !slots.hideSidebar && !hideSidebarByRoute;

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
          padding: "20px 20px 12px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: `1px solid ${color.BORDER_GREY}`,
        }}
      >
        <div
          style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}
          onClick={() => router.push("/")}
        >
          <img
            src="/images/lodbodlogo.png"
            alt="LODBOD"
            style={{ width: collapsed && !isMobile ? 36 : 120, height: "auto", objectFit: "contain" }}
          />
        </div>
        {isMobile ? (
          <Button
            type="text"
            icon={<CloseOutlined />}
            onClick={() => setMobileDrawerOpen(false)}
            aria-label="Close navigation menu"
          />
        ) : (
          <Button
            type="text"
            icon={collapsed ? <MenuOutlined /> : <CloseOutlined />}
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
          />
        )}
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "8px 0" }}>
        <Menu
          mode="inline"
          selectedKeys={[activeMatch.key]}
          openKeys={effectiveOpenKeys}
          onOpenChange={(keys) => setUserOpenKeys(keys)}
          onClick={handleMenuClick}
          items={toAntdItems(topItems)}
          style={{
            borderInlineEnd: "none",
            fontSize: typography.fontSizes.sm,
            fontWeight: typography.fontWeights.semibold,
          }}
        />
      </div>

      <div style={{ borderTop: `1px solid ${color.BORDER_GREY}`, paddingTop: 6 }}>
        <Menu
          mode="inline"
          selectedKeys={[activeMatch.key]}
          onClick={handleMenuClick}
          items={toAntdItems(bottomItems)}
          style={{
            borderInlineEnd: "none",
            fontSize: typography.fontSizes.sm,
            fontWeight: typography.fontWeights.semibold,
          }}
        />
        <div
          style={{
            borderTop: `1px solid ${color.HR_GREY}`,
            padding: "12px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          {(!collapsed || isMobile) && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <Avatar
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
                <div style={{ fontSize: 11, fontWeight: 700, color: color.PRIMARY }}>
                  {roleName}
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
            width={290}
            collapsedWidth={80}
            style={{
              backgroundColor: color.WHITE,
              borderRight: `1px solid ${color.BORDER_GREY}`,
              position: "sticky",
              top: 0,
              height: "100vh",
              overflow: "hidden",
              zIndex: 10,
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
            width={300}
            styles={{ body: { padding: 0 } }}
          >
            {sidebarContent}
          </Drawer>
        )}

        <Layout style={{ flex: 1, background: color.LIGHT }}>
          {showSidebar && isMobile && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "12px 16px",
                background: color.WHITE,
                borderBottom: `1px solid ${color.BORDER_GREY}`,
              }}
            >
              <Space>
                <Button
                  type="text"
                  icon={<MenuOutlined />}
                  onClick={() => setMobileDrawerOpen(true)}
                  aria-label="Open menu"
                />
                <img src="/images/lodbodlogo.png" alt="LODBOD" style={{ width: 96 }} />
              </Space>
              <Badge count={unreadNotifications} size="small">
                <Button
                  type="text"
                  icon={<BellOutlined />}
                  onClick={() => void openNotificationsDrawer()}
                  aria-label="Open notifications"
                />
              </Badge>
            </div>
          )}

          <Content
            id="main-content"
            style={{
              padding: "20px 24px",
              flex: 1,
              minWidth: 0,
            }}
          >
            {children}
          </Content>
        </Layout>
      </Layout>

      <Drawer
        placement="right"
        title={
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>Notifications</span>
            <Button type="link" size="small" onClick={() => void handleMarkAllSeen()}>
              Mark all read
            </Button>
          </div>
        }
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        width={isMobile ? "100%" : 420}
      >
        <List
          loading={loadingNotifications}
          dataSource={notifications}
          locale={{ emptyText: "No notifications yet" }}
          renderItem={(item) => (
            <List.Item
              onClick={() => void handleMarkSeen(item.notificationId, item.linkUrl)}
              style={{
                cursor: "pointer",
                backgroundColor: item.isRead ? "transparent" : "#FFF7F3",
                padding: "12px",
                borderRadius: 8,
                marginBottom: 8,
              }}
            >
              <List.Item.Meta
                title={
                  <Space>
                    <Typography.Text strong={!item.isRead}>{item.title}</Typography.Text>
                    {!item.isRead && <Tag color="orange">New</Tag>}
                  </Space>
                }
                description={
                  <div>
                    <div style={{ color: color.TEXT, fontSize: 13 }}>{item.body}</div>
                    <div style={{ color: color.LIGHT_GRAY, fontSize: 11, marginTop: 4 }}>
                      {new Date(item.createdAt).toLocaleString()}
                    </div>
                  </div>
                }
              />
            </List.Item>
          )}
        />
      </Drawer>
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
