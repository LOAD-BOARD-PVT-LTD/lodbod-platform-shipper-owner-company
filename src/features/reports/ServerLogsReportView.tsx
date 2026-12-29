"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { DownloadOutlined, InfoCircleOutlined } from "@ant-design/icons";
import { Button, Modal, Select, Space, Tabs, Tag, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import { appMessage as message } from "@/core/theme/feedback";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateTime, unwrapList } from "@/features/shared/utils/dataUtils";
import { downloadRowsAsCsv } from "./ReportTableShell";

interface ServerLogRow {
  tqmsRejectedDataId: number;
  logIdentifier?: string;
  dataSource: "LODBOD" | "TQMS";
  dataType: string;
  requestType: string;
  response: string;
  responseCode: number;
  payload: Record<string, unknown>;
  status: "success" | "error";
  createdAt: string;
}

function normalizeServerLogRow(raw: unknown, idx: number): ServerLogRow {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const code = Number(o.responseCode ?? o.status_code ?? o.statusCode ?? (o.approvalStatus === "REJECTED" ? 422 : 200));
  const rawPayload = o.payload ?? o;
  const payload =
    rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload)
      ? (rawPayload as Record<string, unknown>)
      : rawPayload !== null && rawPayload !== undefined
      ? { value: rawPayload }
      : {};
  const sourceRaw = String(o.dataSource ?? o.data_source ?? "TQMS").toUpperCase();
  const dataSource: "LODBOD" | "TQMS" = sourceRaw === "LODBOD" ? "LODBOD" : "TQMS";
  const statusRaw = String(o.status ?? "").toLowerCase();
  const status: "success" | "error" =
    statusRaw === "error" || statusRaw === "failed" || code >= 400 ? "error" : "success";
  const respRaw =
    o.response ??
    o.responseMessage ??
    o.response_message ??
    o.rejectReason ??
    o.log_identifier ??
    "";
  return {
    tqmsRejectedDataId: Number(
      o.tqmsRejectedDataId ??
        o.tqms_rejected_data_id ??
        o.response_log_id ??
        o.vehicleId ??
        o.id ??
        idx + 1
    ),
    logIdentifier:
      typeof (o.logIdentifier ?? o.log_identifier) === "string"
        ? String(o.logIdentifier ?? o.log_identifier)
        : undefined,
    dataSource,
    dataType: String(o.dataType ?? o.data_type ?? o.entity ?? "VEHICLE"),
    requestType: String(o.requestType ?? o.request_type ?? o.action ?? "SYNC"),
    response:
      typeof respRaw === "string" && respRaw.trim()
        ? respRaw
        : respRaw && typeof respRaw === "object"
        ? JSON.stringify(respRaw)
        : `HTTP ${code}`,
    responseCode: code,
    payload,
    status,
    createdAt: String(o.createdAt ?? o.created_at ?? new Date().toISOString()),
  };
}

export function ServerLogsReportView() {
  const [logStatus, setLogStatus] = useState<"success" | "error">("success");
  const [dataSourceFilter, setDataSourceFilter] = useState<string | undefined>();
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<ServerLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [inspectRow, setInspectRow] = useState<ServerLogRow | null>(null);

  const fetchLogs = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("vehicle/rejected-data", {
        query: { status: logStatus, dataSource: dataSourceFilter, page: 1, limit: 100 },
      });
      if (res.success) {
        const list = unwrapList<unknown>(res.data, ["getRejectedData", "items", "data"]);
        setRows(list.map(normalizeServerLogRow));
      } else {
        setRows([]);
        message.error(res.error?.message ?? "Failed to load server logs.");
      }
    } finally {
      setLoading(false);
    }
  }, [logStatus, dataSourceFilter]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (r.status !== logStatus) return false;
      if (dataSourceFilter && r.dataSource !== dataSourceFilter) return false;
      if (!q) return true;
      return (
        r.dataType.toLowerCase().includes(q) ||
        r.response.toLowerCase().includes(q) ||
        (r.logIdentifier ?? "").toLowerCase().includes(q) ||
        String(r.tqmsRejectedDataId).includes(q)
      );
    });
  }, [rows, logStatus, dataSourceFilter, search]);

  const handleExport = () => {
    try {
      downloadRowsAsCsv(
        filtered.map((r, i) => ({
          "S.N.": i + 1,
          ID: r.tqmsRejectedDataId,
          "Data Source": r.dataSource,
          "Data Type": r.dataType,
          "Request Type": r.requestType,
          "Response Message": r.response,
          "Response Code": r.responseCode,
          "Created At": formatDateTime(r.createdAt),
        })),
        `lodbod_tqms_sync_${logStatus}`
      );
      message.success("CSV report downloaded.");
    } catch (err) {
      message.warning(err instanceof Error ? err.message : "Export failed");
    }
  };

  const columns: ColumnsType<ServerLogRow> = [
    { title: "ID", dataIndex: "tqmsRejectedDataId", key: "id", width: 85 },
    {
      title: "Data Source",
      dataIndex: "dataSource",
      key: "dataSource",
      render: (ds: string) => <Tag color={ds === "TQMS" ? "purple" : "blue"}>{ds}</Tag>,
    },
    { title: "Data Type", dataIndex: "dataType", key: "dataType" },
    { title: "Request Type", dataIndex: "requestType", key: "requestType" },
    {
      title: "Response Message",
      dataIndex: "response",
      key: "response",
      ellipsis: true,
      render: (resp: string, r) => (
        <Space>
          <span
            style={{
              maxWidth: 260,
              display: "inline-block",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {resp}
          </span>
          <Tooltip title="Inspect JSON">
            <InfoCircleOutlined
              style={{ cursor: "pointer" }}
              onClick={() => setInspectRow(r)}
            />
          </Tooltip>
        </Space>
      ),
    },
    {
      title: "Response Code",
      dataIndex: "responseCode",
      key: "responseCode",
      render: (code: number) => (
        <Tag color={code >= 400 ? "error" : "success"}>{code}</Tag>
      ),
    },
    {
      title: "Created At",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (d: string) => formatDateTime(d),
    },
    {
      title: "Action",
      key: "action",
      width: 130,
      render: (_, r) => (
        <Button size="small" onClick={() => setInspectRow(r)}>
          View Payload
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="LODBOD TQMS Sync Logs"
        subtitle="Audit bidirectional synchronization payloads and responses between LODBOD and TQMS"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "TQMS Sync Logs" }]}
      />

      <Tabs
        activeKey={logStatus}
        onChange={(k) => {
          setLoading(true);
          setLogStatus(k as "success" | "error");
        }}
        items={[
          { key: "success", label: "Success Log" },
          { key: "error", label: "Error Log" },
        ]}
      />

      <DataTable<ServerLogRow>
        rowKey="tqmsRejectedDataId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        scrollX={1150}
        searchValue={search}
        searchPlaceholder="Search log ID, data type, or message..."
        onSearchChange={setSearch}
        onRefresh={() => void fetchLogs()}
        toolbarExtra={
          <Space>
            <Select
              allowClear
              placeholder="Data Source"
              style={{ width: 150 }}
              value={dataSourceFilter}
              onChange={setDataSourceFilter}
              options={[
                { label: "LODBOD", value: "LODBOD" },
                { label: "TQMS", value: "TQMS" },
              ]}
            />
            <Button icon={<DownloadOutlined />} onClick={handleExport}>
              Export CSV
            </Button>
          </Space>
        }
      />

      <Modal
        open={Boolean(inspectRow)}
        title={`Sync Payload & Response #${inspectRow?.tqmsRejectedDataId ?? ""}`}
        onCancel={() => setInspectRow(null)}
        footer={[
          <Button key="close" type="primary" onClick={() => setInspectRow(null)}>
            Close
          </Button>,
        ]}
        width={680}
      >
        {inspectRow && (
          <Space direction="vertical" size={14} style={{ width: "100%" }}>
            <div>
              <strong>Request Payload:</strong>
              <pre
                style={{
                  background: "#1D2939",
                  color: "#F7F8F9",
                  padding: 12,
                  borderRadius: 6,
                  marginTop: 6,
                  overflowX: "auto",
                }}
              >
                {JSON.stringify(inspectRow.payload, null, 2)}
              </pre>
            </div>
            <div>
              <strong>Response:</strong>
              <pre
                style={{
                  background: "#1D2939",
                  color: "#F7F8F9",
                  padding: 12,
                  borderRadius: 6,
                  marginTop: 6,
                  overflowX: "auto",
                }}
              >
                {inspectRow.response}
              </pre>
            </div>
          </Space>
        )}
      </Modal>
    </div>
  );
}

export default ServerLogsReportView;
