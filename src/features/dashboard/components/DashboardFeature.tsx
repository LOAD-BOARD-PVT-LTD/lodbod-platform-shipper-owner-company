"use client";

import React, { useEffect, useState } from "react";
import { Alert, Button, Empty, Result, Skeleton } from "antd";
import Link from "next/link";
import { getPrimaryRoleCode } from "@/core/auth/rbac";
import type { BootstrapPayload } from "@/core/contracts/auth";
import type { DashboardSummaryDto } from "@/core/contracts/domain";
import { bffFetch } from "@/features/shared/utils/bffClient";
import PlatformAdminDashboard from "./PlatformAdminDashboard";
import PortalGatesRegistrar from "./PortalGatesRegistrar";
import ShipperDashboard from "./ShipperDashboard";
import StaffDashboard from "./StaffDashboard";
import VehicleOwnerDashboard from "./VehicleOwnerDashboard";

export interface DashboardFeatureProps {
  initialBootstrap: BootstrapPayload;
  initialDashboard?: DashboardSummaryDto | null;
}

export function DashboardFeature({
  initialBootstrap,
  initialDashboard = null,
}: DashboardFeatureProps) {
  const roles = initialBootstrap.userProfile.user.roles ?? [];
  const roleCode = getPrimaryRoleCode(initialBootstrap.userProfile);
  const hasAssignedRole =
    roles.length > 0 && Boolean(roleCode) && roleCode !== "UNASSIGNED";

  const [fetchedState, setFetchedState] = useState<{
    data: DashboardSummaryDto | null;
    done: boolean;
  }>({ data: null, done: false });

  useEffect(() => {
    if (initialDashboard || !hasAssignedRole) {
      return;
    }
    let cancelled = false;
    void bffFetch<DashboardSummaryDto>("dashboard")
      .then((res) => {
        if (cancelled) return;
        setFetchedState({
          data: res.success && res.data ? res.data : null,
          done: true,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setFetchedState({ data: null, done: true });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initialDashboard, hasAssignedRole]);

  const dashboard = initialDashboard ?? fetchedState.data;
  const loading = !initialDashboard && hasAssignedRole && !fetchedState.done;

  if (!hasAssignedRole) {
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

  if (loading) {
    return (
      <>
        <PortalGatesRegistrar userProfile={initialBootstrap.userProfile} />
        <Skeleton active paragraph={{ rows: 10 }} />
      </>
    );
  }

  if (!dashboard) {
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
        <ShipperDashboard bootstrap={initialBootstrap} summary={dashboard} />
      ) : roleCode === "VEHICLE_OWNER" ? (
        <VehicleOwnerDashboard bootstrap={initialBootstrap} summary={dashboard} />
      ) : roleCode!.startsWith("STAFF_") ? (
        <StaffDashboard bootstrap={initialBootstrap} summary={dashboard} />
      ) : (
        <PlatformAdminDashboard bootstrap={initialBootstrap} summary={dashboard} />
      )}
    </>
  );
}

export default DashboardFeature;
