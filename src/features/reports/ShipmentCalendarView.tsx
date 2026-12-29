"use client";

import React, { useEffect, useMemo, useState } from "react";
import { DownloadOutlined } from "@ant-design/icons";
import {
  Badge,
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
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import { convertAdToBs } from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { downloadRowsAsCsv } from "./ReportTableShell";

interface CalendarOrderItem {
  orderId: number;
  orderCode: string;
  shipperName: string;
  pickupDate: string;
  pickupLocation: string;
  deliveryLocation: string;
  weight: number;
  unitName: string;
  status: string;
}

function normalizeCalendarItem(raw: unknown, idx: number): CalendarOrderItem {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pickupObj =
    o.pickup && typeof o.pickup === "object" ? (o.pickup as Record<string, unknown>) : null;
  const deliveryObj =
    o.delivery && typeof o.delivery === "object"
      ? (o.delivery as Record<string, unknown>)
      : null;

  const rawDate = String(
    pickupObj?.date ?? o.pickupDate ?? o.date ?? o.createdAt ?? ""
  ).slice(0, 10);

  return {
    orderId: Number(o.orderId ?? o.id ?? idx + 1),
    orderCode: String(o.orderCode ?? o.orderNumber ?? `ORD-${idx + 1}`),
    shipperName: String(o.shipperName ?? "Shipper"),
    pickupDate: rawDate,
    pickupLocation: String(pickupObj?.locationName ?? o.pickupLocation ?? "—"),
    deliveryLocation: String(deliveryObj?.locationName ?? o.deliveryLocation ?? "—"),
    weight: Number(o.totalWeight ?? o.weight ?? 0),
    unitName: String(o.unitName ?? "Ton"),
    status: String(o.status ?? "NEW"),
  };
}

export function ShipmentCalendarView() {
  const [calendarMode, setCalendarMode] = useState<"AD" | "BS">("AD");
  const [orders, setOrders] = useState<CalendarOrderItem[]>([]);
  const [selectedDate, setSelectedDate] = useState<Dayjs>(() => dayjs("2026-12-24"));
  const [dayOrders, setDayOrders] = useState<CalendarOrderItem[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await bffProxy<unknown>("order/shipper/calendar-report/v2", {
          query: { page: 1, limit: 100 },
        });
        if (res.success && res.data) {
          const list = unwrapList<unknown>(res.data, ["orders", "calendar", "items", "data"]);
          setOrders(list.map(normalizeCalendarItem));
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  const ordersByDate = useMemo(() => {
    const map = new Map<string, CalendarOrderItem[]>();
    for (const o of orders) {
      const key = o.pickupDate;
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(o);
      map.set(key, list);
    }
    return map;
  }, [orders]);

  const handleExport = () => {
    try {
      downloadRowsAsCsv(
        orders.map((o) => ({
          "Order Code": o.orderCode,
          Shipper: o.shipperName,
          "Pickup Date (AD)": o.pickupDate,
          "Pickup Date (BS)": o.pickupDate ? convertAdToBs(o.pickupDate) : "—",
          Pickup: o.pickupLocation,
          Delivery: o.deliveryLocation,
          Status: o.status,
        })),
        "shipment_calendar_report"
      );
      message.success("CSV report downloaded.");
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
            <Button icon={<DownloadOutlined />} onClick={handleExport}>
              Export CSV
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
                description={`${o.pickupLocation} → ${o.deliveryLocation} (${o.weight} ${o.unitName})`}
              />
            </List.Item>
          )}
        />
      </Modal>
    </div>
  );
}

export default ShipmentCalendarView;
