"use client";

import React from "react";
import { Card, Empty, List, Tag, Typography } from "antd";
import { NotificationOutlined } from "@ant-design/icons";
import type { ContentItemDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";

export function AnnouncementsPanel({
  announcements,
}: {
  announcements: ContentItemDto[];
}) {
  return (
    <Card
      title={
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <NotificationOutlined style={{ color: color.PRIMARY }} />
          <span>Announcements &amp; Guides</span>
        </span>
      }
      style={{ borderRadius: 10, borderColor: color.BORDER_GREY, height: "100%" }}
    >
      {announcements.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No announcements" />
      ) : (
        <List
          dataSource={announcements}
          renderItem={(item) => (
            <List.Item style={{ paddingInline: 0 }}>
              <List.Item.Meta
                title={
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <Typography.Text strong>{item.title}</Typography.Text>
                    <Tag color={item.contentType === "TUTORIAL" ? "blue" : "orange"}>
                      {item.contentType}
                    </Tag>
                  </div>
                }
                description={
                  <Typography.Paragraph
                    ellipsis={{ rows: 2 }}
                    style={{ margin: 0, color: color.TEXT, fontSize: 13 }}
                  >
                    {item.description}
                  </Typography.Paragraph>
                }
              />
            </List.Item>
          )}
        />
      )}
    </Card>
  );
}

export default AnnouncementsPanel;
