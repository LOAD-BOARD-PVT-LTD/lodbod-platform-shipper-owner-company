"use client";

import React, { useEffect, useMemo, useState } from "react";
import { BellOutlined, SaveOutlined, SendOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Input,
  Radio,
  Row,
  Select,
  Space,
  Tabs,
  Tag,
  Typography,
} from "antd";
import { appMessage as message } from "@/core/theme/feedback";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";

export type NotificationAudienceType = "shipper" | "driver" | "vehicle_owner";

const NOTIFICATION_TEMPLATES: Record<
  NotificationAudienceType,
  Array<{ title: string; defaultMessage: string; tags: string[] }>
> = {
  shipper: [
    {
      title: "Incoming offers",
      defaultMessage:
        "New carrier bid of {{bidAmount}} received for order {{orderCode}} ({{pickupLocation}} -> {{deliveryLocation}}).",
      tags: ["orderCode", "bidAmount", "pickupLocation", "deliveryLocation", "carrierName"],
    },
    {
      title: "Confirmation of Order",
      defaultMessage:
        "Your order {{orderCode}} has been confirmed with vehicle {{vehicleNumber}}.",
      tags: ["orderCode", "vehicleNumber", "driverName", "pickupDate"],
    },
    {
      title: "Pickup & Drop Updates",
      defaultMessage:
        "Trip {{tripCode}} for order {{orderCode}} has updated status: {{tripStatus}}.",
      tags: ["tripCode", "orderCode", "tripStatus", "currentLocation"],
    },
    {
      title: "Vehicle Details Changes",
      defaultMessage:
        "Vehicle assignment for {{orderCode}} changed to {{vehicleNumber}} (Driver: {{driverName}}).",
      tags: ["orderCode", "vehicleNumber", "driverName", "driverContact"],
    },
    {
      title: "Selection Details",
      defaultMessage:
        "Bid {{bidId}} accepted for {{orderCode}}. Dispatch scheduled on {{pickupDate}}.",
      tags: ["bidId", "orderCode", "pickupDate", "offerPrice"],
    },
  ],
  vehicle_owner: [
    {
      title: "Overload Occurrences",
      defaultMessage:
        "Overload alert detected on {{vehicleNumber}} during trip {{tripCode}}.",
      tags: ["vehicleNumber", "tripCode", "weight", "limit"],
    },
    {
      title: "Commencement and Completion of Trips",
      defaultMessage:
        "Trip {{tripCode}} ({{vehicleNumber}}) is now {{tripStatus}}.",
      tags: ["tripCode", "vehicleNumber", "tripStatus", "driverName"],
    },
    {
      title: "Update Regarding Bid Orders",
      defaultMessage: "Update on bid for order {{orderCode}}: {{bidStatus}}.",
      tags: ["orderCode", "bidStatus", "bidAmount", "shipperName"],
    },
    {
      title: "Checkpoint Entries",
      defaultMessage:
        "Vehicle {{vehicleNumber}} entered virtual checkpoint {{checkpointName}}.",
      tags: ["vehicleNumber", "checkpointName", "timestamp"],
    },
    {
      title: "Over speeding Incidents",
      defaultMessage:
        "Overspeed alert: {{vehicleNumber}} recorded {{speed}} km/h (limit {{speedLimit}} km/h).",
      tags: ["vehicleNumber", "speed", "speedLimit", "location"],
    },
    {
      title: "Virtual Checkpoints Pass",
      defaultMessage:
        "{{vehicleNumber}} passed checkpoint {{checkpointName}} at {{timestamp}}.",
      tags: ["vehicleNumber", "checkpointName", "timestamp"],
    },
    {
      title: "Changes in Vehicle Status",
      defaultMessage: "Vehicle {{vehicleNumber}} status changed to {{vehicleStatus}}.",
      tags: ["vehicleNumber", "vehicleStatus"],
    },
    {
      title: "Change of Driver",
      defaultMessage:
        "Driver for {{vehicleNumber}} updated to {{driverName}} ({{driverContact}}).",
      tags: ["vehicleNumber", "driverName", "driverContact"],
    },
    {
      title: "Subscription Expirations",
      defaultMessage:
        "Subscription for {{vehicleNumber}} expires on {{expiryDate}}.",
      tags: ["vehicleNumber", "planName", "expiryDate"],
    },
    {
      title: "Insurance Expiry",
      defaultMessage:
        "Insurance document for {{vehicleNumber}} expires on {{expiryDate}}.",
      tags: ["vehicleNumber", "expiryDate"],
    },
    {
      title: "Bluebook Expiry",
      defaultMessage:
        "Bluebook renewal for {{vehicleNumber}} is due on {{expiryDate}}.",
      tags: ["vehicleNumber", "expiryDate"],
    },
    {
      title: "Check Pass Expiry",
      defaultMessage:
        "Fitness/Check Pass for {{vehicleNumber}} expires on {{expiryDate}}.",
      tags: ["vehicleNumber", "expiryDate"],
    },
    {
      title: "Route Permit Expiry",
      defaultMessage:
        "Route permit for {{vehicleNumber}} expires on {{expiryDate}}.",
      tags: ["vehicleNumber", "expiryDate"],
    },
    {
      title: "Other Document Expiry",
      defaultMessage:
        "Compliance document for {{vehicleNumber}} expires on {{expiryDate}}.",
      tags: ["vehicleNumber", "documentName", "expiryDate"],
    },
  ],
  driver: [
    {
      title: "License Expiry",
      defaultMessage:
        "Reminder: Your driving license {{licenseNumber}} expires on {{expiryDate}}.",
      tags: ["driverName", "licenseNumber", "expiryDate"],
    },
    {
      title: "Trip Creation",
      defaultMessage:
        "New trip {{tripCode}} assigned from {{pickupLocation}} to {{deliveryLocation}}.",
      tags: ["tripCode", "pickupLocation", "deliveryLocation", "vehicleNumber"],
    },
    {
      title: "Vehicle State and Trip Information Update",
      defaultMessage:
        "Trip {{tripCode}} status updated to {{tripStatus}} for vehicle {{vehicleNumber}}.",
      tags: ["tripCode", "tripStatus", "vehicleNumber"],
    },
    {
      title: "Assigned Driver",
      defaultMessage:
        "You have been assigned to vehicle {{vehicleNumber}} by {{vehicleOwnerName}}.",
      tags: ["driverName", "vehicleNumber", "vehicleOwnerName"],
    },
    {
      title: "Driver Replacement",
      defaultMessage:
        "Driver assignment updated for trip {{tripCode}} on {{vehicleNumber}}.",
      tags: ["tripCode", "vehicleNumber", "driverName"],
    },
  ],
};

const SAMPLE_TAG_VALUES: Record<string, string> = {
  orderCode: "ORD-2026-0902",
  bidAmount: "NPR 79,500",
  pickupLocation: "Hetauda Industrial Area",
  deliveryLocation: "Pokhara Industrial Estate",
  carrierName: "Narayani Freight Carriers",
  vehicleNumber: "Ba Pra-01-004-Kha-9104",
  driverName: "Suman Tamang",
  driverContact: "9841556677",
  pickupDate: "2026-12-27",
  tripCode: "TRP-2026-0702",
  tripStatus: "en_route",
  currentLocation: "Mugling Highway",
  bidId: "7001",
  offerPrice: "NPR 82,000",
  weight: "19.5 Ton",
  limit: "18 Ton",
  bidStatus: "ACCEPTED",
  shipperName: "Himalayan Cement",
  checkpointName: "Thankot Weighbridge",
  timestamp: "10:42 AM",
  speed: "74",
  speedLimit: "65",
  location: "Naubise",
  vehicleStatus: "EN_ROUTE",
  planName: "Gold",
  expiryDate: "2027-02-28",
  documentName: "Pollution Certificate",
  licenseNumber: "03-04-00981234",
  vehicleOwnerName: "Narayani Freight Carriers",
};

export function CustomizedNotificationView({
  audience,
}: {
  audience: NotificationAudienceType;
}) {
  const templates = NOTIFICATION_TEMPLATES[audience];
  const [activeTitle, setActiveTitle] = useState(templates[0].title);
  const [messagesMap, setMessagesMap] = useState<Record<string, string>>(() =>
    Object.fromEntries(templates.map((t) => [t.title, t.defaultMessage]))
  );
  const [remoteTagsMap, setRemoteTagsMap] = useState<Record<string, string[]>>({});
  const [targetScope, setTargetScope] = useState<"ALL" | "SELECTED">("ALL");
  const [recipients, setRecipients] = useState<Array<{ label: string; value: number }>>([]);
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.title === activeTitle) ?? templates[0],
    [templates, activeTitle]
  );

  // Fetch dynamic tags and saved message from GET notification/tags
  useEffect(() => {
    let active = true;
    const loadTags = async () => {
      const apiType = audience === "vehicle_owner" ? "vehicle_owner" : audience;
      const res = await bffProxy<unknown>("notification/tags", {
        query: { type: apiType, title: activeTitle },
      });
      if (!active || !res.success || !res.data) return;

      if (Array.isArray(res.data)) {
        const stringTags = res.data.filter((t): t is string => typeof t === "string");
        if (stringTags.length > 0) {
          setRemoteTagsMap((prev) => ({ ...prev, [activeTitle]: stringTags }));
          return;
        }
        const matchedObj = res.data.find(
          (item): item is Record<string, unknown> =>
            Boolean(item) &&
            typeof item === "object" &&
            String((item as Record<string, unknown>).title ?? "") === activeTitle
        );
        if (matchedObj) {
          if (Array.isArray(matchedObj.tags)) {
            setRemoteTagsMap((prev) => ({
              ...prev,
              [activeTitle]: (matchedObj.tags as unknown[]).map(String),
            }));
          }
          if (typeof matchedObj.message === "string" && matchedObj.message.trim()) {
            setMessagesMap((prev) => ({ ...prev, [activeTitle]: String(matchedObj.message) }));
          }
        }
      } else if (typeof res.data === "object") {
        const obj = res.data as Record<string, unknown>;
        if (Array.isArray(obj.tags)) {
          setRemoteTagsMap((prev) => ({
            ...prev,
            [activeTitle]: (obj.tags as unknown[]).map(String),
          }));
        }
        if (typeof obj.message === "string" && obj.message.trim()) {
          setMessagesMap((prev) => ({ ...prev, [activeTitle]: String(obj.message) }));
        }
      }
    };
    void loadTags();
    return () => {
      active = false;
    };
  }, [audience, activeTitle]);

  useEffect(() => {
    const loadRecipients = async () => {
      if (audience === "shipper") {
        const res = await bffProxy<unknown>("users/shipper/list");
        if (res.success && res.data) {
          setRecipients(
            unwrapList<Record<string, unknown>>(res.data, ["shippers", "data", "items"]).map(
              (s) => ({
                label: `${String(s.companyName ?? s.firstName ?? "Shipper")} (${String(s.contactNumber ?? "")})`,
                value: Number(s.userId ?? s.shipperId ?? 0),
              })
            )
          );
        }
      } else if (audience === "driver") {
        const res = await bffProxy<unknown>("users/drivers");
        if (res.success && res.data) {
          setRecipients(
            unwrapList<Record<string, unknown>>(res.data, ["drivers", "data", "items"]).map(
              (d) => ({
                label: `${String(d.fullName ?? ([d.firstName, d.lastName].filter(Boolean).join(" ") || "Driver"))} (${String(d.contactNumber ?? "")})`,
                value: Number(d.userId ?? d.driverId ?? 0),
              })
            )
          );
        }
      } else {
        const res = await bffProxy<unknown>("auth/vehicle-owners");
        if (res.success && res.data) {
          setRecipients(
            unwrapList<Record<string, unknown>>(res.data, ["vehicleOwners", "data", "items"]).map(
              (o) => ({
                label: `${String(o.companyName ?? o.fullName ?? ([o.firstName, o.lastName].filter(Boolean).join(" ") || "Owner"))} (${String(o.contactNumber ?? "")})`,
                value: Number(o.userId ?? o.vehicleOwnerId ?? 0),
              })
            )
          );
        }
      }
    };
    void loadRecipients();
  }, [audience]);

  const activeTags = useMemo(() => {
    const remote = remoteTagsMap[activeTemplate.title] ?? [];
    return Array.from(new Set([...activeTemplate.tags, ...remote]));
  }, [activeTemplate, remoteTagsMap]);

  const currentText = messagesMap[activeTemplate.title] ?? "";

  const renderedPreview = useMemo(() => {
    return currentText.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
      return SAMPLE_TAG_VALUES[key] ?? `{{${key}}}`;
    });
  }, [currentText]);

  const insertTag = (tag: string) => {
    const next = `${currentText}${currentText.endsWith(" ") || currentText === "" ? "" : " "}{{${tag}}}`;
    setMessagesMap((prev) => ({ ...prev, [activeTemplate.title]: next }));
  };

  const handleSaveTemplate = async (dispatchAfter: boolean) => {
    if (!currentText.trim()) {
      message.warning("Please enter a notification message.");
      return;
    }
    setSaving(true);
    try {
      const tags = Array.from(currentText.matchAll(/\{\{(\w+)\}\}/g), (m) => `{{${m[1]}}}`);
      const saveRes = await bffProxy("notification/message", {
        method: "POST",
        body: {
          type: audience,
          title: activeTemplate.title,
          message: currentText,
          tags: Array.from(new Set(tags)),
          targetScope,
          recipientIds: targetScope === "SELECTED" ? selectedRecipientIds : undefined,
        },
      });
      if (!saveRes.success) {
        message.error(saveRes.error?.message ?? "Failed to save notification template.");
        return;
      }

      if (dispatchAfter) {
        const sendRes = await bffProxy("notification/send", {
          method: "POST",
          body: {
            type: audience,
            title: activeTemplate.title,
            message: renderedPreview,
            targetScope,
            recipientIds: targetScope === "SELECTED" ? selectedRecipientIds : undefined,
          },
        });
        if (sendRes.success) {
          message.success(`${activeTemplate.title} template saved & dispatched.`);
        } else {
          message.warning(
            sendRes.error?.message ?? "Template saved, but dispatch returned an error."
          );
        }
      } else {
        message.success(`${activeTemplate.title} notification template saved.`);
      }
    } finally {
      setSaving(false);
    }
  };

  const audienceTitle =
    audience === "shipper"
      ? "Shipper"
      : audience === "driver"
      ? "Driver"
      : "Vehicle Owner";

  return (
    <div>
      <PageHeader
        title={`Customized Notifications — ${audienceTitle}`}
        subtitle="Configure event templates, insert dynamic tags, and dispatch targeted alerts"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Customized Notifications" },
          { title: audienceTitle },
        ]}
      />

      <Card style={{ borderRadius: 12 }}>
        <Row gutter={[20, 20]}>
          <Col xs={24} md={8}>
            <Tabs
              tabPosition="left"
              activeKey={activeTitle}
              onChange={setActiveTitle}
              items={templates.map((t) => ({
                key: t.title,
                label: t.title,
              }))}
            />
          </Col>

          <Col xs={24} md={16}>
            <Space direction="vertical" size={16} style={{ width: "100%" }}>
              <div>
                <Typography.Title level={5} style={{ margin: 0 }}>
                  {activeTemplate.title}
                </Typography.Title>
                <Typography.Text style={{ color: "#606a71", fontSize: 13 }}>
                  Click any tag chip below to insert it into the message template.
                </Typography.Text>
              </div>

              <Form layout="vertical">
                <Form.Item label="Recipient Targeting">
                  <Radio.Group
                    value={targetScope}
                    onChange={(e) => setTargetScope(e.target.value)}
                  >
                    <Radio.Button value="ALL">All {audienceTitle}s</Radio.Button>
                    <Radio.Button value="SELECTED">Selected Recipients</Radio.Button>
                  </Radio.Group>
                </Form.Item>

                {targetScope === "SELECTED" && (
                  <Form.Item label={`Select ${audienceTitle} Recipients`}>
                    <Select
                      mode="multiple"
                      allowClear
                      placeholder={`Choose ${audienceTitle.toLowerCase()} accounts`}
                      options={recipients}
                      value={selectedRecipientIds}
                      onChange={setSelectedRecipientIds}
                    />
                  </Form.Item>
                )}

                <Form.Item label="Customize Message">
                  <Input.TextArea
                    rows={5}
                    value={currentText}
                    onChange={(e) =>
                      setMessagesMap((prev) => ({
                        ...prev,
                        [activeTemplate.title]: e.target.value,
                      }))
                    }
                    placeholder="Enter customized notification message..."
                  />
                </Form.Item>
              </Form>

              <div>
                <Typography.Text strong style={{ fontSize: 12, display: "block", marginBottom: 8 }}>
                  Tags:
                </Typography.Text>
                <Space wrap>
                  {activeTags.map((tag) => (
                    <Tag
                      key={tag}
                      color="orange"
                      style={{ cursor: "pointer" }}
                      onClick={() => insertTag(tag)}
                    >
                      + {`{{${tag}}}`}
                    </Tag>
                  ))}
                </Space>
              </div>

              <Alert
                type="info"
                showIcon
                icon={<BellOutlined />}
                message="Live Preview"
                description={renderedPreview}
              />

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <Button
                  onClick={() =>
                    setMessagesMap((prev) => ({
                      ...prev,
                      [activeTemplate.title]: activeTemplate.defaultMessage,
                    }))
                  }
                >
                  Cancel
                </Button>
                <Button
                  icon={<SaveOutlined />}
                  loading={saving}
                  onClick={() => void handleSaveTemplate(false)}
                >
                  Save
                </Button>
                <Button
                  type="primary"
                  icon={<SendOutlined />}
                  loading={saving}
                  onClick={() => void handleSaveTemplate(true)}
                >
                  Save &amp; Dispatch
                </Button>
              </div>
            </Space>
          </Col>
        </Row>
      </Card>
    </div>
  );
}

export default CustomizedNotificationView;
