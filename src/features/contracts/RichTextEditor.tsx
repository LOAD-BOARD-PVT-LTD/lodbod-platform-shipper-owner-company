"use client";

import dynamic from "next/dynamic";
import React, { useRef } from "react";
import type ReactQuill from "react-quill-new";
import { Skeleton, Space, Tag, Typography } from "antd";
import { color } from "@/core/theme/tokens";
import type { RichTextEditorInnerProps } from "./RichTextEditorInner";

const DynamicQuill = dynamic(() => import("./RichTextEditorInner"), {
  ssr: false,
  loading: () => <Skeleton active paragraph={{ rows: 6 }} />,
});

export interface RichTextEditorProps extends Omit<RichTextEditorInnerProps, "quillRef"> {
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
  const quillRef = useRef<ReactQuill | null>(null);

  const handleTagClick = (tag: string) => {
    const token = `{{${tag}}}`;
    if (onInsertTag) {
      onInsertTag(token);
      return;
    }

    const editor = quillRef.current?.getEditor?.();
    if (editor) {
      const range = editor.getSelection();
      const index = range ? range.index : Math.max(0, editor.getLength() - 1);
      editor.insertText(index, token);
      editor.setSelection(index + token.length, 0);
      onChange?.(editor.root.innerHTML);
      return;
    }

    const next = `${value}${value.endsWith(" ") || value === "" ? "" : " "}${token}`;
    onChange?.(next);
  };

  return (
    <div>
      <DynamicQuill quillRef={quillRef} value={value} onChange={onChange} {...rest} />
      {tags && tags.length > 0 && !rest.readOnly && (
        <div
          style={{
            marginTop: 14,
            padding: "10px 12px",
            borderRadius: 8,
            backgroundColor: "#FAFAFA",
            border: `1px solid ${color.BORDER_GREY}`,
          }}
        >
          <Typography.Text
            type="secondary"
            style={{ fontSize: 12, fontWeight: 600, display: "block", marginBottom: 8 }}
          >
            Tags (click to insert into contract):
          </Typography.Text>
          <Space wrap size={[6, 6]}>
            {tags.map((tag, index) => (
              <Tag
                key={`${tag}-${index}`}
                onClick={() => handleTagClick(tag)}
                style={{
                  cursor: "pointer",
                  borderColor: color.PRIMARY,
                  color: color.PRIMARY,
                  backgroundColor: color.WHITE,
                  margin: 0,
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
