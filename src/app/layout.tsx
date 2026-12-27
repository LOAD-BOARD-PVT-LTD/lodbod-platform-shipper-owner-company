import React, { Suspense } from "react";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import ThemeRegistry from "@/core/theme/ThemeRegistry";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LODBOD | Freight & Fleet Marketplace",
  description: "Load Board Private Limited — Digital Freight Marketplace, Dispatch & GPS Fleet Tracking",
  icons: {
    icon: "/faviconlodbod.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <Suspense fallback={<div style={{ minHeight: "100vh", background: "#f7f8f9" }} />}>
          <ThemeRegistry>{children}</ThemeRegistry>
        </Suspense>
      </body>
    </html>
  );
}
