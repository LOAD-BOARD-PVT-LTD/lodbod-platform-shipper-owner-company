"use client";

import React from "react";
import { Button, Drawer, List, Space, Tag, Typography } from "antd";
import type { NotificationDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";

export function normalizeNotificationsResponse(rawData: unknown): {
  items: NotificationDto[];
  unreadCount?: number;
} {
  const raw = (rawData && typeof rawData === "object" ? rawData : {}) as Record<
    string,
    unknown
  >;
  const list = Array.isArray(rawData)
    ? rawData
    : Array.isArray(raw.items)
    ? raw.items
    : Array.isArray(raw.notifications)
    ? raw.notifications
    : Array.isArray(raw.data)
    ? raw.data
    : [];

  const items: NotificationDto[] = list.map((n: unknown, idx: number) => {
    const obj = (n && typeof n === "object" ? n : {}) as Record<string, unknown>;
    return {
      notificationId: Number(obj.notificationId ?? obj.notification_id ?? obj.id ?? idx + 1),
      title: String(obj.title ?? obj.subject ?? "Notification"),
      body: String(obj.body ?? obj.message ?? ""),
      type: String(obj.type ?? "other").toLowerCase() as NotificationDto["type"],
      isRead: Boolean(obj.isRead ?? obj.is_read ?? obj.seen ?? false),
      linkUrl:
        typeof (obj.linkUrl ?? obj.link_url) === "string"
          ? String(obj.linkUrl ?? obj.link_url)
          : undefined,
      createdAt: String(obj.createdAt ?? obj.created_at ?? new Date().toISOString()),
    };
  });

  const rawUnread = raw.unreadCount ?? raw.unread_count;
  return {
    items,
    unreadCount:
      typeof rawUnread === "number" && Number.isFinite(rawUnread)
        ? rawUnread
        : undefined,
  };
}

export function NotificationsDrawer({
  open,
  loading,
  isMobile,
  notifications,
  onClose,
  onMarkAllRead,
  onSelectItem,
}: {
  open: boolean;
  loading: boolean;
  isMobile: boolean;
  notifications: NotificationDto[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onSelectItem: (notificationId: number, linkUrl?: string) => void;
}) {
  return (
    <Drawer
      placement="right"
      title={
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>Notifications</span>
          <Button type="link" size="small" onClick={onMarkAllRead}>
            Mark all read
          </Button>
        </div>
      }
      open={open}
      onClose={onClose}
      width={isMobile ? "100%" : 420}
    >
      <List
        loading={loading}
        dataSource={notifications}
        locale={{ emptyText: "No notifications yet" }}
        renderItem={(item) => (
          <List.Item
            onClick={() => onSelectItem(item.notificationId, item.linkUrl)}
            style={{
              cursor: "pointer",
              backgroundColor: item.isRead ? "transparent" : color.PRIMARY_SOFT,
              padding: "12px",
              borderRadius: 8,
              marginBottom: 8,
              border: `1px solid ${item.isRead ? "transparent" : "rgba(243, 120, 71, 0.2)"}`,
            }}
          >
            <List.Item.Meta
              title={
                <Space>
                  <Typography.Text strong={!item.isRead}>{item.title}</Typography.Text>
                  {!item.isRead && <Tag color="orange">New</Tag>}
                </Space>
              }
              description={
                <div>
                  <div style={{ color: color.TEXT, fontSize: 13 }}>{item.body}</div>
                  <div style={{ color: color.LIGHT_GRAY, fontSize: 11, marginTop: 4 }}>
                    {new Date(item.createdAt).toLocaleString()}
                  </div>
                </div>
              }
            />
          </List.Item>
        )}
      />
    </Drawer>
  );
}

export default NotificationsDrawer;
