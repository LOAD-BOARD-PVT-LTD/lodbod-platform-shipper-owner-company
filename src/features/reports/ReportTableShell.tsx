"use client";

import React, { useState } from "react";
import { DownloadOutlined } from "@ant-design/icons";
import { Button, Form, Select, Space } from "antd";
import type { ColumnsType } from "antd/es/table";
import { appMessage as message } from "@/core/theme/feedback";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";

export interface ReportFilterState {
  fromDate: string | null;
  toDate: string | null;
  status?: string;
}

export function downloadRowsAsCsv(
  rows: Array<Record<string, unknown>>,
  fileName: string
): void {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("No data rows available to export.");
  }
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(","),
    ...rows.map((row) =>
      headers
        .map((h) => `"${String(row[h] ?? "").replace(/"/g, '""')}"`)
        .join(",")
    ),
  ];
  const csv = lines.join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", fileName.endsWith(".csv") ? fileName : `${fileName}.csv`);
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface ReportTableShellProps<T extends object> {
  title: string;
  subtitle: string;
  exportFileName: string;
  rowKey: keyof T | ((record: T) => React.Key);
  columns: ColumnsType<T>;
  dataSource: T[];
  loading?: boolean;
  searchValue: string;
  onSearchChange: (v: string) => void;
  onRefresh?: () => void;
  statusOptions?: Array<{ label: string; value: string }>;
  filters: ReportFilterState;
  onFiltersChange: (next: ReportFilterState) => void;
  mapExportRow: (row: T, index: number) => Record<string, unknown>;
  toolbarExtra?: React.ReactNode;
  scrollX?: number | true;
  hideExport?: boolean;
  breadcrumbs?: Array<{ title: string; href?: string }>;
}

export function ReportTableShell<T extends object>({
  title,
  subtitle,
  exportFileName,
  rowKey,
  columns,
  dataSource,
  loading = false,
  searchValue,
  onSearchChange,
  onRefresh,
  statusOptions,
  filters,
  onFiltersChange,
  mapExportRow,
  toolbarExtra,
  scrollX = 1000,
  hideExport = false,
  breadcrumbs,
}: ReportTableShellProps<T>) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState<string | null>(filters.fromDate);
  const [draftTo, setDraftTo] = useState<string | null>(filters.toDate);
  const [draftStatus, setDraftStatus] = useState<string | undefined>(filters.status);
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const handleExport = () => {
    setExporting(true);
    try {
      const mapped = dataSource.map((row, idx) => mapExportRow(row, idx));
      downloadRowsAsCsv(mapped, exportFileName);
      message.success("CSV report downloaded.");
    } catch (err) {
      message.warning(err instanceof Error ? err.message : "Unable to export CSV.");
    } finally {
      setExporting(false);
    }
  };

  const activeFilterCount =
    (filters.fromDate ? 1 : 0) + (filters.toDate ? 1 : 0) + (filters.status ? 1 : 0);

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        breadcrumbs={
          breadcrumbs ?? [{ title: "Dashboard", href: "/" }, { title: "Reports" }, { title }]
        }
      />

      <DataTable<T>
        rowKey={rowKey}
        columns={columns}
        dataSource={dataSource}
        loading={loading}
        scrollX={scrollX}
        page={page}
        pageSize={pageSize}
        total={dataSource.length}
        onPageChange={(p, s) => {
          setPage(p);
          setPageSize(s);
        }}
        searchValue={searchValue}
        searchPlaceholder={`Search ${title.toLowerCase()}...`}
        onSearchChange={(val) => {
          onSearchChange(val);
          setPage(1);
        }}
        activeFilterCount={activeFilterCount}
        onOpenFilter={() => {
          setDraftFrom(filters.fromDate);
          setDraftTo(filters.toDate);
          setDraftStatus(filters.status);
          setFilterOpen(true);
        }}
        onRefresh={onRefresh}
        toolbarExtra={
          <Space>
            {toolbarExtra}
            {!hideExport && (
              <Button
                icon={<DownloadOutlined />}
                loading={exporting}
                onClick={handleExport}
              >
                Export CSV
              </Button>
            )}
          </Space>
        }
      />

      <FilterDrawer
        open={filterOpen}
        title={`Filter ${title}`}
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          onFiltersChange({
            fromDate: draftFrom,
            toDate: draftTo,
            status: draftStatus,
          });
          setPage(1);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraftFrom(null);
          setDraftTo(null);
          setDraftStatus(undefined);
          onFiltersChange({ fromDate: null, toDate: null, status: undefined });
          setPage(1);
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="From Date (AD / BS)">
            <NepaliDateInput value={draftFrom} onChange={(ad) => setDraftFrom(ad)} />
          </Form.Item>
          <Form.Item label="To Date (AD / BS)">
            <NepaliDateInput value={draftTo} onChange={(ad) => setDraftTo(ad)} />
          </Form.Item>
          {statusOptions && statusOptions.length > 0 && (
            <Form.Item label="Status">
              <Select
                allowClear
                value={draftStatus}
                onChange={setDraftStatus}
                placeholder="All statuses"
                options={statusOptions}
              />
            </Form.Item>
          )}
        </Form>
      </FilterDrawer>
    </div>
  );
}

export default ReportTableShell;
