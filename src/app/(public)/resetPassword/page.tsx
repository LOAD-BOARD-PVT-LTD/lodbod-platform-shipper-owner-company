import React, { Suspense } from "react";
import ResetPasswordView from "@/features/auth/components/ResetPasswordView";

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", background: "#fff" }} />}>
      <ResetPasswordView />
    </Suspense>
  );
}
