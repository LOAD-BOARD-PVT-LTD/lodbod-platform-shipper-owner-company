"use client";

import React from "react";
import ReactQuill from "react-quill-new";
import "react-quill-new/dist/quill.snow.css";

export interface RichTextEditorInnerProps {
  value?: string;
  onChange?: (html: string) => void;
  readOnly?: boolean;
  height?: number | string;
  placeholder?: string;
  quillRef?: React.RefObject<ReactQuill | null>;
}

export default function RichTextEditorInner({
  value = "",
  onChange,
  readOnly = false,
  height = 360,
  placeholder = "Compose contract terms...",
  quillRef,
}: RichTextEditorInnerProps) {
  return (
    <div
      style={{
        marginBottom: readOnly ? 8 : 48,
        borderRadius: 8,
        overflow: readOnly ? "hidden" : "visible",
      }}
    >
      <ReactQuill
        ref={quillRef}
        theme="snow"
        value={value}
        onChange={onChange}
        readOnly={readOnly}
        placeholder={placeholder}
        modules={readOnly ? { toolbar: false } : undefined}
        style={{ height }}
      />
    </div>
  );
}
