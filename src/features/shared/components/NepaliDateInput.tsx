"use client";

import React, { useMemo, useState } from "react";
import { DatePicker, Input, Segmented, Space, Typography } from "antd";
import dayjs from "dayjs";
import NepaliDate from "nepali-date-converter";
import { color } from "@/core/theme/tokens";

export interface NepaliDateInputProps {
  /** ISO / YYYY-MM-DD AD date string */
  value?: string | null;
  onChange?: (adDateIso: string | null, bsDateFormatted: string | null) => void;
  defaultCalendar?: "AD" | "BS";
  disabled?: boolean;
  placeholder?: string;
}

function parseStrictAdDate(adIso: string | null | undefined): Date | null {
  if (!adIso || typeof adIso !== "string") return null;
  const trimmed = adIso.trim();
  if (!trimmed) return null;

  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(trimmed);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() + 1 !== month ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    return new Date(year, month - 1, day);
  }

  const parsed = dayjs(trimmed);
  if (!parsed.isValid()) return null;
  return parsed.toDate();
}

export function convertAdToBs(adIso: string | null | undefined): string {
  const jsDate = parseStrictAdDate(adIso);
  if (!jsDate) return "";
  try {
    return NepaliDate.fromAD(jsDate).format("YYYY-MM-DD");
  } catch {
    return "";
  }
}

export function convertBsToAd(bsDateStr: string): string | null {
  if (!bsDateStr || typeof bsDateStr !== "string") return null;
  const trimmed = bsDateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 32) {
    return null;
  }

  try {
    const nd = NepaliDate.parse(trimmed);
    if (
      nd.getYear() !== year ||
      nd.getMonth() + 1 !== month ||
      nd.getDate() !== day ||
      nd.format("YYYY-MM-DD") !== trimmed
    ) {
      return null;
    }
    const jsDate = nd.toJsDate();
    if (Number.isNaN(jsDate.getTime())) return null;
    const adIso = dayjs(jsDate).format("YYYY-MM-DD");
    if (convertAdToBs(adIso) !== trimmed) {
      return null;
    }
    return adIso;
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
  const [prevValue, setPrevValue] = useState(value);
  const [bsDraft, setBsDraft] = useState<string>(() => convertAdToBs(value));

  if (prevValue !== value) {
    setPrevValue(value);
    setBsDraft(convertAdToBs(value));
  }

  const bsPreview = useMemo(() => convertAdToBs(value), [value]);
  const adPreview = useMemo(() => {
    const jsDate = parseStrictAdDate(value);
    return jsDate ? dayjs(jsDate).format("YYYY-MM-DD") : "";
  }, [value]);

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
      onChange?.(adIso, next.trim());
    } else if (!next.trim()) {
      onChange?.(null, null);
    }
  };

  return (
    <div>
      <Space.Compact style={{ width: "100%" }}>
        {calendar === "AD" ? (
          <DatePicker
            style={{ width: "100%" }}
            value={adPreview ? dayjs(adPreview) : null}
            onChange={handleAdChange}
            disabled={disabled}
            placeholder={placeholder ?? "Select AD date (YYYY-MM-DD)"}
            format="YYYY-MM-DD"
          />
        ) : (
          <Input
            value={bsDraft}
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
      {(bsPreview || adPreview) && (
        <Typography.Text
          className="tabular-nums"
          style={{ fontSize: 11, color: color.CONTENT, display: "block", marginTop: 4 }}
        >
          {calendar === "AD"
            ? bsPreview
              ? `BS: ${bsPreview}`
              : ""
            : adPreview
            ? `AD: ${adPreview}`
            : ""}
        </Typography.Text>
      )}
    </div>
  );
}

export default NepaliDateInput;
