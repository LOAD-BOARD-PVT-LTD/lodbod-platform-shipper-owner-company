import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getActiveBackendDriver } from "@/core/adapters/factory";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import RegisterView from "@/features/auth/components/RegisterView";

async function RegisterBoundary() {
  await connection();
  const ctx = await getAuthenticatedBffContext();
  if (ctx) {
    redirect("/");
  }

  // Evaluate driver at request time so build never freezes BACKEND_DRIVER
  void getActiveBackendDriver();
  return <RegisterView />;
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", background: "#fff" }} />}>
      <RegisterBoundary />
    </Suspense>
  );
}
