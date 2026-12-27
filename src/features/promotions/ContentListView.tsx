"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DeleteOutlined,
  EditOutlined,
  PlayCircleOutlined,
  PlusOutlined } from "@ant-design/icons";
import { Button,
  Modal,
  Space,
  Switch,
  Tag,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { ContentItemDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/users-roles/utils";
import { appMessage as message } from "@/core/theme/feedback";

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

  const [rows, setRows] = useState<ContentItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [previewItem, setPreviewItem] = useState<ContentItemDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ContentItemDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchContent = useCallback(async () => {
    try {
      const res = await bffProxy<ContentItemDto[]>("content", {
        query: { contentType },
      });
      if (res.success && res.data) {
        const list = unwrapList<ContentItemDto>(res.data, ["contents"]);
        setRows(list.filter((c) => c.contentType === contentType));
      }
    } finally {
      setLoading(false);
    }
  }, [contentType]);

  useEffect(() => {
    void fetchContent();
  }, [fetchContent]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
    );
  }, [rows, search]);

  const handleToggle = async (item: ContentItemDto, nextPublished: boolean) => {
    const nextStatus = nextPublished ? "PUBLISHED" : "DRAFT";
    const res = await bffProxy(`content/${item.contentId}`, {
      method: "PUT",
      body: { status: nextStatus },
    });
    if (res.success) {
      setRows((prev) =>
        prev.map((c) =>
          c.contentId === item.contentId ? { ...c, status: nextStatus } : c
        )
      );
      message.success(`Content marked as ${nextStatus.toLowerCase()}.`);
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
      }
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const columns: ColumnsType<ContentItemDto> = [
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
      title: "Audience",
      dataIndex: "targetAudience",
      key: "targetAudience",
      render: (aud: string) => <Tag color="blue">{aud}</Tag>,
    },
    {
      title: "Status",
      key: "status",
      render: (_, r) => (
        <Switch
          size="small"
          checked={r.status === "PUBLISHED"}
          disabled={!canUpdate}
          onChange={(checked) => void handleToggle(r, checked)}
        />
      ),
    },
    {
      title: "Media Preview",
      key: "preview",
      width: 130,
      render: (_, r) => (
        <Button
          type="link"
          size="small"
          icon={<PlayCircleOutlined />}
          onClick={() => setPreviewItem(r)}
        >
          Preview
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
              Create {isPromo ? "Promotional" : "Tutorial"} Content
            </Button>
          )
        }
      />

      <DataTable<ContentItemDto>
        rowKey="contentId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search title or description..."
        onSearchChange={setSearch}
        onRefresh={() => void fetchContent()}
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
