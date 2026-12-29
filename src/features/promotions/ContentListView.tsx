"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DeleteOutlined,
  EditOutlined,
  PlayCircleOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { Button, Modal, Space, Switch, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { ContentItemDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";

export function extractYouTubeEmbedUrl(url?: string): string | null {
  if (!url) return null;
  try {
    if (url.includes("youtube.com")) {
      const parsed = new URL(url);
      const vid = parsed.searchParams.get("v");
      return vid ? `https://www.youtube.com/embed/${vid}` : null;
    }
    if (url.includes("youtu.be")) {
      const vid = url.split("/").pop()?.split("?")[0];
      return vid ? `https://www.youtube.com/embed/${vid}` : null;
    }
  } catch {
    return null;
  }
  return null;
}

interface NormalizedContentItem extends ContentItemDto {
  rolesLabel: string;
  isActive: boolean;
}

function normalizeContentRow(raw: unknown, defaultType: "TUTORIAL" | "PROMOTIONAL", idx: number): NormalizedContentItem {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawType = String(o.contentType ?? o.content_type ?? defaultType).toUpperCase();
  const contentType: "TUTORIAL" | "PROMOTIONAL" =
    rawType === "PROMOTIONAL" ? "PROMOTIONAL" : "TUTORIAL";
  const roles = Array.isArray(o.roles)
    ? o.roles.filter((r): r is string => typeof r === "string")
    : [];
  const targetAudience = String(
    o.targetAudience ?? o.target_audience ?? (roles[0] ?? "ALL")
  ).toUpperCase() as ContentItemDto["targetAudience"];
  const rolesLabel = roles.length > 0 ? roles.join(", ") : targetAudience;

  const isActive =
    typeof o.isActive === "boolean"
      ? o.isActive
      : String(o.status ?? "PUBLISHED").toUpperCase() === "PUBLISHED";
  const status: ContentItemDto["status"] = isActive ? "PUBLISHED" : "DRAFT";

  const videoObj =
    o.video && typeof o.video === "object" ? (o.video as Record<string, unknown>) : null;
  const mediaUrl = (o.mediaUrl ?? o.videoPath ?? o.video_path ?? videoObj?.path) as
    | string
    | undefined;

  return {
    contentId: Number(o.contentId ?? o.content_id ?? o.id ?? idx + 1),
    contentType,
    title: String(o.title ?? "Untitled"),
    description: String(o.description ?? "--"),
    mediaUrl,
    targetAudience,
    rolesLabel,
    isActive,
    status,
    createdAt: String(o.createdAt ?? o.created_at ?? new Date().toISOString()),
  };
}

export function ContentListView({
  contentType,
}: {
  contentType: "TUTORIAL" | "PROMOTIONAL";
}) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const isPromo = contentType === "PROMOTIONAL";
  const baseRoute = isPromo ? "/promotional-content" : "/tutorial-content";
  const permPrefix = isPromo ? "promotion_content" : "tutorial_content";

  const canCreate = hasPermission(userProfile, `${permPrefix}:create`);
  const canUpdate = hasPermission(userProfile, `${permPrefix}:update`);
  const canDelete = hasPermission(userProfile, [`${permPrefix}:delete`, `${permPrefix}:update`]);

  const [rows, setRows] = useState<NormalizedContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [previewItem, setPreviewItem] = useState<NormalizedContentItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NormalizedContentItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchContent = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("content", {
        query: {
          contentType: isPromo ? "promotional" : "tutorial",
          page: 1,
          limit: 50,
        },
      });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, ["contents", "items", "data"]);
        const normalized = list.map((item, idx) =>
          normalizeContentRow(item, contentType, idx)
        );
        setRows(normalized.filter((c) => c.contentType === contentType));
      } else {
        setRows([]);
      }
    } finally {
      setLoading(false);
    }
  }, [contentType, isPromo]);

  useEffect(() => {
    void fetchContent();
  }, [fetchContent]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.rolesLabel.toLowerCase().includes(q)
    );
  }, [rows, search]);

  const handleToggle = async (item: NormalizedContentItem, nextPublished: boolean) => {
    const nextStatus = nextPublished ? "PUBLISHED" : "DRAFT";
    const res = await bffProxy(`content/${item.contentId}`, {
      method: "PUT",
      body: { status: nextStatus, isActive: nextPublished },
    });
    if (res.success) {
      setRows((prev) =>
        prev.map((c) =>
          c.contentId === item.contentId
            ? { ...c, status: nextStatus, isActive: nextPublished }
            : c
        )
      );
      message.success(`Content marked as ${nextStatus.toLowerCase()}.`);
    } else {
      message.error(res.error?.message ?? "Failed to update content status.");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await bffProxy(`content/${deleteTarget.contentId}`, {
        method: "DELETE",
      });
      if (res.success) {
        setRows((prev) => prev.filter((c) => c.contentId !== deleteTarget.contentId));
        message.success("Content deleted.");
      } else {
        message.error(res.error?.message ?? "Failed to delete content.");
      }
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const columns: ColumnsType<NormalizedContentItem> = [
    {
      title: "Title",
      dataIndex: "title",
      key: "title",
      render: (t: string) => <span style={{ fontWeight: 600 }}>{t}</span>,
    },
    {
      title: "Description",
      dataIndex: "description",
      key: "description",
      ellipsis: true,
    },
    {
      title: "Content For",
      dataIndex: "rolesLabel",
      key: "rolesLabel",
      render: (aud: string) => <Tag color="blue">{aud}</Tag>,
    },
    {
      title: "Status",
      key: "status",
      render: (_, r) => (
        <Switch
          size="small"
          checked={r.isActive}
          disabled={!canUpdate}
          onChange={(checked) => void handleToggle(r, checked)}
        />
      ),
    },
    {
      title: "Content",
      key: "content",
      width: 120,
      render: (_, r) => (
        <Button
          type="link"
          size="small"
          icon={<PlayCircleOutlined />}
          onClick={() => setPreviewItem(r)}
        >
          Play
        </Button>
      ),
    },
    {
      title: "Action",
      key: "action",
      width: 170,
      render: (_, r) => (
        <Space>
          {canUpdate && (
            <Button
              type="text"
              size="small"
              icon={<EditOutlined />}
              onClick={() => router.push(`${baseRoute}/edit/${r.contentId}`)}
            >
              Edit
            </Button>
          )}
          {canDelete && (
            <Button
              type="text"
              danger
              size="small"
              icon={<DeleteOutlined />}
              onClick={() => setDeleteTarget(r)}
            >
              Delete
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const embedUrl = extractYouTubeEmbedUrl(previewItem?.mediaUrl);

  return (
    <div>
      <PageHeader
        title={`${isPromo ? "Promotional" : "Tutorial"} Contents`}
        subtitle={`Manage ${isPromo ? "promotional banners & offers" : "onboarding & training videos"} for LODBOD users`}
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: isPromo ? "Promotional Content" : "Tutorial Content" },
        ]}
        extra={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push(`${baseRoute}/create`)}
            >
              + Create {isPromo ? "Promotional" : "Tutorial"} Content
            </Button>
          )
        }
      />

      <DataTable<NormalizedContentItem>
        rowKey="contentId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search title or description..."
        onSearchChange={setSearch}
        onRefresh={() => {
          setLoading(true);
          void fetchContent();
        }}
      />

      <Modal
        open={Boolean(previewItem)}
        title={previewItem?.title ?? "Content Preview"}
        onCancel={() => setPreviewItem(null)}
        footer={null}
        width={760}
      >
        {embedUrl ? (
          <iframe
            width="100%"
            height="420"
            src={embedUrl}
            title={previewItem?.title ?? "YouTube Preview"}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            style={{ border: 0, borderRadius: 8 }}
          />
        ) : previewItem?.mediaUrl ? (
          <div style={{ textAlign: "center" }}>
            <img
              src={previewItem.mediaUrl}
              alt={previewItem.title}
              style={{ maxWidth: "100%", borderRadius: 8 }}
            />
          </div>
        ) : (
          <p style={{ color: "#475467" }}>{previewItem?.description}</p>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Content"
        description={`Delete "${deleteTarget?.title}"?`}
        confirmText="Delete"
        danger
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default ContentListView;
