"use client";

import React from "react";
import { ExclamationCircleOutlined } from "@ant-design/icons";
import { Modal } from "antd";
import { color } from "@/core/theme/tokens";

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  description?: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmText = "Confirm",
  cancelText = "Cancel",
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  return (
    <Modal
      open={open}
      onCancel={onCancel}
      onOk={onConfirm}
      okText={confirmText}
      cancelText={cancelText}
      confirmLoading={loading}
      okButtonProps={{ danger }}
      centered
      title={
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: "50%",
              backgroundColor: danger ? "#FEF3F2" : "#FFFAEB",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <ExclamationCircleOutlined
              style={{ color: danger ? color.DANGER : color.WARNING, fontSize: 17 }}
            />
          </span>
          <span style={{ color: color.TEXT_COLOR, fontWeight: 600 }}>{title}</span>
        </div>
      }
    >
      {description && (
        <div style={{ marginTop: 10, paddingLeft: 42, color: color.TEXT, lineHeight: 1.5 }}>
          {description}
        </div>
      )}
    </Modal>
  );
}

export default ConfirmModal;
