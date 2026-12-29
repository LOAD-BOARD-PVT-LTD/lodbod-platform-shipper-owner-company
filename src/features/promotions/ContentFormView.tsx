"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Col, Form, Input, Row, Select, Space, Spin, Switch } from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import { useRouter } from "next/navigation";
import type { ContentItemDto } from "@/core/contracts/domain";
import { appMessage as message } from "@/core/theme/feedback";
import FileUploadField from "@/features/shared/components/FileUploadField";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { extractYouTubeEmbedUrl } from "./ContentListView";

export function ContentFormView({
  contentType,
  contentId,
}: {
  contentType: "TUTORIAL" | "PROMOTIONAL";
  contentId?: string;
}) {
  const router = useRouter();
  const isEdit = Boolean(contentId);
  const isPromo = contentType === "PROMOTIONAL";
  const baseRoute = isPromo ? "/promotional-content" : "/tutorial-content";
  const [form] = Form.useForm();
  const [mediaFiles, setMediaFiles] = useState<UploadFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const mediaUrl = Form.useWatch("mediaUrl", form);
  const embedUrl = extractYouTubeEmbedUrl(mediaUrl);

  useEffect(() => {
    if (!isEdit) return;
    const load = async () => {
      setLoading(true);
      try {
        const res = await bffProxy<Record<string, unknown>>(`content/${contentId}`);
        if (res.success && res.data) {
          const d = res.data;
          const roles = Array.isArray(d.roles) ? d.roles : [];
          form.setFieldsValue({
            title: String(d.title ?? ""),
            description: String(d.description ?? ""),
            mediaUrl: String(d.mediaUrl ?? d.videoPath ?? ""),
            targetAudience: String(d.targetAudience ?? roles[0] ?? "ALL"),
            published:
              typeof d.isActive === "boolean" ? d.isActive : d.status === "PUBLISHED",
          });
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [isEdit, contentId, form]);

  const handleSubmit = async (vals: {
    title: string;
    description: string;
    mediaUrl?: string;
    targetAudience: ContentItemDto["targetAudience"];
    published: boolean;
  }) => {
    setSubmitting(true);
    try {
      const uploadedUrl =
        (mediaFiles[0]?.response as { fileUrl?: string } | undefined)?.fileUrl ??
        vals.mediaUrl;
      const body = {
        contentType: isPromo ? "promotional" : "tutorial",
        title: vals.title,
        description: vals.description,
        mediaUrl: uploadedUrl,
        videoPath: uploadedUrl,
        targetAudience: vals.targetAudience,
        roles: [vals.targetAudience],
        status: vals.published ? "PUBLISHED" : "DRAFT",
        isActive: vals.published,
      };
      const res = isEdit
        ? await bffProxy(`content/${contentId}`, { method: "PUT", body })
        : await bffProxy("content", { method: "POST", body });
      if (res.success) {
        message.success(
          `${isPromo ? "Promotional" : "Tutorial"} content ${
            isEdit ? "updated" : "created"
          }.`
        );
        router.push(baseRoute);
      } else {
        message.error(res.error?.message ?? "Failed to save content.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={`${isEdit ? "Edit" : "Create"} ${isPromo ? "Promotional" : "Tutorial"} Content`}
        subtitle="Provide YouTube video URL or upload promotional media"
        showBack
        backHref={baseRoute}
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: isPromo ? "Promotional Content" : "Tutorial Content", href: baseRoute },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Row gutter={[20, 20]}>
        <Col xs={24} lg={14}>
          <Spin spinning={loading}>
            <Card style={{ borderRadius: 10 }}>
              <Form
                form={form}
                layout="vertical"
                initialValues={{ targetAudience: "ALL", published: true }}
                onFinish={(v) => void handleSubmit(v)}
              >
                <Form.Item
                  name="title"
                  label="Title"
                  rules={[{ required: true, message: "Title is required" }]}
                >
                  <Input placeholder="How to Submit Competitive Freight Bids on LODBOD" />
                </Form.Item>

                <Form.Item
                  name="description"
                  label="Description"
                  rules={[{ required: true, message: "Description is required" }]}
                >
                  <Input.TextArea rows={4} placeholder="Detailed summary or instructions..." />
                </Form.Item>

                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item name="targetAudience" label="Content For">
                      <Select
                        options={[
                          { label: "All Users", value: "ALL" },
                          { label: "Shippers", value: "SHIPPER" },
                          { label: "Vehicle Owners", value: "VEHICLE_OWNER" },
                          { label: "Drivers", value: "DRIVER" },
                        ]}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="published" label="Status" valuePropName="checked">
                      <Switch checkedChildren="Published" unCheckedChildren="Draft" />
                    </Form.Item>
                  </Col>
                </Row>

                <Form.Item
                  name="mediaUrl"
                  label="YouTube or Media URL"
                  tooltip="Paste a YouTube watch/share link to preview live"
                >
                  <Input placeholder="https://www.youtube.com/watch?v=..." />
                </Form.Item>

                <Form.Item label="Or Upload Banner / Video File">
                  <FileUploadField
                    value={mediaFiles}
                    onChange={setMediaFiles}
                    maxFiles={1}
                    accept=".png,.jpg,.jpeg,.webp,.mp4"
                    label="Upload Media"
                  />
                </Form.Item>

                <Space>
                  <Button onClick={() => router.push(baseRoute)}>Cancel</Button>
                  <Button type="primary" htmlType="submit" loading={submitting}>
                    {isEdit ? "Update Content" : "Publish Content"}
                  </Button>
                </Space>
              </Form>
            </Card>
          </Spin>
        </Col>

        <Col xs={24} lg={10}>
          <Card title="Media / YouTube Preview" style={{ borderRadius: 10 }}>
            {embedUrl ? (
              <iframe
                width="100%"
                height="260"
                src={embedUrl}
                title="YouTube Preview"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                style={{ border: 0, borderRadius: 8 }}
              />
            ) : (
              <div
                style={{
                  height: 220,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "#F7F8F9",
                  borderRadius: 8,
                  color: "#606a71",
                  padding: 16,
                  textAlign: "center",
                }}
              >
                Enter a YouTube URL or upload a media file to preview it here.
              </div>
            )}
          </Card>
        </Col>
      </Row>
    </div>
  );
}

export default ContentFormView;
