"use client";

import React from "react";
import { FilterOutlined, ReloadOutlined, SearchOutlined } from "@ant-design/icons";
import { Badge, Button, Card, Input, Space, Table } from "antd";
import type { TablePaginationConfig, TableProps } from "antd/es/table";
import { color, elevation } from "@/core/theme/tokens";
import EmptyState from "./EmptyState";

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
  activeFilterCount?: number;
  onRefresh?: () => void;
  toolbarExtra?: React.ReactNode;
  scrollX?: number | true;
  stickyHeader?: boolean;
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
  activeFilterCount = 0,
  onRefresh,
  toolbarExtra,
  scrollX = 900,
  stickyHeader = false,
  onRow,
}: DataTableProps<T>) {
  const paginationConfig: TablePaginationConfig | false = onPageChange
    ? {
        current: page,
        pageSize,
        total: total ?? dataSource.length,
        showSizeChanger: true,
        showQuickJumper: (total ?? dataSource.length) > pageSize,
        pageSizeOptions: ["10", "20", "50"],
        showTotal: (t, range) => `${range[0]}-${range[1]} of ${t}`,
        onChange: (nextPage, nextSize) => onPageChange(nextPage, nextSize),
      }
    : {
        pageSize: 10,
        showSizeChanger: true,
      };

  const shouldVirtualize = dataSource.length > 100;

  return (
    <Card
      styles={{ body: { padding: 16 } }}
      style={{
        borderRadius: 12,
        borderColor: color.BORDER_GREY,
        boxShadow: elevation.CARD_SHADOW,
        backgroundColor: color.WHITE,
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
          <Space wrap size={[8, 8]}>
            {onSearchChange && (
              <Input
                allowClear
                value={searchValue}
                onChange={(e) => onSearchChange(e.target.value)}
                prefix={<SearchOutlined style={{ color: color.CONTENT }} />}
                placeholder={searchPlaceholder}
                style={{ width: 260, maxWidth: "100%" }}
              />
            )}
            {onOpenFilter && (
              <Badge count={activeFilterCount} size="small" color={color.PRIMARY}>
                <Button icon={<FilterOutlined />} onClick={onOpenFilter}>
                  Filters
                </Button>
              </Badge>
            )}
            {onRefresh && (
              <Button icon={<ReloadOutlined />} onClick={onRefresh}>
                Refresh
              </Button>
            )}
          </Space>
          {toolbarExtra && <Space wrap size={[8, 8]}>{toolbarExtra}</Space>}
        </div>
      )}

      <Table<T>
        rowKey={rowKey}
        columns={columns}
        dataSource={dataSource}
        loading={loading}
        pagination={paginationConfig}
        scroll={shouldVirtualize ? { x: scrollX, y: 600 } : { x: scrollX }}
        virtual={shouldVirtualize}
        sticky={stickyHeader}
        locale={{ emptyText: <EmptyState /> }}
        onRow={onRow}
      />
    </Card>
  );
}

export default DataTable;
