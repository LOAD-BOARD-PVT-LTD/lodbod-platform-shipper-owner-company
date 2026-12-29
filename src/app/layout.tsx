import React, { Suspense } from "react";
import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import ThemeRegistry from "@/core/theme/ThemeRegistry";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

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
    <html lang="en" className={`${plusJakarta.variable} ${inter.variable}`}>
      <body>
        <Suspense fallback={<div style={{ minHeight: "100vh", background: "#F8FAFC" }} />}>
          <ThemeRegistry>{children}</ThemeRegistry>
        </Suspense>
      </body>
    </html>
  );
}
