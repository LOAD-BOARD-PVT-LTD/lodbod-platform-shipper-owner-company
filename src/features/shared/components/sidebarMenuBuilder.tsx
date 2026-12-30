"use client";

import React from "react";
import {
  BarChartOutlined,
  BellOutlined,
  CarOutlined,
  CheckCircleOutlined,
  CompassOutlined,
  CreditCardOutlined,
  DollarOutlined,
  EnvironmentOutlined,
  FileTextOutlined,
  IssuesCloseOutlined,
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
import { Badge } from "antd";
import type { MenuProps } from "antd";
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
import { color } from "@/core/theme/tokens";

export interface MenuItemDef {
  key: string;
  label: React.ReactNode;
  textLabel: string;
  icon?: React.ReactNode;
  href?: string;
  children?: MenuItemDef[];
}

export function buildSidebarMenu(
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

  if (
    can([
      "device_location:list",
      "device_location:list_all",
      "order:list",
      "order:list_all",
      "bid_request:list",
      "bid_request:list_all",
    ])
  ) {
    topItems.push({
      key: "map-intelligence",
      label: "Map Intelligence",
      textLabel: "Map Intelligence",
      icon: <CompassOutlined />,
      href: "/map-intelligence",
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

export function toAntdItems(items: MenuItemDef[]): MenuProps["items"] {
  return items.map((item) => ({
    key: item.key,
    icon: item.icon,
    label: item.label,
    children: item.children ? toAntdItems(item.children) : undefined,
  }));
}

export function buildHrefLookup(items: MenuItemDef[], map = new Map<string, string>()) {
  for (const item of items) {
    if (item.href) map.set(item.key, item.href);
    if (item.children) buildHrefLookup(item.children, map);
  }
  return map;
}

export function findActiveKey(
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

