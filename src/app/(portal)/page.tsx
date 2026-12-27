import React, { Suspense } from "react";
import { Skeleton } from "antd";
import { redirect } from "next/navigation";
import { loadBootstrapData } from "@/core/auth/loadBootstrap";
import { loadDashboardData } from "@/core/auth/loadDashboard";
import DashboardFeature from "@/features/dashboard/components/DashboardFeature";

async function DashboardBoundary() {
  const [bootstrap, dashboard] = await Promise.all([
    loadBootstrapData(),
    loadDashboardData(),
  ]);

  if (!bootstrap) {
    redirect("/login");
  }

  return (
    <DashboardFeature
      initialBootstrap={bootstrap}
      initialDashboard={dashboard}
    />
  );
}

export default function PortalHomePage() {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 10 }} />}>
      <DashboardBoundary />
    </Suspense>
  );
}
