"use client";

import React, { useMemo, useState } from "react";
import { Badge, Button, Calendar, Card, Modal, Space, Table, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { useRouter } from "next/navigation";
import type { TripDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import NepaliDateInput, { convertAdToBs } from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";

export function TripScheduleView({ initialTrips }: { initialTrips: TripDto[] }) {
  const router = useRouter();
  const [selectedDate, setSelectedDate] = useState<string>(dayjs().format("YYYY-MM-DD"));
  const [modalTrips, setModalTrips] = useState<TripDto[] | null>(null);
  const [modalDateLabel, setModalDateLabel] = useState<string>("");

  const tripsByDate = useMemo(() => {
    const map = new Map<string, TripDto[]>();
    for (const t of initialTrips) {
      const key = dayjs(t.scheduledDate || t.createdAt).format("YYYY-MM-DD");
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }
    return map;
  }, [initialTrips]);

  const openDateModal = (dateStr: string) => {
    const bs = convertAdToBs(dateStr);
    setModalDateLabel(bs ? `${dateStr} (${bs} BS)` : dateStr);
    setModalTrips(tripsByDate.get(dateStr) ?? []);
  };

  const cellRender = (current: Dayjs) => {
    const key = current.format("YYYY-MM-DD");
    const dayTrips = tripsByDate.get(key) ?? [];
    if (dayTrips.length === 0) return null;

    return (
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {dayTrips.slice(0, 3).map((t) => (
          <li key={t.tripId} style={{ marginBottom: 2 }}>
            <Badge
              status={t.status === "completed" ? "success" : "processing"}
              text={
                <span style={{ fontSize: 11 }}>
                  {t.tripCode} • {t.vehicleNumber}
                </span>
              }
            />
          </li>
        ))}
        {dayTrips.length > 3 && (
          <li style={{ fontSize: 11, color: color.PRIMARY }}>
            +{dayTrips.length - 3} more
          </li>
        )}
      </ul>
    );
  };

  const modalColumns: ColumnsType<TripDto> = [
    {
      title: "Trip Code",
      dataIndex: "tripCode",
      key: "tripCode",
      render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
    },
    {
      title: "Vehicle No.",
      dataIndex: "vehicleNumber",
      key: "vehicleNumber",
    },
    {
      title: "Driver",
      dataIndex: "driverName",
      key: "driverName",
    },
    {
      title: "From",
      key: "from",
      render: (_, r) => r.pickupLabel || r.pickupLocation,
    },
    {
      title: "To",
      key: "to",
      render: (_, r) => r.deliveryLabel || r.deliveryLocation,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (val: string) => <StatusTag status={val} />,
    },
    {
      title: "Action",
      key: "action",
      render: (_, r) => (
        <Button
          type="link"
          style={{ color: color.PRIMARY, fontWeight: 600 }}
          onClick={() => router.push(`/trip/details/${r.tripId}`)}
        >
          View Details
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Trip Schedule Calendar"
        subtitle="Inspect scheduled and active trips by AD / BS date"
        backHref="/trip"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Trips", href: "/trip" },
          { title: "Schedule" },
        ]}
        extra={
          <Space>
            <div style={{ width: 260 }}>
              <NepaliDateInput
                value={selectedDate}
                onChange={(ad) => {
                  if (ad) {
                    setSelectedDate(ad);
                    openDateModal(ad);
                  }
                }}
                placeholder="Jump to AD / BS date"
              />
            </div>
            <Button type="primary" onClick={() => router.push("/trip/create")}>
              Schedule New Trip
            </Button>
          </Space>
        }
      />

      <Card style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}>
        <Calendar
          value={dayjs(selectedDate)}
          cellRender={(date, info) => (info.type === "date" ? cellRender(date) : null)}
          onSelect={(date, info) => {
            const formatted = date.format("YYYY-MM-DD");
            setSelectedDate(formatted);
            if (info.source === "date") {
              openDateModal(formatted);
            }
          }}
        />
      </Card>

      <Modal
        open={modalTrips !== null}
        title={`Scheduled Trips — ${modalDateLabel}`}
        width={900}
        onCancel={() => setModalTrips(null)}
        footer={[
          <Button key="close" onClick={() => setModalTrips(null)}>
            Close
          </Button>,
        ]}
        centered
      >
        <Table<TripDto>
          rowKey="tripId"
          columns={modalColumns}
          dataSource={modalTrips ?? []}
          pagination={false}
          scroll={{ x: 760 }}
          locale={{ emptyText: "No trips scheduled for this date" }}
        />
      </Modal>
    </div>
  );
}

export default TripScheduleView;
