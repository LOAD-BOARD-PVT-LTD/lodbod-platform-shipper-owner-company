"use client";

import React, { useEffect, useState } from "react";
import {
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Slider,
  Space,
  Spin,
  Typography,
} from "antd";
import { useRouter } from "next/navigation";
import type { GeoCoordinate } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import MapCanvas from "@/features/shared/components/MapCanvas";
import PageHeader from "@/features/shared/components/PageHeader";
import { fleetApi } from "../../api/fleetApi";
import { appMessage as message } from "@/core/theme/feedback";

export function VirtualCheckpointFormView({ checkpointId }: { checkpointId?: string }) {
  const router = useRouter();
  const [form] = Form.useForm();
  const isEdit = Boolean(checkpointId);

  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [resolvedAddress, setResolvedAddress] = useState<string>("");

  const lat = (Form.useWatch("latitude", form) as number | undefined) ?? 27.6902;
  const lng = (Form.useWatch("longitude", form) as number | undefined) ?? 85.2073;
  const radiusMeters =
    (Form.useWatch("radiusMeters", form) as number | undefined) ?? 350;
  const name = (Form.useWatch("name", form) as string | undefined) || "Checkpoint";

  useEffect(() => {
    if (!checkpointId) {
      form.setFieldsValue({
        latitude: 27.6902,
        longitude: 85.2073,
        radiusMeters: 350,
        status: "ACTIVE",
      });
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const res = await fleetApi.getCheckpoint(checkpointId);
        if (active && res.success && res.data) {
          form.setFieldsValue(res.data);
          const geoRes = await fleetApi.reverseGeocodeBatch([
            { lat: res.data.latitude, lng: res.data.longitude },
          ]);
          if (active && geoRes.success && geoRes.data?.[0]?.label) {
            setResolvedAddress(geoRes.data[0].label);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [checkpointId, form]);

  const handleMapClick = async (coord: GeoCoordinate) => {
    form.setFieldsValue({
      latitude: Number(coord.lat.toFixed(6)),
      longitude: Number(coord.lng.toFixed(6)),
    });
    const geoRes = await fleetApi.reverseGeocodeBatch([coord]);
    if (geoRes.success && geoRes.data?.[0]?.label) {
      setResolvedAddress(geoRes.data[0].label);
    }
  };

  const handleFinish = async (values: {
    name: string;
    latitude: number;
    longitude: number;
    radiusMeters: number;
    status: "ACTIVE" | "INACTIVE";
  }) => {
    setSubmitting(true);
    try {
      const res = isEdit
        ? await fleetApi.updateCheckpoint(checkpointId!, values)
        : await fleetApi.createCheckpoint(values);
      if (res.success) {
        message.success(
          isEdit ? "Virtual checkpoint updated" : "Virtual checkpoint created"
        );
        router.push("/virtual-checkpoint");
      } else {
        message.error(res.error?.message || "Failed to save checkpoint");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={isEdit ? "Edit Virtual Checkpoint" : "Create Virtual Checkpoint"}
        subtitle="Click anywhere on the Leaflet map to place the geofence center and adjust its radius"
        backHref="/virtual-checkpoint"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Virtual Checkpoints", href: "/virtual-checkpoint" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10}>
          <Spin spinning={loading}><Card
            title="Checkpoint Configuration"
            style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}
          >
            <Form form={form} layout="vertical" onFinish={(vals) => void handleFinish(vals)}>
              <Form.Item
                name="name"
                label="Checkpoint Name"
                rules={[{ required: true, message: "Checkpoint name is required" }]}
              >
                <Input placeholder="e.g. Thankot Weighbridge Checkpost" />
              </Form.Item>

              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item
                    name="latitude"
                    label="Latitude"
                    rules={[{ required: true, message: "Latitude required" }]}
                  >
                    <InputNumber style={{ width: "100%" }} step={0.0001} />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="longitude"
                    label="Longitude"
                    rules={[{ required: true, message: "Longitude required" }]}
                  >
                    <InputNumber style={{ width: "100%" }} step={0.0001} />
                  </Form.Item>
                </Col>
              </Row>

              {resolvedAddress && (
                <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
                  Resolved Area: <strong>{resolvedAddress}</strong>
                </Typography.Paragraph>
              )}

              <Form.Item
                name="radiusMeters"
                label={`Geofence Radius (${radiusMeters} meters)`}
                rules={[{ required: true, message: "Radius is required" }]}
              >
                <Slider
                  min={50}
                  max={3000}
                  step={50}
                  value={radiusMeters}
                  onChange={(val) => form.setFieldValue("radiusMeters", val)}
                />
              </Form.Item>

              <Form.Item name="status" label="Status">
                <Select
                  options={[
                    { label: "Active", value: "ACTIVE" },
                    { label: "Inactive", value: "INACTIVE" },
                  ]}
                />
              </Form.Item>

              <Space style={{ display: "flex", justifyContent: "flex-end" }}>
                <Button onClick={() => router.push("/virtual-checkpoint")}>Cancel</Button>
                <Button type="primary" htmlType="submit" loading={submitting}>
                  {isEdit ? "Update Checkpoint" : "Create Checkpoint"}
                </Button>
              </Space>
            </Form>
          </Card></Spin>
        </Col>

        <Col xs={24} lg={14}>
          <Card
            title="Interactive Geofence Radius Map (Click to Place Pin)"
            style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}
          >
            <MapCanvas
              center={{ lat, lng }}
              zoom={13}
              height={460}
              onMapClick={(c) => void handleMapClick(c)}
              markers={[
                {
                  id: "cp-pin",
                  lat,
                  lng,
                  title: name,
                  subtitle: `Radius: ${radiusMeters}m`,
                  color: color.PRIMARY,
                },
              ]}
              checkpoints={[
                {
                  id: Number(checkpointId ?? 0),
                  name,
                  lat,
                  lng,
                  radiusMeters,
                },
              ]}
            />
          </Card>
        </Col>
      </Row>
    </div>
  );
}

export default VirtualCheckpointFormView;
