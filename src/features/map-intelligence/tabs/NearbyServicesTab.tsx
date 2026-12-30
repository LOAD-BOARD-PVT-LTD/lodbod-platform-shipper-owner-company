"use client";

import React, { useEffect, useState } from "react";
import { FlagOutlined } from "@ant-design/icons";
import {
  Button,
  Card,
  Checkbox,
  Col,
  Input,
  Modal,
  Row,
  Slider,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import type { GeoCoordinate } from "@/core/contracts/domain";
import type { LogisticsPoiCategory, LogisticsPoiItem } from "@/core/geo/types";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import MapCanvas from "@/features/shared/components/MapCanvas";
import { bffFetch } from "@/features/shared/utils/bffClient";

const ALL_CATEGORIES: Array<{ label: string; value: LogisticsPoiCategory }> = [
  { label: "Fuel", value: "fuel" },
  { label: "Truck Parking", value: "parking" },
  { label: "Workshops", value: "workshop" },
  { label: "Weighbridges", value: "weighbridge" },
  { label: "Rest Areas", value: "rest_area" },
  { label: "Restaurants", value: "restaurant" },
  { label: "Lodging", value: "lodging" },
  { label: "Warehouses", value: "warehouse" },
  { label: "Loading Bays", value: "loading" },
];

export function NearbyServicesTab() {
  const [center, setCenter] = useState<GeoCoordinate>({ lat: 27.6939, lng: 85.2818 });
  const [radiusMeters, setRadiusMeters] = useState(8000);
  const [categories, setCategories] = useState<LogisticsPoiCategory[]>([
    "fuel",
    "parking",
    "workshop",
    "weighbridge",
    "warehouse",
  ]);
  const [pois, setPois] = useState<LogisticsPoiItem[]>([]);
  const [reportTarget, setReportTarget] = useState<LogisticsPoiItem | null>(null);
  const [reportNote, setReportNote] = useState("");

  const catKey = [...categories].sort().join(",");

  useEffect(() => {
    if (categories.length === 0) return;
    const controller = new AbortController();
    bffFetch<LogisticsPoiItem[]>("geo/nearby-pois", {
      method: "POST",
      body: { lat: center.lat, lng: center.lng, radiusMeters, categories, limit: 25 },
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted && res.success && Array.isArray(res.data)) {
          setPois(res.data);
        }
      })
      .catch(() => {});
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center.lat, center.lng, radiusMeters, catKey]);

  return (
    <Space direction="vertical" size={14} style={{ width: "100%" }}>
      <Card size="small" title="OSM Overpass Nearby Logistics Services (Click map to move search center)">
        <Row gutter={[12, 10]} align="middle">
          <Col xs={24} md={16}>
            <Checkbox.Group
              value={categories}
              onChange={(vals) => setCategories(vals as LogisticsPoiCategory[])}
              options={ALL_CATEGORIES}
            />
          </Col>
          <Col xs={24} md={8}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Radius: {(radiusMeters / 1000).toFixed(1)} km
            </Typography.Text>
            <Slider min={1000} max={25000} step={1000} value={radiusMeters} onChange={setRadiusMeters} />
          </Col>
        </Row>
      </Card>

      <Row gutter={[14, 14]}>
        <Col xs={24} lg={14}>
          <Card size="small" title={`Facilities Map (${pois.length} found)`}>
            <MapCanvas
              center={center}
              zoom={11}
              height={420}
              persistKey="nearby-services"
              pois={pois}
              checkpoints={[
                {
                  id: 8888,
                  name: "Search Radius",
                  lat: center.lat,
                  lng: center.lng,
                  radiusMeters,
                },
              ]}
              markers={[
                {
                  id: "poi-center",
                  lat: center.lat,
                  lng: center.lng,
                  title: "Search Center",
                  color: color.SECONDARY,
                  pinLabel: "C",
                },
              ]}
              onMapClick={setCenter}
            />
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card size="small" title="Nearby Facilities">
            <Table<LogisticsPoiItem>
              size="small"
              rowKey="id"
              pagination={{ pageSize: 7 }}
              locale={{
                emptyText: "No nearby OpenStreetMap facilities found for selected filters.",
              }}
              dataSource={pois}
              columns={[
                {
                  title: "Facility",
                  render: (_, r) => (
                    <div>
                      <Typography.Text strong>{r.name}</Typography.Text>
                      <div style={{ fontSize: 11, color: color.CONTENT }}>
                        <Tag style={{ marginRight: 4 }}>{r.category.replace("_", " ")}</Tag>
                        OSM Live
                      </div>
                    </div>
                  ),
                },
                {
                  title: "Dist",
                  width: 72,
                  render: (_, r) => `${(r.distanceMeters / 1000).toFixed(1)} km`,
                },
                {
                  title: "",
                  width: 44,
                  render: (_, r) => (
                    <Button
                      size="small"
                      type="text"
                      icon={<FlagOutlined />}
                      onClick={() => setReportTarget(r)}
                    />
                  ),
                },
              ]}
            />
          </Card>
        </Col>
      </Row>

      <Modal
        open={Boolean(reportTarget)}
        title={`Report Facility Issue — ${reportTarget?.name ?? ""}`}
        onCancel={() => setReportTarget(null)}
        onOk={() => {
          message.success("Facility correction report submitted.");
          setReportNote("");
          setReportTarget(null);
        }}
      >
        <Input.TextArea
          rows={3}
          value={reportNote}
          onChange={(e) => setReportNote(e.target.value)}
          placeholder="Closed permanently, wrong location, inaccurate hours, etc."
        />
      </Modal>
    </Space>
  );
}
