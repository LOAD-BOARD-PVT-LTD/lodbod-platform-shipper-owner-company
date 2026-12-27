"use client";

import React from "react";
import { Tag } from "antd";

const STATUS_COLORS: Record<string, { color: string; label?: string }> = {
  ACTIVE: { color: "success", label: "Active" },
  APPROVED: { color: "success", label: "Approved" },
  COMPLETED: { color: "success", label: "Completed" },
  PAID: { color: "success", label: "Paid" },
  PROCESSED: { color: "success", label: "Processed" },
  PUBLISHED: { color: "success", label: "Published" },
  VERIFIED: { color: "success", label: "Verified" },
  NEW: { color: "blue", label: "New" },
  BIDDING: { color: "processing", label: "Bidding" },
  IN_PROGRESS: { color: "processing", label: "In Progress" },
  EN_ROUTE: { color: "processing", label: "En Route" },
  JOURNEY_STARTED: { color: "cyan", label: "Journey Started" },
  RESUME_JOURNEY: { color: "cyan", label: "Resume Journey" },
  ON_HOLD: { color: "warning", label: "On Hold" },
  PENDING: { color: "warning", label: "Pending" },
  TQMS_PENDING: { color: "gold", label: "TQMS Pending" },
  AWAITING_ADMIN: { color: "gold", label: "Awaiting Admin" },
  EDIT_REQUESTED: { color: "orange", label: "Edit Requested" },
  DRAFT: { color: "default", label: "Draft" },
  PARK: { color: "default", label: "Parked" },
  OFF_DUTY: { color: "default", label: "Off Duty" },
  INACTIVE: { color: "default", label: "Inactive" },
  CANCELLED: { color: "error", label: "Cancelled" },
  REJECTED: { color: "error", label: "Rejected" },
  DECLINED: { color: "error", label: "Declined" },
  EXPIRED: { color: "error", label: "Expired" },
  BLOCKED: { color: "error", label: "Blocked" },
  FAILED: { color: "error", label: "Failed" },
};

export function StatusTag({ status }: { status?: string | null }) {
  if (!status) return <Tag>—</Tag>;
  const key = status.toUpperCase().replace(/\s+/g, "_");
  const mapped = STATUS_COLORS[key];
  const label = mapped?.label ?? status.replace(/_/g, " ");
  return <Tag color={mapped?.color ?? "default"}>{label}</Tag>;
}

export default StatusTag;
