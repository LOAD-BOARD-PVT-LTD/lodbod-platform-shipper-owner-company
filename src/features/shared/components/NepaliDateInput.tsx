"use client";

import React, { useMemo, useState } from "react";
import { DatePicker, Input, Segmented, Space } from "antd";
import dayjs from "dayjs";
import NepaliDate from "nepali-date-converter";

export interface NepaliDateInputProps {
  /** ISO / YYYY-MM-DD AD date string */
  value?: string | null;
  onChange?: (adDateIso: string | null, bsDateFormatted: string | null) => void;
  defaultCalendar?: "AD" | "BS";
  disabled?: boolean;
  placeholder?: string;
}

export function convertAdToBs(adIso: string | null | undefined): string {
  if (!adIso) return "";
  const parsed = dayjs(adIso);
  if (!parsed.isValid()) return "";
  try {
    return NepaliDate.fromAD(parsed.toDate()).format("YYYY-MM-DD");
  } catch {
    return "";
  }
}

export function convertBsToAd(bsDateStr: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(bsDateStr.trim())) return null;
  try {
    const nd = NepaliDate.parse(bsDateStr.trim());
    return dayjs(nd.toJsDate()).format("YYYY-MM-DD");
  } catch {
    return null;
  }
}

export function NepaliDateInput({
  value,
  onChange,
  defaultCalendar = "AD",
  disabled = false,
  placeholder,
}: NepaliDateInputProps) {
  const [calendar, setCalendar] = useState<"AD" | "BS">(defaultCalendar);
  const [bsDraft, setBsDraft] = useState<string>(() => convertAdToBs(value));

  const bsPreview = useMemo(() => convertAdToBs(value), [value]);

  const handleAdChange = (d: dayjs.Dayjs | null) => {
    if (!d) {
      setBsDraft("");
      onChange?.(null, null);
      return;
    }
    const adIso = d.format("YYYY-MM-DD");
    const bs = convertAdToBs(adIso);
    setBsDraft(bs);
    onChange?.(adIso, bs);
  };

  const handleBsInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setBsDraft(next);
    const adIso = convertBsToAd(next);
    if (adIso) {
      onChange?.(adIso, next);
    } else if (!next.trim()) {
      onChange?.(null, null);
    }
  };

  return (
    <Space.Compact style={{ width: "100%" }}>
      {calendar === "AD" ? (
        <DatePicker
          style={{ width: "100%" }}
          value={value ? dayjs(value) : null}
          onChange={handleAdChange}
          disabled={disabled}
          placeholder={placeholder ?? "Select AD date (YYYY-MM-DD)"}
          format="YYYY-MM-DD"
        />
      ) : (
        <Input
          value={bsDraft || bsPreview}
          onChange={handleBsInput}
          disabled={disabled}
          placeholder={placeholder ?? "BS Date (YYYY-MM-DD, e.g. 2083-09-10)"}
        />
      )}
      <Segmented
        options={["AD", "BS"]}
        value={calendar}
        onChange={(val) => {
          const nextCal = val as "AD" | "BS";
          if (nextCal === "BS") {
            setBsDraft(convertAdToBs(value));
          }
          setCalendar(nextCal);
        }}
        disabled={disabled}
      />
    </Space.Compact>
  );
}

export default NepaliDateInput;
