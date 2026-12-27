"use client";

import dynamic from "next/dynamic";
import React from "react";
import { Skeleton, Space, Tag, Typography } from "antd";
import { color } from "@/core/theme/tokens";
import type { RichTextEditorInnerProps } from "./RichTextEditorInner";

const DynamicQuill = dynamic(() => import("./RichTextEditorInner"), {
  ssr: false,
  loading: () => <Skeleton active paragraph={{ rows: 6 }} />,
});

export interface RichTextEditorProps extends RichTextEditorInnerProps {
  tags?: string[];
  onInsertTag?: (tagPlaceholder: string) => void;
}

export function RichTextEditor({
  tags,
  onInsertTag,
  value = "",
  onChange,
  ...rest
}: RichTextEditorProps) {
  const handleTagClick = (tag: string) => {
    const token = `{{${tag}}}`;
    if (onInsertTag) {
      onInsertTag(token);
      return;
    }
    const next = `${value}${value.endsWith(" ") || value === "" ? "" : " "}${token}`;
    onChange?.(next);
  };

  return (
    <div>
      <DynamicQuill value={value} onChange={onChange} {...rest} />
      {tags && tags.length > 0 && !rest.readOnly && (
        <div style={{ marginTop: 12 }}>
          <Typography.Text
            type="secondary"
            style={{ fontSize: 12, fontWeight: 600, display: "block", marginBottom: 6 }}
          >
            Click a variable tag to insert:
          </Typography.Text>
          <Space wrap size={[6, 6]}>
            {tags.map((tag) => (
              <Tag
                key={tag}
                onClick={() => handleTagClick(tag)}
                style={{
                  cursor: "pointer",
                  borderColor: color.PRIMARY,
                  color: color.PRIMARY,
                  backgroundColor: color.WHITE,
                }}
              >
                {`{{${tag}}}`}
              </Tag>
            ))}
          </Space>
        </div>
      )}
    </div>
  );
}

export default RichTextEditor;
