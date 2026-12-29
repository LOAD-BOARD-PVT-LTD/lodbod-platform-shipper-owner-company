import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { loadFastBootstrapData } from "@/core/auth/loadBootstrap";
import AppShell from "@/features/shared/components/AppShell";
import PortalLoading from "./loading";

async function PortalSessionBoundary({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();
  const bootstrap = await loadFastBootstrapData();
  if (!bootstrap) {
    redirect("/api/bff/auth/logout?next=/login");
  }

  return <AppShell initialBootstrap={bootstrap}>{children}</AppShell>;
}

export default function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<PortalLoading />}>
      <PortalSessionBoundary>{children}</PortalSessionBoundary>
    </Suspense>
  );
}
