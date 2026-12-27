import React, { Suspense } from "react";
import SetPasswordView from "@/features/auth/components/SetPasswordView";

export default function SetPasswordPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", background: "#fff" }} />}>
      <SetPasswordView />
    </Suspense>
  );
}
