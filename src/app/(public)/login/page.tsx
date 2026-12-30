import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import LoginView from "@/features/auth/components/LoginView";

async function LoginBoundary() {
  await connection();
  const ctx = await getAuthenticatedBffContext();
  if (ctx) {
    redirect("/");
  }

  return <LoginView />;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", background: "#fff" }} />}>
      <LoginBoundary />
    </Suspense>
  );
}
