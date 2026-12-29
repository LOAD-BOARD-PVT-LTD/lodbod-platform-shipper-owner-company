"use client";

import React from "react";
import {
  FacebookOutlined,
  InstagramOutlined,
  LinkedinOutlined,
  YoutubeOutlined,
} from "@ant-design/icons";
import { Card, Space, Typography } from "antd";

const OFFICIAL_SOCIAL_LINKS = [
  {
    platform: "Facebook",
    url: "https://www.facebook.com/lodbodnepal",
    icon: <FacebookOutlined />,
    color: "#1877F2",
  },
  {
    platform: "Instagram",
    url: "https://www.instagram.com/lodbod_official",
    icon: <InstagramOutlined />,
    color: "#E4405F",
  },
  {
    platform: "YouTube",
    url: "https://www.youtube.com/channel/UC38fLGMxGtIquhu0JTQK8MA",
    icon: <YoutubeOutlined />,
    color: "#FF0000",
  },
  {
    platform: "LinkedIn",
    url: "https://www.linkedin.com/company/lodbod",
    icon: <LinkedinOutlined />,
    color: "#0077B5",
  },
  {
    platform: "TikTok",
    url: "https://www.tiktok.com/@lodbod_official",
    icon: <span style={{ fontWeight: 700, fontSize: 16 }}>♪</span>,
    color: "#111827",
  },
];

export function SocialMediaTab() {
  return (
    <Card title="Social Media" style={{ borderRadius: 10, maxWidth: 640 }}>
      <Typography.Paragraph style={{ color: "#475467", marginBottom: 16 }}>
        Official LODBOD Nepal social media channels.
      </Typography.Paragraph>
      <Space direction="vertical" size={12} style={{ width: "100%" }}>
        {OFFICIAL_SOCIAL_LINKS.map((link) => (
          <a
            key={link.platform}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "10px 14px",
              borderRadius: 8,
              border: "1px solid #EAECF0",
              backgroundColor: "#F9FAFB",
              color: "#101828",
              textDecoration: "none",
              fontWeight: 600,
            }}
          >
            <span style={{ color: link.color, fontSize: 20, display: "inline-flex" }}>
              {link.icon}
            </span>
            <span>{link.platform}</span>
          </a>
        ))}
      </Space>
    </Card>
  );
}

