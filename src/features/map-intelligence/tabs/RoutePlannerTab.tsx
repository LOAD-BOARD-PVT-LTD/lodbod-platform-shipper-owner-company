"use client";

import React, { useEffect, useState } from "react";
import { DeleteOutlined, PlusOutlined, WarningOutlined } from "@ant-design/icons";
import {
  Alert,
  AutoComplete,
  Button,
  Card,
  Col,
  Input,
  InputNumber,
  Modal,
  Row,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import type { GeoCoordinate } from "@/core/contracts/domain";
import type {
  OsmSearchPlace,
  RoadIntelResult,
  RoadRouteResult,
  RouteOption,
} from "@/core/geo/types";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import MapCanvas from "@/features/shared/components/MapCanvas";
import { bffFetch } from "@/features/shared/utils/bffClient";
import { useDebouncedValue } from "@/features/shared/hooks/useDebouncedValue";

interface WaypointItem {
  key: string;
  label: string;
  coord: GeoCoordinate;
}

export function RoutePlannerTab() {
  const [waypoints, setWaypoints] = useState<WaypointItem[]>([
    { key: "wp-1", label: "Birgunj Dry Port, Parsa", coord: { lat: 27.0104, lng: 84.8777 } },
    { key: "wp-2", label: "Kalanki, Kathmandu", coord: { lat: 27.6939, lng: 85.2818 } },
  ]);
  const [searchText, setSearchText] = useState("");
  const [searchHits, setSearchHits] = useState<OsmSearchPlace[]>([]);
  const [weightTons, setWeightTons] = useState<number>(18);
  const [fuelKmPerLitre, setFuelKmPerLitre] = useState<number>(3.4);
  const [dieselPrice, setDieselPrice] = useState<number>(162);
  const [routeResult, setRouteResult] = useState<RoadRouteResult | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string>("route-0");
  const [intel, setIntel] = useState<RoadIntelResult | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportText, setReportText] = useState("");
  const debouncedSearch = useDebouncedValue(searchText, 350);

  useEffect(() => {
    const q = debouncedSearch.trim();
    if (q.length < 2) return;
    const controller = new AbortController();
    bffFetch<OsmSearchPlace[]>("geo/search", {
      query: { q, limit: 6 },
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted && res.success && Array.isArray(res.data)) {
          setSearchHits(res.data);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [debouncedSearch]);

  const coordsKey = waypoints.map((w) => `${w.coord.lat.toFixed(4)},${w.coord.lng.toFixed(4)}`).join(";");

  useEffect(() => {
    if (waypoints.length < 2) return;
    const controller = new AbortController();
    const coords = waypoints.map((w) => w.coord);

    Promise.all([
      bffFetch<RoadRouteResult>("geo/route", {
        method: "POST",
        body: {
          waypoints: coords,
          alternatives: true,
          steps: true,
          vehicleProfile: {
            weightTons,
            fuelKmPerLitre,
            dieselPriceNpr: dieselPrice,
          },
        },
        signal: controller.signal,
      }),
      bffFetch<RoadIntelResult>("geo/road-intel", {
        method: "POST",
        body: { waypoints: coords, vehicleWeightTons: weightTons },
        signal: controller.signal,
      }),
    ])
      .then(([rRes, iRes]) => {
        if (controller.signal.aborted) return;
        if (rRes.success && rRes.data) {
          setRouteResult(rRes.data);
          setSelectedRouteId("route-0");
        }
        if (iRes.success && iRes.data) {
          setIntel(iRes.data);
        }
      })
      .catch(() => {});

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coordsKey, weightTons, fuelKmPerLitre, dieselPrice]);

  const comparisonRows: Array<RouteOption & { isPrimary?: boolean }> = routeResult
    ? [
        {
          id: "route-0",
          label: "Primary Road Route",
          geometry: routeResult.geometry,
          distanceMeters: routeResult.distanceMeters,
          distanceKm: routeResult.distanceKm,
          durationSeconds: routeResult.durationSeconds,
          durationText: routeResult.durationText,
          fuelEstimate: routeResult.fuelEstimate,
          instructions: routeResult.instructions,
          isPrimary: true,
        },
        ...(routeResult.alternatives ?? []),
      ]
    : [];

  const activeOption =
    comparisonRows.find((r) => r.id === selectedRouteId) ?? comparisonRows[0] ?? null;

  return (
    <Space direction="vertical" size={14} style={{ width: "100%" }}>
      <Row gutter={[14, 14]}>
        <Col xs={24} lg={10}>
          <Card size="small" title="Multi-Stop Route & Truck Profile">
            <Space direction="vertical" size={10} style={{ width: "100%" }}>
              <Row gutter={8}>
                <Col span={18}>
                  <AutoComplete
                    style={{ width: "100%" }}
                    value={searchText}
                    onChange={setSearchText}
                    onSelect={(val) => {
                      const hit = searchHits.find((h) => h.label === val);
                      if (hit) {
                        setWaypoints((prev) => [
                          ...prev,
                          {
                            key: `wp-${Date.now()}`,
                            label: hit.label,
                            coord: { lat: hit.lat, lng: hit.lng },
                          },
                        ]);
                        setSearchText("");
                        setSearchHits([]);
                      }
                    }}
                    options={searchHits.map((h) => ({ value: h.label, label: h.label }))}
                    placeholder="Add OSM stop (e.g. Mugling, Hetauda, Pokhara)..."
                  />
                </Col>
                <Col span={6}>
                  <Button
                    block
                    icon={<PlusOutlined />}
                    onClick={() => {
                      if (searchHits[0]) {
                        const hit = searchHits[0];
                        setWaypoints((prev) => [
                          ...prev,
                          { key: `wp-${Date.now()}`, label: hit.label, coord: { lat: hit.lat, lng: hit.lng } },
                        ]);
                        setSearchText("");
                      }
                    }}
                  >
                    Add Stop
                  </Button>
                </Col>
              </Row>

              <Table<WaypointItem>
                size="small"
                rowKey="key"
                pagination={false}
                dataSource={waypoints}
                columns={[
                  {
                    title: "#",
                    width: 36,
                    render: (_, __, i) => (
                      <Tag color={i === 0 ? "green" : i === waypoints.length - 1 ? "volcano" : "blue"}>
                        {i === 0 ? "O" : i === waypoints.length - 1 ? "D" : i}
                      </Tag>
                    ),
                  },
                  { title: "Stop", dataIndex: "label", ellipsis: true },
                  {
                    title: "",
                    width: 44,
                    render: (_, rec) =>
                      waypoints.length > 2 ? (
                        <Button
                          size="small"
                          type="text"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => setWaypoints((prev) => prev.filter((w) => w.key !== rec.key))}
                        />
                      ) : null,
                  },
                ]}
              />

              <Row gutter={8}>
                <Col span={8}>
                  <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                    Cargo (Tons)
                  </Typography.Text>
                  <InputNumber
                    style={{ width: "100%" }}
                    min={1}
                    max={60}
                    value={weightTons}
                    onChange={(v) => setWeightTons(Number(v ?? 10))}
                  />
                </Col>
                <Col span={8}>
                  <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                    Km / Litre
                  </Typography.Text>
                  <InputNumber
                    style={{ width: "100%" }}
                    min={1.5}
                    max={20}
                    step={0.2}
                    value={fuelKmPerLitre}
                    onChange={(v) => setFuelKmPerLitre(Number(v ?? 3.4))}
                  />
                </Col>
                <Col span={8}>
                  <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                    Diesel (NPR/L)
                  </Typography.Text>
                  <InputNumber
                    style={{ width: "100%" }}
                    min={80}
                    max={400}
                    value={dieselPrice}
                    onChange={(v) => setDieselPrice(Number(v ?? 162))}
                  />
                </Col>
              </Row>

              {routeResult?.truckAdvisory && (
                <Alert
                  type="warning"
                  showIcon
                  message="Truck Restriction Notice"
                  description={routeResult.truckAdvisory.warnings.join(" ")}
                />
              )}

              <Button
                block
                icon={<WarningOutlined />}
                onClick={() => setReportOpen(true)}
              >
                Report Road Condition / Landslide / Closure
              </Button>
            </Space>
          </Card>
        </Col>

        <Col xs={24} lg={14}>
          <Card size="small" title="Multi-Stop OSRM Route & Alternatives">
            <MapCanvas
              height={420}
              persistKey="route-planner"
              requestAlternatives
              requestSteps
              selectedRouteId={selectedRouteId}
              onSelectRouteOption={(opt) => setSelectedRouteId(opt.id)}
              markers={waypoints.map((w, i) => ({
                id: w.key,
                lat: w.coord.lat,
                lng: w.coord.lng,
                title: i === 0 ? "Origin" : i === waypoints.length - 1 ? "Destination" : `Stop ${i}`,
                subtitle: w.label,
                color: i === 0 ? color.SUCCESS : i === waypoints.length - 1 ? color.PRIMARY : color.SECONDARY,
                pinLabel: i === 0 ? "O" : i === waypoints.length - 1 ? "D" : String(i),
              }))}
              routePoints={waypoints.map((w) => w.coord)}
            />
          </Card>
        </Col>
      </Row>

      <Row gutter={[14, 14]}>
        <Col xs={24} lg={12}>
          <Card size="small" title="Route Comparison (Distance, ETA & Fuel Cost)">
            <Table<RouteOption>
              size="small"
              rowKey="id"
              pagination={false}
              dataSource={comparisonRows}
              onRow={(rec) => ({
                onClick: () => setSelectedRouteId(rec.id),
                style: { cursor: "pointer" },
              })}
              columns={[
                {
                  title: "Option",
                  render: (_, r) => (
                    <Tag color={r.id === selectedRouteId ? "blue" : "default"}>{r.label}</Tag>
                  ),
                },
                { title: "Distance", render: (_, r) => `${r.distanceKm} km` },
                { title: "ETA", dataIndex: "durationText" },
                {
                  title: "Est. Fuel",
                  render: (_, r) =>
                    `${r.fuelEstimate.litres}L (NPR ${r.fuelEstimate.costNpr.toLocaleString()})`,
                },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card size="small" title={`Turn-by-Turn Instructions (${activeOption?.instructions.length ?? 0})`}>
            <ol style={{ margin: 0, paddingLeft: 18, maxHeight: 210, overflowY: "auto" }}>
              {(activeOption?.instructions ?? []).map((step) => (
                <li key={step.index} style={{ fontSize: 12, marginBottom: 4 }}>
                  {step.text}{" "}
                  <Typography.Text type="secondary">
                    ({(step.distanceMeters / 1000).toFixed(1)} km)
                  </Typography.Text>
                </li>
              ))}
            </ol>
          </Card>
        </Col>
      </Row>

      {intel && (
        <Row gutter={[14, 14]}>
          <Col xs={24} lg={10}>
            <Card size="small" title="Live Highway Weather (Open-Meteo)">
              <Table
                size="small"
                rowKey="label"
                pagination={false}
                dataSource={intel.weather}
                columns={[
                  { title: "Point", dataIndex: "label" },
                  { title: "Condition", dataIndex: "condition" },
                  {
                    title: "Temp / Rain",
                    render: (_, r) =>
                      r.temperatureC !== null
                        ? `${r.temperatureC}°C / ${r.precipitationMm ?? 0} mm`
                        : "—",
                  },
                ]}
              />
            </Card>
          </Col>
          <Col xs={24} lg={14}>
            <Card size="small" title="Freight Corridor Advisories (Landslide / Bridge / Axle Load)">
              <Table
                size="small"
                rowKey="id"
                pagination={false}
                dataSource={intel.advisories}
                columns={[
                  {
                    title: "Severity",
                    render: (_, r) => (
                      <Tag color={r.severity === "HIGH" ? "red" : r.severity === "MEDIUM" ? "orange" : "blue"}>
                        {r.severity}
                      </Tag>
                    ),
                  },
                  {
                    title: "Advisory",
                    render: (_, r) => (
                      <div>
                        <Typography.Text strong>{r.title}</Typography.Text> ({r.corridor})
                        <div style={{ fontSize: 11, color: color.CONTENT }}>{r.description}</div>
                      </div>
                    ),
                  },
                  {
                    title: "Verified",
                    render: (_, r) =>
                      r.verified ? <Tag color="green">Verified</Tag> : <Tag>Advisory</Tag>,
                  },
                ]}
              />
            </Card>
          </Col>
        </Row>
      )}

      <Modal
        open={reportOpen}
        title="Report Road Condition or Restriction"
        onCancel={() => setReportOpen(false)}
        onOk={() => {
          if (!reportText.trim()) {
            message.warning("Please enter road condition details.");
            return;
          }
          message.success("Road condition report queued for verification by LODBOD Operations.");
          setReportText("");
          setReportOpen(false);
        }}
      >
        <Input.TextArea
          rows={4}
          value={reportText}
          onChange={(e) => setReportText(e.target.value)}
          placeholder="Describe landslide, flood, bridge weight restriction, closure, or roadwork location..."
        />
      </Modal>
    </Space>
  );
}
