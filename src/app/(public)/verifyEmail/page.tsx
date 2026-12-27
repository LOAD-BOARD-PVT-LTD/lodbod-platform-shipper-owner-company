import React, { Suspense } from "react";
import VerifyOtpView from "@/features/auth/components/VerifyOtpView";

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", background: "#fff" }} />}>
      <VerifyOtpView mode="email" />
    </Suspense>
  );
}
