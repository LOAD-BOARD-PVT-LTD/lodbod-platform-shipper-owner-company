"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  DownloadOutlined } from "@ant-design/icons";
import { Badge,
  Button,
  Calendar,
  Card,
  List,
  Modal,
  Segmented,
  Space,
  Tag,
} from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import type { OrderDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import { convertAdToBs } from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { exportRowsToExcel } from "@/features/shared/utils/exportExcel";
import { unwrapList } from "@/features/users-roles/utils";
import { appMessage as message } from "@/core/theme/feedback";

export function ShipmentCalendarView() {
  const [calendarMode, setCalendarMode] = useState<"AD" | "BS">("AD");
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [selectedDate, setSelectedDate] = useState<Dayjs>(() => dayjs("2026-12-24"));
  const [dayOrders, setDayOrders] = useState<OrderDto[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await bffProxy<OrderDto[]>("order", { query: { page: 1, limit: 100 } });
        if (res.success && res.data) {
          setOrders(unwrapList<OrderDto>(res.data, ["orders"]));
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  const ordersByDate = useMemo(() => {
    const map = new Map<string, OrderDto[]>();
    for (const o of orders) {
      const key = o.pickup?.date;
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(o);
      map.set(key, list);
    }
    return map;
  }, [orders]);

  const handleExport = async () => {
    try {
      await exportRowsToExcel(
        orders.map((o) => ({
          "Order Code": o.orderCode,
          Shipper: o.shipperName,
          "Pickup Date (AD)": o.pickup.date,
          "Pickup Date (BS)": convertAdToBs(o.pickup.date),
          Pickup: o.pickup.locationName,
          Delivery: o.delivery.locationName,
          Status: o.status,
        })),
        "shipment_calendar_report"
      );
    } catch (err) {
      message.warning(err instanceof Error ? err.message : "Export failed");
    }
  };

  const cellRender = (current: Dayjs) => {
    const adKey = current.format("YYYY-MM-DD");
    const matches = ordersByDate.get(adKey) ?? [];
    const bsDay = convertAdToBs(adKey).split("-")[2];

    return (
      <div>
        {calendarMode === "BS" && bsDay && (
          <div style={{ fontSize: 10, color: "#606a71" }}>BS {bsDay}</div>
        )}
        {matches.map((o) => (
          <div key={o.orderId} style={{ marginTop: 2 }}>
            <Badge
              color={color.PRIMARY}
              text={<span style={{ fontSize: 11 }}>{o.orderCode}</span>}
            />
          </div>
        ))}
      </div>
    );
  };

  return (
    <div>
      <PageHeader
        title="Shipment Calendar Report"
        subtitle="Inspect scheduled pickups across AD and BS (Bikram Sambat) dates"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Reports" },
          { title: "Shipment Calendar" },
        ]}
        extra={
          <Space>
            <Segmented
              options={["AD", "BS"]}
              value={calendarMode}
              onChange={(val) => setCalendarMode(val as "AD" | "BS")}
            />
            <Button icon={<DownloadOutlined />} onClick={() => void handleExport()}>
              Export Excel
            </Button>
          </Space>
        }
      />

      <Card loading={loading} style={{ borderRadius: 10 }}>
        <div style={{ marginBottom: 12 }}>
          <Tag color="orange">
            Selected: {selectedDate.format("YYYY-MM-DD")} (BS{" "}
            {convertAdToBs(selectedDate.format("YYYY-MM-DD"))})
          </Tag>
        </div>

        <Calendar
          value={selectedDate}
          cellRender={cellRender}
          onSelect={(date) => {
            setSelectedDate(date);
            const found = ordersByDate.get(date.format("YYYY-MM-DD")) ?? [];
            if (found.length > 0) {
              setDayOrders(found);
            }
          }}
        />
      </Card>

      <Modal
        open={Boolean(dayOrders)}
        title={`Scheduled Pickups — ${selectedDate.format("YYYY-MM-DD")} (BS ${convertAdToBs(
          selectedDate.format("YYYY-MM-DD")
        )})`}
        onCancel={() => setDayOrders(null)}
        footer={[
          <Button key="close" type="primary" onClick={() => setDayOrders(null)}>
            Close
          </Button>,
        ]}
      >
        <List
          dataSource={dayOrders ?? []}
          renderItem={(o) => (
            <List.Item>
              <List.Item.Meta
                title={
                  <Space>
                    <strong>{o.orderCode}</strong>
                    <StatusTag status={o.status} />
                  </Space>
                }
                description={`${o.pickup.locationName} → ${o.delivery.locationName} (${o.totalWeight} ${o.unitName})`}
              />
            </List.Item>
          )}
        />
      </Modal>
    </div>
  );
}

export default ShipmentCalendarView;
