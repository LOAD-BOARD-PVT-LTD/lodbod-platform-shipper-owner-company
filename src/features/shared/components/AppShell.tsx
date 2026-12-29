"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BarChartOutlined,
  BellOutlined,
  CarOutlined,
  CheckCircleOutlined,
  CloseOutlined,
  CompassOutlined,
  CreditCardOutlined,
  DollarOutlined,
  DownOutlined,
  EnvironmentOutlined,
  FileTextOutlined,
  IssuesCloseOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuOutlined,
  MenuUnfoldOutlined,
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
  Dropdown,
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
import { color, elevation, typography } from "@/core/theme/tokens";
import { bffFetch, bffProxy, registerUnauthorizedHandler } from "@/features/shared/utils/bffClient";
import { PortalGateProvider, usePortalGates } from "./PortalGateContext";

const { Sider, Content } = Layout;

interface MenuItemDef {
  key: string;
  label: React.ReactNode;
  textLabel: string;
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
      textLabel: roleCode === "VEHICLE_OWNER" ? "Created" : "All Trips",
      href: "/trip",
    },
    {
      key: "trip-completed",
      label: "Completed",
      textLabel: "Completed",
      href: "/completed-trip",
    },
  ];
  if (isVehicleOwner(profile)) {
    tripItems.push({
      key: "trip-schedule",
      label: "Schedule Trip",
      textLabel: "Schedule Trip",
      href: "/trip-schedule",
    });
  }

  const topItems: MenuItemDef[] = [
    {
      key: "dashboard",
      label: "Dashboards",
      textLabel: "Dashboards",
      icon: <BarChartOutlined />,
      href: "/",
    },
  ];

  if (can(["bid_request:list_all", "bid_request:list"])) {
    const bidsLabel = roleCode === "VEHICLE_OWNER" ? "Bids" : "Requests and Bids";
    topItems.push({
      key: "orders-bids",
      label: bidsLabel,
      textLabel: bidsLabel,
      icon: <CreditCardOutlined />,
      href: "/orders",
    });
  }

  if (can(["order:list", "order:list_all"])) {
    topItems.push({
      key: "orders-list",
      label: "Orders",
      textLabel: "Orders",
      icon: <SolutionOutlined />,
      href: "/order",
    });
  }

  if (can("vehicle_owner:list_all")) {
    topItems.push({
      key: "vehicle-owner",
      label: "Vehicle Owner",
      textLabel: "Vehicle Owner",
      icon: <CarOutlined />,
      href: "/vehicle-owner",
    });
  }

  if (can("vehicle_shift:list_all")) {
    topItems.push({
      key: "vehicle-shift-requests",
      label: "Vehicle Shift Requests",
      textLabel: "Vehicle Shift Requests",
      icon: <SyncOutlined />,
      href: "/vehicle-shift-requests",
    });
  }

  if (can("re_bid:list_all")) {
    topItems.push({
      key: "cancelled-bids",
      label: "Canceled Bids",
      textLabel: "Canceled Bids",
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
      textLabel: "Trip",
      icon: <EnvironmentOutlined />,
      children: tripItems,
    });
  }

  if (can("shipper:list_all")) {
    topItems.push({
      key: "shipper",
      label: "Shipper",
      textLabel: "Shipper",
      icon: <ShopOutlined />,
      href: "/shipper",
    });
  }

  if (can("user:list_all")) {
    const usersLabel = isShipper(profile) || isStaff(profile) ? "Staff" : "Users";
    topItems.push({
      key: "users",
      label: usersLabel,
      textLabel: usersLabel,
      icon: <TeamOutlined />,
      href: "/users",
    });
  }

  if (can(["driver:list", "driver:list_all"])) {
    topItems.push({
      key: "drivers",
      label: "Drivers",
      textLabel: "Drivers",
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
      textLabel: "Live Tracking",
      icon: <EnvironmentOutlined />,
      href: "/live-tracking",
    });
  }

  if (can("role:list_all")) {
    topItems.push({
      key: "roles",
      label: "Roles and Permissions",
      textLabel: "Roles and Permissions",
      icon: <SafetyCertificateOutlined />,
      href: "/roles",
    });
  }

  if (can("customize_notification:detail")) {
    topItems.push({
      key: "custom-notifications",
      label: "Customized Notification",
      textLabel: "Customized Notification",
      icon: <NotificationOutlined />,
      children: [
        {
          key: "custom-notif-shipper",
          label: "Shipper",
          textLabel: "Shipper",
          href: "/customized-notifications-shipper",
        },
        {
          key: "custom-notif-owner",
          label: "Vehicle Owner",
          textLabel: "Vehicle Owner",
          href: "/customized-notifications-vehicle-owner",
        },
        {
          key: "custom-notif-driver",
          label: "Driver",
          textLabel: "Driver",
          href: "/customized-notifications-driver",
        },
      ],
    });
  }

  if (can("subscription_table:list_all")) {
    topItems.push({
      key: "subscriptions",
      label: "Subscriptions",
      textLabel: "Subscriptions",
      icon: <CreditCardOutlined />,
      href: "/subscriptions",
    });
  }

  if (can("vehicle:list") && roleCode === "VEHICLE_OWNER") {
    topItems.push({
      key: "owner-vehicles",
      label: "Vehicle",
      textLabel: "Vehicle",
      icon: <CarOutlined />,
      children: [
        { key: "owner-veh-list", label: "Vehicle", textLabel: "Vehicle", href: "/vehicle" },
        { key: "owner-veh-pending", label: "Pending", textLabel: "Pending", href: "/pending-vehicle" },
        { key: "owner-veh-approval", label: "Approval", textLabel: "Approval", href: "/approval" },
        {
          key: "owner-veh-edit-req",
          label: "Edit Requested",
          textLabel: "Edit Requested",
          href: "/edit-requested-vehicle",
        },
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
      adminVehChildren.push({
        key: "admin-veh-list",
        label: "Vehicle",
        textLabel: "Vehicle",
        href: "/vehicle",
      });
    }
    if (can("vehicle_category:list_all")) {
      adminVehChildren.push({
        key: "admin-veh-cat",
        label: "Vehicle Category",
        textLabel: "Vehicle Category",
        href: "/vehicle-category",
      });
    }
    if (can("vehicle_type:list_all")) {
      adminVehChildren.push({
        key: "admin-veh-type",
        label: "Vehicle Type",
        textLabel: "Vehicle Type",
        href: "/vehicle-type",
      });
    }
    if (can("tqms:list_all")) {
      adminVehChildren.push(
        {
          key: "admin-veh-awaiting",
          label: "Awaiting Approval Vehicle",
          textLabel: "Awaiting Approval Vehicle",
          href: "/awaiting-approval-vehicle",
        },
        {
          key: "admin-veh-edit-req",
          label: "Edit Request Vehicle",
          textLabel: "Edit Request Vehicle",
          href: "/edit-requested-vehicle",
        },
        {
          key: "admin-veh-rejected",
          label: "Rejected Vehicle",
          textLabel: "Rejected Vehicle",
          href: "/rejected-vehicle",
        }
      );
    }
    if (adminVehChildren.length > 0) {
      topItems.push({
        key: "admin-vehicles",
        label: "Vehicles",
        textLabel: "Vehicles",
        icon: <CarOutlined />,
        children: adminVehChildren,
      });
    }
  }

  if (can("vehicle:list_all") && can("tqms:list_all")) {
    topItems.push({
      key: "pending-verification",
      label: "Pending Verification",
      textLabel: "Pending Verification",
      icon: <CheckCircleOutlined />,
      children: [
        {
          key: "tqms-owner",
          label: "Vehicle Owner",
          textLabel: "Vehicle Owner",
          href: "/tqms-vehicle-owner",
        },
        {
          key: "tqms-pending-veh",
          label: "TQMS Pending Vehicle",
          textLabel: "TQMS Pending Vehicle",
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
      textLabel: "Contract",
      icon: <FileTextOutlined />,
      children: [
        {
          key: "digital-contract",
          label: "Digital Contract",
          textLabel: "Digital Contract",
          href: "/digital-contract",
        },
        {
          key: "fixed-vehicle-contract",
          label: "Fixed Vehicle Contract",
          textLabel: "Fixed Vehicle Contract",
          href: "/fixed-vehicle-contract",
        },
        {
          key: "variable-vehicle-contract",
          label: "Variable Vehicle Contract",
          textLabel: "Variable Vehicle Contract",
          href: "/variable-vehicle-contract",
        },
        {
          key: "contracts-list",
          label: "Contracts",
          textLabel: "Contracts",
          href: "/contract",
        },
      ],
    });
  }

  if (can("account_approval:list_all")) {
    topItems.push({
      key: "awaiting-account-approval",
      label: "Awaiting Account Approval",
      textLabel: "Awaiting Account Approval",
      icon: <IssuesCloseOutlined />,
      href: "/awaiting-account-approval",
    });
  }

  if (isPlatformAdmin(profile) && can("account_deletion_request:list_all")) {
    topItems.push({
      key: "user-delete-requests",
      label: "User Deletion Request",
      textLabel: "User Deletion Request",
      icon: <UsergroupDeleteOutlined />,
      href: "/user-delete-request-report",
    });
  }

  if (roleCode === "VEHICLE_OWNER" && hasAnyPermission && can(["vehicle:list", "trip:list", "profile:update"])) {
    topItems.push({
      key: "virtual-checkpoint",
      label: "Virtual Checkpoint",
      textLabel: "Virtual Checkpoint",
      icon: <EnvironmentOutlined />,
      href: "/virtual-checkpoint",
    });
  }

  if (can("refund_policy:list_all")) {
    topItems.push({
      key: "refund-request",
      label: "Refund Request",
      textLabel: "Refund Request",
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
      textLabel: "Shipment Tracking",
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
      textLabel: "Promotions",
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
        textLabel: "Tutorial Content",
        href: "/tutorial-content",
      });
    }
    if (can("promotion_content:list_all")) {
      contentChildren.push({
        key: "promotional-content",
        label: "Promotional Content",
        textLabel: "Promotional Content",
        href: "/promotional-content",
      });
    }
    if (contentChildren.length > 0) {
      topItems.push({
        key: "content-group",
        label: "Content",
        textLabel: "Content",
        icon: <FileTextOutlined />,
        children: contentChildren,
      });
    }
  }

  if (
    roleCode !== "SHIPPER" &&
    roleCode !== "VEHICLE_OWNER" &&
    !roleCode.startsWith("STAFF_") &&
    can(["device_location:list_all", "report:list_all"])
  ) {
    topItems.push({
      key: "gps-device-group",
      label: "GPS Device",
      textLabel: "GPS Device",
      icon: <CompassOutlined />,
      children: [
        {
          key: "gps-device-report",
          label: "GPS Device Report",
          textLabel: "GPS Device Report",
          href: "/gps-device-report",
        },
        {
          key: "gps-summary-report",
          label: "Summary Report",
          textLabel: "Summary Report",
          href: "/gps-summary-report",
        },
        {
          key: "gps-overspeed-report",
          label: "Overspeed Report",
          textLabel: "Overspeed Report",
          href: "/gps-overspeed-report",
        },
      ],
    });
  }

  const reportChildren: MenuItemDef[] = [];
  if (can("report:list_all")) {
    reportChildren.push(
      {
        key: "rep-owner",
        label: "Vehicle Owner Report",
        textLabel: "Vehicle Owner Report",
        href: "/vehicle-owner-report",
      },
      {
        key: "rep-driver",
        label: "Driver Report",
        textLabel: "Driver Report",
        href: "/driver-report",
      },
      {
        key: "rep-vehicle",
        label: "Vehicle Report",
        textLabel: "Vehicle Report",
        href: "/vehicle-report",
      }
    );
  }
  if (
    roleCode === "VEHICLE_OWNER" &&
    hasAnyPermission &&
    can(["vehicle:list", "trip:list", "driver:list", "report:list_all", "profile:update"])
  ) {
    reportChildren.push(
      {
        key: "rep-expiry",
        label: "Expiry Report",
        textLabel: "Expiry Report",
        href: "/expiry-report",
      },
      {
        key: "rep-veh-history",
        label: "Vehicle Log History",
        textLabel: "Vehicle Log History",
        href: "/vehicle-history",
      },
      {
        key: "rep-gps",
        label: "GPS Report",
        textLabel: "GPS Report",
        href: "/GPS-report",
      },
      {
        key: "rep-trip",
        label: "Trip Report",
        textLabel: "Trip Report",
        href: "/trip-report",
      },
      {
        key: "rep-vo-driver",
        label: "Driver Report",
        textLabel: "Driver Report",
        href: "/driver-reports",
      }
    );
  }
  if (can("report:list_all")) {
    reportChildren.push(
      {
        key: "rep-checklist",
        label: "Vehicle Checklist",
        textLabel: "Vehicle Checklist",
        href: "/vehicle-Checklist-report",
      },
      {
        key: "rep-user-log",
        label: "User Log Report",
        textLabel: "User Log Report",
        href: "/user-log-report",
      }
    );
  }
  if (
    can("shipment_tracking_report:list_all") ||
    (roleCode === "SHIPPER" && hasAnyPermission && can(["order:list", "trip:list", "profile:update"]))
  ) {
    reportChildren.push({
      key: "rep-ship-track",
      label: "Shipment Tracking Report",
      textLabel: "Shipment Tracking Report",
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
      textLabel: "Shipment Calendar Report",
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
      textLabel: "Shipment Dispatch Report",
      href: "/shipment-dispatch",
    });
  }
  if (can("report:list_all")) {
    reportChildren.push({
      key: "rep-tqms-sync",
      label: "LODBOD TQMS Sync",
      textLabel: "LODBOD TQMS Sync",
      href: "/server-logs-report",
    });
    if (isPlatformAdmin(profile)) {
      reportChildren.push({
        key: "rep-blocked",
        label: "Blocked User",
        textLabel: "Blocked User",
        href: "/blocked-user-report",
      });
    }
    reportChildren.push({
      key: "rep-payment",
      label: "Payment Report",
      textLabel: "Payment Report",
      href: "/payment-report",
    });
  }
  if (can("payment_commission:list_all")) {
    reportChildren.push({
      key: "rep-commission",
      label: "Payment Commission Report",
      textLabel: "Payment Commission Report",
      href: "/payment-commission-report",
    });
  }
  if (can(["audit_report:list_all", "report:list_all"]) && roleCode !== "VEHICLE_OWNER" && roleCode !== "SHIPPER" && !roleCode.startsWith("STAFF_")) {
    reportChildren.push({
      key: "rep-audit",
      label: "Audit Report",
      textLabel: "Audit Report",
      href: "/audit-log-report",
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
      textLabel: "Point Transaction Report",
      href: "/point-report",
    });
  }

  if (reportChildren.length > 0) {
    topItems.push({
      key: "reports-group",
      label: "Reports",
      textLabel: "Reports",
      icon: <FileTextOutlined />,
      children: reportChildren,
    });
  }

  const bottomItems: MenuItemDef[] = [
    {
      key: "notifications",
      icon: <BellOutlined />,
      textLabel: "Notification",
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
      textLabel: "My Profile",
      icon: <UserOutlined />,
      href: "/user-profile",
    });
  }

  if (can("profile:update")) {
    bottomItems.push({
      key: "settings",
      label: "Settings",
      textLabel: "Settings",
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
): { key: string; parents: string[]; label: string } | null {
  for (const item of items) {
    if (item.href) {
      const cleanHref = item.href.split("?")[0];
      if (cleanHref === pathname || (cleanHref !== "/" && pathname.startsWith(`${cleanHref}/`))) {
        return { key: item.key, parents, label: item.textLabel };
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
            linkUrl:
              typeof (obj.linkUrl ?? obj.link_url) === "string"
                ? String(obj.linkUrl ?? obj.link_url)
                : undefined,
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
        <div
          style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}
          onClick={() => {
            setMobileDrawerOpen(false);
            router.push("/");
          }}
        >
          <img
            src="/images/lodbodlogo.png"
            alt="LODBOD"
            style={{ width: collapsed && !isMobile ? 34 : 114, height: "auto", objectFit: "contain" }}
          />
        </div>
        {isMobile && (
          <Button
            type="text"
            icon={<CloseOutlined />}
            onClick={() => setMobileDrawerOpen(false)}
            aria-label="Close navigation menu"
          />
        )}
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "10px 0" }}>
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
      </div>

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
                    <img src="/images/lodbodlogo.png" alt="LODBOD" style={{ width: 92 }} />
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
                backgroundColor: item.isRead ? "transparent" : color.PRIMARY_SOFT,
                padding: "12px",
                borderRadius: 8,
                marginBottom: 8,
                border: `1px solid ${item.isRead ? "transparent" : "rgba(243, 120, 71, 0.2)"}`,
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
