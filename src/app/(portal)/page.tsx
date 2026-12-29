import React, { Suspense } from "react";
import { Skeleton } from "antd";
import { redirect } from "next/navigation";
import { loadFastBootstrapData } from "@/core/auth/loadBootstrap";
import DashboardFeature from "@/features/dashboard/components/DashboardFeature";

async function DashboardBoundary() {
  const bootstrap = await loadFastBootstrapData();

  if (!bootstrap) {
    redirect("/login");
  }

  return (
    <DashboardFeature
      initialBootstrap={bootstrap}
      initialDashboard={null}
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
