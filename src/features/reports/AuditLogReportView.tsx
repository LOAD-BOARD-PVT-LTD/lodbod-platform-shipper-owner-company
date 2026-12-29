"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { EyeOutlined } from "@ant-design/icons";
import { Button, Descriptions, Modal, Space, Spin, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { appMessage as message } from "@/core/theme/feedback";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateTime, unwrapList } from "@/features/shared/utils/dataUtils";
import ReportTableShell, { type ReportFilterState } from "./ReportTableShell";

interface AuditLogRow {
  auditId: number;
  action: string;
  method: string;
  endpoint: string;
  actorName: string;
  actionTime: string;
  statusCode: number;
  requestPayload?: unknown;
  responsePayload?: unknown;
}

function normalizeAuditRow(raw: unknown, idx: number): AuditLogRow {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    auditId: Number(
      o.auditId ?? o.responseLogId ?? o.response_log_id ?? o.id ?? idx + 1
    ),
    action: String(o.action ?? o.actionName ?? o.description ?? "API Event"),
    method: String(o.method ?? o.httpMethod ?? "GET").toUpperCase(),
    endpoint: String(o.endpoint ?? o.path ?? o.url ?? "/"),
    actorName: String(o.actorName ?? o.userName ?? o.user ?? "System"),
    actionTime: String(o.actionTime ?? o.createdAt ?? o.created_at ?? ""),
    statusCode: Number(o.statusCode ?? o.status_code ?? 200),
    requestPayload: o.requestPayload ?? o.payload,
    responsePayload: o.responsePayload ?? o.response,
  };
}

export function AuditLogReportView() {
  const [rows, setRows] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<ReportFilterState>({
    fromDate: null,
    toDate: null,
  });
  const [detailRow, setDetailRow] = useState<AuditLogRow | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const fetchAudit = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("audit/report", {
        query: { page: 1, limit: 100 },
      });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, ["reports", "logs", "items", "data"]);
        setRows(list.map(normalizeAuditRow));
      } else {
        setRows([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAudit();
  }, [fetchAudit]);

  const openDetails = async (row: AuditLogRow) => {
    setDetailRow(row);
    setDetailLoading(true);
    try {
      const res = await bffProxy<unknown>(`audit/report/${row.auditId}`);
      if (res.success && res.data) {
        setDetailRow(normalizeAuditRow(res.data, 0));
      }
    } catch {
      message.warning("Showing cached summary; full audit payload unavailable.");
    } finally {
      setDetailLoading(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filters.status && r.method !== filters.status) return false;
      if (filters.fromDate && r.actionTime) {
        if (dayjs(r.actionTime).isBefore(dayjs(filters.fromDate), "day")) return false;
      }
      if (filters.toDate && r.actionTime) {
        if (dayjs(r.actionTime).isAfter(dayjs(filters.toDate), "day")) return false;
      }
      if (!q) return true;
      return (
        r.action.toLowerCase().includes(q) ||
        r.method.toLowerCase().includes(q) ||
        r.endpoint.toLowerCase().includes(q) ||
        r.actorName.toLowerCase().includes(q)
      );
    });
  }, [rows, search, filters]);

  const methodColor = (m: string) => {
    if (m === "POST") return "green";
    if (m === "PUT" || m === "PATCH") return "orange";
    if (m === "DELETE") return "red";
    return "blue";
  };

  const columns: ColumnsType<AuditLogRow> = [
    {
      title: "S.N.",
      key: "sn",
      width: 65,
      render: (_, __, idx) => idx + 1,
    },
    {
      title: "Action",
      dataIndex: "action",
      key: "action",
      render: (v: string) => <span style={{ fontWeight: 600 }}>{v}</span>,
    },
    {
      title: "Method",
      dataIndex: "method",
      key: "method",
      width: 110,
      render: (m: string) => <Tag color={methodColor(m)}>{m}</Tag>,
    },
    {
      title: "Endpoint",
      dataIndex: "endpoint",
      key: "endpoint",
      render: (ep: string) => <code>{ep}</code>,
    },
    {
      title: "Action Time",
      dataIndex: "actionTime",
      key: "actionTime",
      render: (d: string) => formatDateTime(d),
    },
    {
      title: "Action",
      key: "rowAction",
      width: 140,
      render: (_, r) => (
        <Button
          type="link"
          size="small"
          icon={<EyeOutlined />}
          onClick={() => void openDetails(r)}
        >
          View Details
        </Button>
      ),
    },
  ];

  return (
    <>
      <ReportTableShell<AuditLogRow>
        title="Audit Report"
        subtitle="Inspect platform-wide API audit events, actors, methods, and payload traces"
        exportFileName="audit_log_report"
        rowKey="auditId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        onSearchChange={setSearch}
        onRefresh={() => {
          setLoading(true);
          void fetchAudit();
        }}
        statusOptions={[
          { label: "GET", value: "GET" },
          { label: "POST", value: "POST" },
          { label: "PUT", value: "PUT" },
          { label: "DELETE", value: "DELETE" },
        ]}
        filters={filters}
        onFiltersChange={setFilters}
        mapExportRow={(r, idx) => ({
          "S.N.": idx + 1,
          Action: r.action,
          Method: r.method,
          Endpoint: r.endpoint,
          "Action Time": formatDateTime(r.actionTime),
        })}
      />

      <Modal
        open={Boolean(detailRow)}
        title={`Audit Event Details #${detailRow?.auditId ?? ""}`}
        onCancel={() => setDetailRow(null)}
        footer={[
          <Button key="close" type="primary" onClick={() => setDetailRow(null)}>
            Close
          </Button>,
        ]}
        width={680}
      >
        <Spin spinning={detailLoading}>
          {detailRow && (
            <Space direction="vertical" size={14} style={{ width: "100%" }}>
              <Descriptions bordered column={1} size="small">
                <Descriptions.Item label="Action">{detailRow.action}</Descriptions.Item>
                <Descriptions.Item label="Actor">{detailRow.actorName}</Descriptions.Item>
                <Descriptions.Item label="Method">
                  <Tag color={methodColor(detailRow.method)}>{detailRow.method}</Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Endpoint">
                  <code>{detailRow.endpoint}</code>
                </Descriptions.Item>
                <Descriptions.Item label="Status Code">
                  <Tag color={detailRow.statusCode >= 400 ? "error" : "success"}>
                    {detailRow.statusCode}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Action Time">
                  {formatDateTime(detailRow.actionTime)}
                </Descriptions.Item>
              </Descriptions>

              {detailRow.requestPayload !== undefined && (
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
                    {JSON.stringify(detailRow.requestPayload, null, 2)}
                  </pre>
                </div>
              )}

              {detailRow.responsePayload !== undefined && (
                <div>
                  <strong>Response Payload:</strong>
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
                    {JSON.stringify(detailRow.responsePayload, null, 2)}
                  </pre>
                </div>
              )}
            </Space>
          )}
        </Spin>
      </Modal>
    </>
  );
}

export default AuditLogReportView;
