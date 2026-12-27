"use client";

import React from "react";
import { Alert, Button, Empty, Result } from "antd";
import Link from "next/link";
import { getPrimaryRoleCode } from "@/core/auth/rbac";
import type { BootstrapPayload } from "@/core/contracts/auth";
import type { DashboardSummaryDto } from "@/core/contracts/domain";
import PlatformAdminDashboard from "./PlatformAdminDashboard";
import PortalGatesRegistrar from "./PortalGatesRegistrar";
import ShipperDashboard from "./ShipperDashboard";
import StaffDashboard from "./StaffDashboard";
import VehicleOwnerDashboard from "./VehicleOwnerDashboard";

export interface DashboardFeatureProps {
  initialBootstrap: BootstrapPayload;
  initialDashboard: DashboardSummaryDto | null;
}

export function DashboardFeature({
  initialBootstrap,
  initialDashboard,
}: DashboardFeatureProps) {
  const roles = initialBootstrap.userProfile.user.roles ?? [];
  const roleCode = getPrimaryRoleCode(initialBootstrap.userProfile);

  if (roles.length === 0 || !roleCode || roleCode === "UNASSIGNED") {
    return (
      <>
        <PortalGatesRegistrar userProfile={initialBootstrap.userProfile} />
        <Result
          status="warning"
          title="No Role Assigned"
          subTitle="Your account does not currently have an assigned portal role. Please contact LODBOD support to activate your role permissions."
          extra={
            <Link href="/user-profile">
              <Button type="primary">View Profile</Button>
            </Link>
          }
        >
          <Alert
            type="info"
            showIcon
            message="Support Contact"
            description="Email support@lodbod.com or call +977 9766388646 for immediate role assignment assistance."
          />
        </Result>
      </>
    );
  }

  if (!initialDashboard) {
    return (
      <>
        <PortalGatesRegistrar userProfile={initialBootstrap.userProfile} />
        <Empty description="Dashboard summary is currently unavailable." />
      </>
    );
  }

  return (
    <>
      <PortalGatesRegistrar userProfile={initialBootstrap.userProfile} />
      {roleCode === "SHIPPER" ? (
        <ShipperDashboard bootstrap={initialBootstrap} summary={initialDashboard} />
      ) : roleCode === "VEHICLE_OWNER" ? (
        <VehicleOwnerDashboard bootstrap={initialBootstrap} summary={initialDashboard} />
      ) : roleCode.startsWith("STAFF_") ? (
        <StaffDashboard bootstrap={initialBootstrap} summary={initialDashboard} />
      ) : (
        <PlatformAdminDashboard bootstrap={initialBootstrap} summary={initialDashboard} />
      )}
    </>
  );
}

export default DashboardFeature;
