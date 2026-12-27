"use client";

import React, { useState } from "react";
import {
  UploadOutlined } from "@ant-design/icons";
import { Button,
  Upload,
} from "antd";
import type { UploadFile, UploadProps } from "antd/es/upload/interface";
import { appMessage as message } from "@/core/theme/feedback";

export interface FileUploadFieldProps {
  value?: UploadFile[];
  onChange?: (files: UploadFile[]) => void;
  maxFiles?: number;
  accept?: string;
  uploadEndpoint?: string;
  label?: string;
}

export function FileUploadField({
  value,
  onChange,
  maxFiles = 5,
  accept = ".png,.jpg,.jpeg,.pdf,.csv,.xlsx",
  uploadEndpoint = "/api/bff/proxy/media/upload",
  label = "Upload Document",
}: FileUploadFieldProps) {
  const [internalList, setInternalList] = useState<UploadFile[]>([]);
  const fileList = value ?? internalList;

  const customRequest: UploadProps["customRequest"] = async (options) => {
    const { file, onSuccess, onError } = options;
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(uploadEndpoint, {
        method: "POST",
        body: formData,
        credentials: "same-origin",
      });
      const json = (await res.json()) as { success?: boolean; data?: unknown; error?: { message?: string } };
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Upload failed");
      }
      onSuccess?.(json.data);
      message.success("File uploaded");
    } catch (err) {
      const e = err instanceof Error ? err : new Error("Upload error");
      message.error(e.message);
      onError?.(e);
    }
  };

  const handleChange: UploadProps["onChange"] = ({ fileList: nextList }) => {
    const bounded = nextList.slice(0, maxFiles);
    setInternalList(bounded);
    onChange?.(bounded);
  };

  return (
    <Upload
      fileList={fileList}
      customRequest={customRequest}
      onChange={handleChange}
      maxCount={maxFiles}
      accept={accept}
    >
      <Button icon={<UploadOutlined />} disabled={fileList.length >= maxFiles}>
        {label}
      </Button>
    </Upload>
  );
}

export default FileUploadField;
