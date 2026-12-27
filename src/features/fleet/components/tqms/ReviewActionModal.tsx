"use client";

import React, { useEffect } from "react";
import { Form, Input, Modal, Select } from "antd";
import type { PlateType } from "../../utils/plateNumber";

export type ReviewActionKind = "APPROVE" | "REJECT" | "EDIT_REQUEST";

export interface ReviewActionModalProps {
  open: boolean;
  action: ReviewActionKind;
  vehicleNumber?: string;
  plateType?: PlateType;
  loading?: boolean;
  onCancel: () => void;
  onSubmit: (values: {
    action: ReviewActionKind;
    reason?: string;
    requestedVehicleNumber?: string;
    plateType?: PlateType;
  }) => Promise<void> | void;
}

export function ReviewActionModal(props: ReviewActionModalProps) {
  if (!props.open) return null;
  return <ReviewActionModalContent {...props} />;
}

function ReviewActionModalContent({
  open,
  action,
  vehicleNumber,
  plateType = "PROVINCIAL",
  loading = false,
  onCancel,
  onSubmit,
}: ReviewActionModalProps) {
  const [form] = Form.useForm();

  useEffect(() => {
    form.resetFields();
    form.setFieldsValue({
      plateType,
      requestedVehicleNumber: vehicleNumber ?? "",
    });
  }, [plateType, vehicleNumber, form]);

  const title =
    action === "APPROVE"
      ? "Approve Vehicle"
      : action === "REJECT"
      ? "Reject Vehicle"
      : "Request Vehicle Edit";

  const handleOk = async () => {
    const values = await form.validateFields();
    await onSubmit({
      action,
      reason: values.reason?.trim(),
      requestedVehicleNumber: values.requestedVehicleNumber?.trim(),
      plateType: values.plateType,
    });
  };

  return (
    <Modal
      open={open}
      forceRender
      title={title}
      onCancel={onCancel}
      onOk={() => void handleOk()}
      confirmLoading={loading}
      okText={
        action === "APPROVE"
          ? "Approve"
          : action === "REJECT"
          ? "Reject"
          : "Send Edit Request"
      }
      okButtonProps={{ danger: action === "REJECT" }}
      centered
    >
      <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
        {action === "APPROVE" && (
          <p style={{ marginBottom: 12 }}>
            Confirm approval for vehicle <strong>{vehicleNumber || "this vehicle"}</strong>.
          </p>
        )}

        {action === "EDIT_REQUEST" && (
          <>
            <Form.Item
              name="plateType"
              label="Plate Type"
              rules={[{ required: true, message: "Please select plate type" }]}
            >
              <Select
                options={[
                  { label: "Provincial", value: "PROVINCIAL" },
                  { label: "Zonal", value: "ZONAL" },
                  { label: "Embossed", value: "EMBOSSED" },
                ]}
              />
            </Form.Item>
            <Form.Item
              name="requestedVehicleNumber"
              label="Requested Vehicle Number"
              rules={[
                { required: true, message: "Please enter requested vehicle number" },
                { min: 4, message: "Vehicle number must be at least 4 characters" },
              ]}
            >
              <Input placeholder="e.g. Ba Pra-01-004-Kha-9104" />
            </Form.Item>
          </>
        )}

        <Form.Item
          name="reason"
          label={action === "APPROVE" ? "Remarks (optional)" : "Reason"}
          rules={
            action === "APPROVE"
              ? []
              : [
                  { required: true, message: "Reason is required for this action" },
                  {
                    validator: (_, val: string) => {
                      if (!val || val.trim().length < 5) {
                        return Promise.reject(
                          new Error("Please provide a clear reason (at least 5 characters)")
                        );
                      }
                      return Promise.resolve();
                    },
                  },
                ]
          }
        >
          <Input.TextArea
            rows={4}
            placeholder={
              action === "REJECT"
                ? "Explain why this vehicle is being rejected..."
                : action === "EDIT_REQUEST"
                ? "Explain the required corrections..."
                : "Optional approval note..."
            }
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export default ReviewActionModal;
