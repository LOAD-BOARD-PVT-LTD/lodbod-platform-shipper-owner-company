"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DownloadOutlined,
  InfoCircleOutlined } from "@ant-design/icons";
import { Button,
  Modal,
  Select,
  Space,
  Tabs,
  Tag,
  Tooltip,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { exportRowsToExcel } from "@/features/shared/utils/exportExcel";
import { formatDateTime, unwrapList } from "@/features/users-roles/utils";
import { appMessage as message } from "@/core/theme/feedback";

interface ServerLogRow {
  tqmsRejectedDataId: number;
  dataSource: "LODBOD" | "TQMS";
  dataType: string;
  requestType: string;
  response: string;
  responseCode: number;
  payload: Record<string, unknown>;
  status: "success" | "error";
  createdAt: string;
}

const SAMPLE_SERVER_LOGS: ServerLogRow[] = [
  {
    tqmsRejectedDataId: 9101,
    dataSource: "TQMS",
    dataType: "VEHICLE_SYNC",
    requestType: "POST",
    response: '{"status":"OK","synced":true,"vehicleNumber":"Ma Pra-03-001-Kha-4821"}',
    responseCode: 200,
    payload: { vehicleNumber: "Ma Pra-03-001-Kha-4821", ownerId: 201 },
    status: "success",
    createdAt: "2026-12-25T06:15:00Z",
  },
  {
    tqmsRejectedDataId: 9102,
    dataSource: "LODBOD",
    dataType: "TRIP_TELEMETRY",
    requestType: "PUT",
    response: '{"status":"OK","tripCode":"TRP-2026-0701"}',
    responseCode: 200,
    payload: { tripCode: "TRP-2026-0701", speed: 48 },
    status: "success",
    createdAt: "2026-12-25T07:05:00Z",
  },
  {
    tqmsRejectedDataId: 9103,
    dataSource: "TQMS",
    dataType: "VEHICLE_DOCUMENT",
    requestType: "POST",
    response: '{"error":"VALIDATION_ERROR","message":"Bluebook expiry date missing"}',
    responseCode: 422,
    payload: { vehicleNumber: "State-3-01-KA-7712", documentType: "BLUEBOOK" },
    status: "error",
    createdAt: "2026-12-24T16:40:00Z",
  },
];

export function ServerLogsReportView() {
  const [logStatus, setLogStatus] = useState<"success" | "error">("success");
  const [dataSourceFilter, setDataSourceFilter] = useState<string | undefined>();
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<ServerLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [inspectRow, setInspectRow] = useState<ServerLogRow | null>(null);

  const fetchLogs = useCallback(async () => {
    try {
      const res = await bffProxy<ServerLogRow[]>("audit/report", {
        query: { status: logStatus, dataSource: dataSourceFilter },
      });
      const list = unwrapList<ServerLogRow>(res.data, ["getRejectedData"]);
      setRows(list.length > 0 ? list : SAMPLE_SERVER_LOGS);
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
        String(r.tqmsRejectedDataId).includes(q)
      );
    });
  }, [rows, logStatus, dataSourceFilter, search]);

  const handleExport = async () => {
    try {
      await exportRowsToExcel(
        filtered.map((r, i) => ({
          "S.N.": i + 1,
          ID: r.tqmsRejectedDataId,
          "Data Source": r.dataSource,
          "Data Type": r.dataType,
          "Request Type": r.requestType,
          "Response Code": r.responseCode,
          Response: r.response,
          "Created At": formatDateTime(r.createdAt),
        })),
        `lodbod_tqms_sync_${logStatus}`
      );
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
    { title: "Method", dataIndex: "requestType", key: "requestType" },
    {
      title: "Code",
      dataIndex: "responseCode",
      key: "responseCode",
      render: (code: number) => (
        <Tag color={code >= 400 ? "error" : "success"}>{code}</Tag>
      ),
    },
    {
      title: "Response",
      dataIndex: "response",
      key: "response",
      ellipsis: true,
      render: (resp: string, r) => (
        <Space>
          <span style={{ maxWidth: 260, display: "inline-block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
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
      title: "Timestamp",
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
        onChange={(k) => setLogStatus(k as "success" | "error")}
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
            <Button icon={<DownloadOutlined />} onClick={() => void handleExport()}>
              Export Excel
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
