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
    title: "Welcome to LODBOD",
    content:
      "LODBOD is a transportation management system designed to streamline the process of connecting shippers with vehicle owners.",
  },
  {
    image: "/images/OBJECTS.png",
    title: "Real-Time Dispatch & GPS Tracking",
    content:
      "Create freight requests, receive competitive fleet bids, and track active shipments across Nepal with live GPS telemetry.",
  },
];

export function AuthSplitLayout({ children, maxWidth = 440 }: AuthSplitLayoutProps) {
  return (
    <Row
      style={{
        minHeight: "100vh",
        width: "100%",
        backgroundColor: color.WHITE,
      }}
    >
      <Col
        xs={{ span: 24, order: 2 }}
        md={{ span: 12, order: 1 }}
        style={{
          display: "flex",
          flexDirection: "column",
          minHeight: "100vh",
          backgroundColor: color.WHITE,
          padding: "24px 32px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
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
            style={{ color: color.TEXT, fontSize: 13, fontWeight: 500 }}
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
          <div style={{ width: "100%", maxWidth }}>{children}</div>
        </div>
      </Col>

      <Col
        xs={{ span: 24, order: 1 }}
        md={{ span: 12, order: 2 }}
        style={{
          backgroundColor: "#F2F4F7",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "40px 48px",
          position: "relative",
          overflow: "hidden",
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
            opacity: 0.4,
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
                    style={{ color: color.TEXT_COLOR, marginBottom: 8, fontWeight: 700 }}
                  >
                    {slide.title}
                  </Typography.Title>
                  <Typography.Paragraph
                    style={{ color: color.TEXT, fontSize: 14, lineHeight: 1.6, margin: 0 }}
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
            opacity: 0.4,
            transform: "rotate(180deg)",
            pointerEvents: "none",
          }}
        />
      </Col>
    </Row>
  );
}

export default AuthSplitLayout;
