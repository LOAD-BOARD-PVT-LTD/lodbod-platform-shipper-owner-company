import React from "react";
import Link from "next/link";
import { color } from "@/core/theme/tokens";
import PrivacyPolicyView from "@/features/shared/components/PrivacyPolicyView";

export default function PrivacyPolicyPage() {
  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#F8FAFC", padding: "24px 16px 48px" }}>
      <header
        style={{
          maxWidth: 960,
          margin: "0 auto 20px",
          padding: "14px 20px",
          backgroundColor: color.WHITE,
          borderRadius: 12,
          border: "1px solid #EAECF0",
          boxShadow: "0 1px 2px rgba(16, 24, 40, 0.04)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <Link href="/login" style={{ display: "inline-flex", alignItems: "center" }}>
          <img
            src="/images/lodbodlogo.png"
            alt="LODBOD"
            style={{ width: 120, height: "auto", objectFit: "contain" }}
          />
        </Link>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <Link
            href="/register"
            style={{
              color: color.TEXT,
              fontWeight: 500,
              fontSize: 14,
              textDecoration: "none",
            }}
          >
            Register
          </Link>
          <Link
            href="/login"
            style={{
              color: color.WHITE,
              backgroundColor: color.PRIMARY,
              padding: "8px 16px",
              borderRadius: 8,
              fontWeight: 600,
              fontSize: 14,
              textDecoration: "none",
            }}
          >
            Back to Login
          </Link>
        </div>
      </header>
      <div
        style={{
          maxWidth: 960,
          margin: "0 auto",
          borderRadius: 12,
          border: "1px solid #EAECF0",
          boxShadow: "0 1px 3px rgba(16, 24, 40, 0.06)",
          overflow: "hidden",
        }}
      >
        <PrivacyPolicyView />
      </div>
    </div>
  );
}
