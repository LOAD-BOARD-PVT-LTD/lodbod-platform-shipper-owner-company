"use client";

import React from "react";
import { FilterOutlined, ReloadOutlined, SearchOutlined } from "@ant-design/icons";
import { Button, Card, Input, Space, Table } from "antd";
import type { TablePaginationConfig, TableProps } from "antd/es/table";
import { color } from "@/core/theme/tokens";

export interface DataTableProps<T extends object> {
  rowKey: keyof T | ((record: T) => React.Key);
  columns: TableProps<T>["columns"];
  dataSource: T[];
  loading?: boolean;
  total?: number;
  page?: number;
  pageSize?: number;
  onPageChange?: (page: number, pageSize: number) => void;
  searchValue?: string;
  searchPlaceholder?: string;
  onSearchChange?: (value: string) => void;
  onOpenFilter?: () => void;
  onRefresh?: () => void;
  toolbarExtra?: React.ReactNode;
  scrollX?: number | true;
  onRow?: TableProps<T>["onRow"];
}

export function DataTable<T extends object>({
  rowKey,
  columns,
  dataSource,
  loading = false,
  total,
  page = 1,
  pageSize = 10,
  onPageChange,
  searchValue,
  searchPlaceholder = "Search...",
  onSearchChange,
  onOpenFilter,
  onRefresh,
  toolbarExtra,
  scrollX = 900,
  onRow,
}: DataTableProps<T>) {
  const paginationConfig: TablePaginationConfig | false = onPageChange
    ? {
        current: page,
        pageSize,
        total: total ?? dataSource.length,
        showSizeChanger: true,
        pageSizeOptions: ["10", "20", "50"],
        showTotal: (t, range) => `${range[0]}-${range[1]} of ${t}`,
        onChange: (nextPage, nextSize) => onPageChange(nextPage, nextSize),
      }
    : {
        pageSize: 10,
        showSizeChanger: true,
      };

  return (
    <Card
      styles={{ body: { padding: 16 } }}
      style={{
        borderRadius: 10,
        borderColor: color.BORDER_GREY,
        boxShadow: "0 1px 3px rgba(16, 24, 40, 0.06)",
      }}
    >
      {(onSearchChange || onOpenFilter || onRefresh || toolbarExtra) && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <Space wrap>
            {onSearchChange && (
              <Input
                allowClear
                value={searchValue}
                onChange={(e) => onSearchChange(e.target.value)}
                prefix={<SearchOutlined style={{ color: color.LIGHT_GRAY }} />}
                placeholder={searchPlaceholder}
                style={{ width: 260 }}
              />
            )}
            {onOpenFilter && (
              <Button icon={<FilterOutlined />} onClick={onOpenFilter}>
                Filters
              </Button>
            )}
            {onRefresh && (
              <Button icon={<ReloadOutlined />} onClick={onRefresh}>
                Refresh
              </Button>
            )}
          </Space>
          {toolbarExtra && <Space wrap>{toolbarExtra}</Space>}
        </div>
      )}

      <Table<T>
        rowKey={rowKey}
        columns={columns}
        dataSource={dataSource}
        loading={loading}
        pagination={paginationConfig}
        scroll={{ x: scrollX }}
        onRow={onRow}
      />
    </Card>
  );
}

export default DataTable;
