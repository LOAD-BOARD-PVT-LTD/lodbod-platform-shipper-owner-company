"use client";

import React, { useState } from "react";
import {
  DownloadOutlined,
  InboxOutlined,
  SendOutlined,
  TableOutlined,
  } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Space,
  Table,
  Tag,
  Typography,
  Upload,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { isShipper } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { MAX_CSV_FILE_BYTES, MAX_CSV_ROWS } from "./constants";
import { appMessage as message } from "@/core/theme/feedback";

type ParsedRow = Record<string, unknown> & { __rowKey: number };

export function OrderCsvUploadView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const shipperUser = isShipper(userProfile);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewRows, setPreviewRows] = useState<ParsedRow[]>([]);
  const [previewColumns, setPreviewColumns] = useState<ColumnsType<ParsedRow>>([]);
  const [totalRowCount, setTotalRowCount] = useState(0);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [uploading, setUploading] = useState(false);

  const parseSpreadsheetFile = async (file: File) => {
    setParseError(null);
    setPreviewRows([]);
    setPreviewColumns([]);
    setTotalRowCount(0);

    if (file.size > MAX_CSV_FILE_BYTES) {
      setSelectedFile(null);
      setParseError(
        `File size (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds the 5 MB maximum limit.`
      );
      return;
    }

    setParsing(true);
    try {
      const XLSX = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setParseError("The uploaded file does not contain any worksheet.");
        return;
      }
      const worksheet = workbook.Sheets[firstSheetName];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
        defval: "",
      });

      if (rows.length === 0) {
        setParseError("The uploaded file has no data rows.");
        return;
      }

      if (rows.length > MAX_CSV_ROWS) {
        setSelectedFile(null);
        setParseError(
          `Row count (${rows.length.toLocaleString()}) exceeds the ${MAX_CSV_ROWS.toLocaleString()} row maximum limit.`
        );
        return;
      }

      const headers = Object.keys(rows[0] ?? {});
      const cols: ColumnsType<ParsedRow> = headers.slice(0, 12).map((h) => ({
        title: h,
        dataIndex: h,
        key: h,
        ellipsis: true,
        width: 170,
        render: (val: unknown) => (val !== undefined && val !== null && val !== "" ? String(val) : "—"),
      }));

      setSelectedFile(file);
      setTotalRowCount(rows.length);
      setPreviewColumns(cols);
      setPreviewRows(
        rows.slice(0, 50).map((row, idx) => ({
          ...row,
          __rowKey: idx + 1,
        }))
      );
    } catch (err) {
      setSelectedFile(null);
      setParseError(
        err instanceof Error ? err.message : "Failed to parse CSV/Excel file."
      );
    } finally {
      setParsing(false);
    }
  };

  const handleSubmit = async () => {
    if (!selectedFile || parseError) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile, selectedFile.name);
      const res = await bffProxy<{ message?: string }>("order/upload", {
        method: "POST",
        body: formData,
      });

      if (res.success) {
        message.success(
          res.data?.message ?? `Bulk upload submitted (${totalRowCount} rows processed).`
        );
        router.push("/orders");
      } else {
        message.error(res.error?.message ?? "Unable to upload bulk orders.");
      }
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Bulk Order Upload (CSV / Excel)"
        subtitle="Download a template, preview rows client-side (max 5 MB / 5,000 rows), and submit."
        backHref="/orders/create"
        breadcrumbs={[
          { title: "Requests & Bids", href: "/orders" },
          { title: "Create", href: "/orders/create" },
          { title: "CSV / Excel Upload" },
        ]}
        extra={
          <Button icon={<TableOutlined />} onClick={() => router.push("/orders/create/table")}>
            Switch to Table Grid
          </Button>
        }
      />

      <Card style={{ marginBottom: 20, borderRadius: 10 }}>
        <Space wrap size={12}>
          <a
            href={shipperUser ? "/Order_Template.csv" : "/Order_Template_By_Admin.csv"}
            download={shipperUser ? "Order_Template.csv" : "Order_Template_By_Admin.csv"}
          >
            <Button type="primary" icon={<DownloadOutlined />}>
              Download Template
            </Button>
          </a>
          <a
            href={shipperUser ? "/Order_Template_By_Admin.csv" : "/Order_Template.csv"}
            download={shipperUser ? "Order_Template_By_Admin.csv" : "Order_Template.csv"}
          >
            <Button icon={<DownloadOutlined />}>
              {shipperUser ? "Admin Template" : "Shipper Template"}
            </Button>
          </a>
        </Space>
        <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
          Supported formats: <code>.csv</code>, <code>.xlsx</code>, <code>.xls</code>. Client-side
          validation enforces file size &le; 5 MB and row count &le; 5,000 before upload.
        </Typography.Paragraph>
      </Card>

      {parseError && (
        <Alert
          type="error"
          showIcon
          message="File Validation Error"
          description={parseError}
          style={{ marginBottom: 16 }}
        />
      )}

      <Card style={{ marginBottom: 20, borderRadius: 10 }}>
        <Upload.Dragger
          accept=".csv,.xlsx,.xls"
          maxCount={1}
          beforeUpload={(file) => {
            void parseSpreadsheetFile(file);
            return false;
          }}
          onRemove={() => {
            setSelectedFile(null);
            setPreviewRows([]);
            setPreviewColumns([]);
            setTotalRowCount(0);
            setParseError(null);
          }}
        >
          <p className="ant-upload-drag-icon">
            <InboxOutlined />
          </p>
          <p className="ant-upload-text">
            Click or drag CSV / Excel file here to preview & validate
          </p>
          <p className="ant-upload-hint">
            Parsed locally with xlsx before uploading to LODBOD servers.
          </p>
        </Upload.Dragger>
      </Card>

      {previewRows.length > 0 && (
        <Card
          style={{ borderRadius: 10 }}
          title={
            <Space>
              <span>Preview</span>
              <Tag color="green">{totalRowCount} rows parsed</Tag>
              {selectedFile && (
                <Tag color="blue">
                  {(selectedFile.size / 1024).toFixed(1)} KB
                </Tag>
              )}
              {totalRowCount > 50 && <Tag>Showing first 50 rows</Tag>}
            </Space>
          }
          extra={
            <Button
              type="primary"
              icon={<SendOutlined />}
              loading={uploading}
              disabled={!selectedFile || Boolean(parseError) || parsing}
              onClick={handleSubmit}
            >
              Submit
            </Button>
          }
        >
          <Table<ParsedRow>
            rowKey="__rowKey"
            columns={previewColumns}
            dataSource={previewRows}
            loading={parsing}
            scroll={{ x: 1200 }}
            pagination={{ pageSize: 10 }}
            size="small"
          />
        </Card>
      )}
    </div>
  );
}

export default OrderCsvUploadView;
