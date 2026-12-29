"use client";

import React from "react";
import { Tag } from "antd";

interface StatusTone {
  bg: string;
  text: string;
  dot: string;
  border: string;
  label?: string;
}

const STATUS_MAP: Record<string, StatusTone> = {
  ACTIVE: { bg: "#ECFDF3", text: "#027A48", dot: "#12B76A", border: "#ABEFC6", label: "Active" },
  APPROVED: { bg: "#ECFDF3", text: "#027A48", dot: "#12B76A", border: "#ABEFC6", label: "Approved" },
  COMPLETED: { bg: "#ECFDF3", text: "#027A48", dot: "#12B76A", border: "#ABEFC6", label: "Completed" },
  PAID: { bg: "#ECFDF3", text: "#027A48", dot: "#12B76A", border: "#ABEFC6", label: "Paid" },
  PROCESSED: { bg: "#ECFDF3", text: "#027A48", dot: "#12B76A", border: "#ABEFC6", label: "Processed" },
  PUBLISHED: { bg: "#ECFDF3", text: "#027A48", dot: "#12B76A", border: "#ABEFC6", label: "Published" },
  VERIFIED: { bg: "#ECFDF3", text: "#027A48", dot: "#12B76A", border: "#ABEFC6", label: "Verified" },
  ONLINE: { bg: "#ECFDF3", text: "#027A48", dot: "#12B76A", border: "#ABEFC6", label: "Online" },

  NEW: { bg: "#EFF8FF", text: "#175CD3", dot: "#2E90FA", border: "#B2DDFF", label: "New" },
  CREATED: { bg: "#EFF8FF", text: "#175CD3", dot: "#2E90FA", border: "#B2DDFF", label: "Created" },
  BIDDING: { bg: "#EFF8FF", text: "#0159B7", dot: "#0159B7", border: "#B2DDFF", label: "Bidding" },
  IN_PROGRESS: { bg: "#EFF8FF", text: "#0159B7", dot: "#0159B7", border: "#B2DDFF", label: "In Progress" },
  EN_ROUTE: { bg: "#EFF8FF", text: "#0159B7", dot: "#0159B7", border: "#B2DDFF", label: "En Route" },
  JOURNEY_STARTED: { bg: "#ECFDFF", text: "#0E7090", dot: "#06AED4", border: "#A5F0FC", label: "Journey Started" },
  RESUME_JOURNEY: { bg: "#ECFDFF", text: "#0E7090", dot: "#06AED4", border: "#A5F0FC", label: "Resume Journey" },

  ON_HOLD: { bg: "#FFFAEB", text: "#B54708", dot: "#F79009", border: "#FEDF89", label: "On Hold" },
  PENDING: { bg: "#FFFAEB", text: "#B54708", dot: "#F79009", border: "#FEDF89", label: "Pending" },
  IDLE: { bg: "#FFFAEB", text: "#B54708", dot: "#F79009", border: "#FEDF89", label: "Idle" },
  TQMS_PENDING: { bg: "#FFFAEB", text: "#B54708", dot: "#F79009", border: "#FEDF89", label: "TQMS Pending" },
  AWAITING_ADMIN: { bg: "#FFFAEB", text: "#B54708", dot: "#F79009", border: "#FEDF89", label: "Awaiting Admin" },
  EDIT_REQUESTED: { bg: "#FFF2EC", text: "#C4320A", dot: "#F37847", border: "#FCD5C4", label: "Edit Requested" },

  DRAFT: { bg: "#F2F4F7", text: "#344054", dot: "#667085", border: "#EAECF0", label: "Draft" },
  PARK: { bg: "#F2F4F7", text: "#344054", dot: "#667085", border: "#EAECF0", label: "Parked" },
  OFF_DUTY: { bg: "#F2F4F7", text: "#344054", dot: "#667085", border: "#EAECF0", label: "Off Duty" },
  INACTIVE: { bg: "#F2F4F7", text: "#344054", dot: "#667085", border: "#EAECF0", label: "Inactive" },

  CANCELLED: { bg: "#FEF3F2", text: "#B42318", dot: "#F04438", border: "#FECDCA", label: "Cancelled" },
  CANCELED: { bg: "#FEF3F2", text: "#B42318", dot: "#F04438", border: "#FECDCA", label: "Cancelled" },
  REJECTED: { bg: "#FEF3F2", text: "#B42318", dot: "#F04438", border: "#FECDCA", label: "Rejected" },
  DECLINED: { bg: "#FEF3F2", text: "#B42318", dot: "#F04438", border: "#FECDCA", label: "Declined" },
  EXPIRED: { bg: "#FEF3F2", text: "#B42318", dot: "#F04438", border: "#FECDCA", label: "Expired" },
  BLOCKED: { bg: "#FEF3F2", text: "#B42318", dot: "#F04438", border: "#FECDCA", label: "Blocked" },
  FAILED: { bg: "#FEF3F2", text: "#B42318", dot: "#F04438", border: "#FECDCA", label: "Failed" },
};

export function StatusTag({ status }: { status?: string | null }) {
  if (!status) {
    return (
      <Tag
        style={{
          borderRadius: 999,
          backgroundColor: "#F2F4F7",
          color: "#475467",
          borderColor: "#EAECF0",
        }}
      >
        —
      </Tag>
    );
  }
  const key = status.toUpperCase().replace(/\s+/g, "_");
  const mapped = STATUS_MAP[key];
  const label = mapped?.label ?? status.replace(/_/g, " ");
  const tone = mapped ?? {
    bg: "#F2F4F7",
    text: "#344054",
    dot: "#667085",
    border: "#EAECF0",
  };

  return (
    <Tag
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        borderRadius: 999,
        padding: "2px 10px",
        fontSize: 12,
        fontWeight: 600,
        backgroundColor: tone.bg,
        color: tone.text,
        borderColor: tone.border,
        marginInlineEnd: 0,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          backgroundColor: tone.dot,
          flexShrink: 0,
        }}
      />
      <span>{label}</span>
    </Tag>
  );
}

export default StatusTag;
