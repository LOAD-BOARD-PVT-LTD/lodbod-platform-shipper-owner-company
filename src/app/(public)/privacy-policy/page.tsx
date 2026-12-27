import React from "react";
import Link from "next/link";
import { color } from "@/core/theme/tokens";
import PrivacyPolicyView from "@/features/shared/components/PrivacyPolicyView";

export default function PrivacyPolicyPage() {
  return (
    <div style={{ minHeight: "100vh", backgroundColor: color.LIGHT, padding: "24px 16px" }}>
      <div
        style={{
          maxWidth: 960,
          margin: "0 auto 16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Link href="/login" style={{ display: "inline-flex", alignItems: "center" }}>
          <img
            src="/images/lodbodlogo.png"
            alt="LODBOD"
            style={{ width: 120, height: "auto", objectFit: "contain" }}
          />
        </Link>
        <Link
          href="/login"
          style={{
            color: color.PRIMARY,
            fontWeight: 600,
            fontSize: 14,
            textDecoration: "none",
          }}
        >
          Back to Login
        </Link>
      </div>
      <PrivacyPolicyView />
    </div>
  );
}
