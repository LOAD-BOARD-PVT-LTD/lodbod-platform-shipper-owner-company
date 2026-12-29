"use client";

import React from "react";
import { Carousel, Col, Row, Typography } from "antd";
import Link from "next/link";
import { color } from "@/core/theme/tokens";

export interface AuthSplitLayoutProps {
  children: React.ReactNode;
  maxWidth?: number;
}

const SLIDES = [
  {
    image: "/images/Frame.png",
    badge: "Digital Freight Marketplace",
    title: "Welcome to LODBOD",
    content:
      "LODBOD is a transportation management system designed to streamline the process of connecting shippers with vehicle owners.",
  },
  {
    image: "/images/OBJECTS.png",
    badge: "Live Telemetry & Dispatch",
    title: "Real-Time Dispatch & GPS Tracking",
    content:
      "Create freight requests, receive competitive fleet bids, and track active shipments across Nepal with live GPS telemetry.",
  },
];

export function AuthSplitLayout({ children, maxWidth = 460 }: AuthSplitLayoutProps) {
  return (
    <Row
      style={{
        minHeight: "100vh",
        width: "100%",
        backgroundColor: "#F8FAFC",
      }}
    >
      <Col
        xs={{ span: 24, order: 2 }}
        md={{ span: 12, order: 1 }}
        style={{
          display: "flex",
          flexDirection: "column",
          minHeight: "100vh",
          backgroundColor: "#F8FAFC",
          padding: "24px clamp(16px, 4vw, 40px)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <Link href="/login" style={{ display: "inline-flex", alignItems: "center" }}>
            <img
              src="/images/lodbodlogo.png"
              alt="LODBOD"
              style={{ width: 124, height: "auto", objectFit: "contain" }}
            />
          </Link>
          <Link
            href="/privacy-policy"
            style={{
              color: color.TEXT,
              fontSize: 13,
              fontWeight: 500,
              padding: "6px 12px",
              borderRadius: 8,
              border: "1px solid #EAECF0",
              backgroundColor: color.WHITE,
              textDecoration: "none",
            }}
          >
            Privacy Policy
          </Link>
        </div>

        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px 0",
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth,
              backgroundColor: color.WHITE,
              border: "1px solid #EAECF0",
              borderRadius: 16,
              padding: "clamp(20px, 4vw, 32px)",
              boxShadow:
                "0 1px 3px rgba(16, 24, 40, 0.06), 0 10px 28px rgba(16, 24, 40, 0.05)",
            }}
          >
            {children}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
            fontSize: 12,
            color: color.LIGHT_GRAY,
          }}
        >
          <span>Load Board Pvt. Ltd. &middot; Lalitpur, Nepal</span>
          <a
            href="mailto:support@lodbod.com"
            style={{ color: color.TEXT, textDecoration: "none", fontWeight: 500 }}
          >
            support@lodbod.com
          </a>
        </div>
      </Col>

      <Col
        xs={{ span: 24, order: 1 }}
        md={{ span: 12, order: 2 }}
        style={{
          background:
            "linear-gradient(155deg, #FFF7F3 0%, #F2F4F7 55%, #EEF4FC 100%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "40px clamp(20px, 4vw, 48px)",
          position: "relative",
          overflow: "hidden",
          borderLeft: "1px solid #EAECF0",
        }}
      >
        <img
          src="/images/Linepattern.png"
          alt=""
          aria-hidden="true"
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            width: 240,
            opacity: 0.35,
            pointerEvents: "none",
          }}
        />
        <div style={{ width: "100%", maxWidth: 460, zIndex: 1 }}>
          <Carousel autoplay dots>
            {SLIDES.map((slide) => (
              <div key={slide.title}>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    textAlign: "center",
                    paddingBottom: 32,
                  }}
                >
                  <span
                    style={{
                      display: "inline-block",
                      fontSize: 12,
                      fontWeight: 600,
                      color: color.PRIMARY,
                      backgroundColor: "#FFF2EC",
                      border: "1px solid #FCD9CA",
                      borderRadius: 999,
                      padding: "4px 12px",
                      marginBottom: 20,
                    }}
                  >
                    {slide.badge}
                  </span>
                  <img
                    src={slide.image}
                    alt={slide.title}
                    style={{
                      width: "100%",
                      maxWidth: 320,
                      height: 220,
                      objectFit: "contain",
                      marginBottom: 24,
                    }}
                  />
                  <Typography.Title
                    level={3}
                    style={{
                      color: color.TEXT_COLOR,
                      marginBottom: 8,
                      fontWeight: 700,
                      letterSpacing: "-0.01em",
                    }}
                  >
                    {slide.title}
                  </Typography.Title>
                  <Typography.Paragraph
                    style={{
                      color: color.TEXT,
                      fontSize: 14,
                      lineHeight: 1.65,
                      margin: 0,
                      maxWidth: 400,
                    }}
                  >
                    {slide.content}
                  </Typography.Paragraph>
                </div>
              </div>
            ))}
          </Carousel>
        </div>
        <img
          src="/images/Linepattern.png"
          alt=""
          aria-hidden="true"
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            width: 240,
            opacity: 0.35,
            transform: "rotate(180deg)",
            pointerEvents: "none",
          }}
        />
      </Col>
    </Row>
  );
}

export default AuthSplitLayout;
