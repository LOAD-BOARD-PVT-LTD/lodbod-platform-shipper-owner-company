import { describe, expect, it } from "vitest";
import dayjs from "dayjs";
import NepaliDate from "nepali-date-converter";
import { convertAdToBs, convertBsToAd } from "@/features/shared/components/NepaliDateInput";

describe("NepaliDate BS <-> AD conversion helpers", () => {
  it("converts known AD dates to BS YYYY-MM-DD format", () => {
    // 2024-04-13 AD == 2081-01-01 BS (Nepali New Year 2081)
    expect(convertAdToBs("2024-04-13")).toBe("2081-01-01");
    // 2026-12-25 AD == 2083-09-10 BS
    expect(convertAdToBs("2026-12-25")).toBe("2083-09-10");
  });

  it("converts known BS dates to AD YYYY-MM-DD format", () => {
    expect(convertBsToAd("2081-01-01")).toBe("2024-04-13");
    expect(convertBsToAd("2083-09-10")).toBe("2026-12-25");
  });

  it("preserves round-trip AD -> BS -> AD consistency across sample dates", () => {
    const sampleAdDates = [
      "2023-01-15",
      "2024-02-29",
      "2025-07-10",
      "2026-04-14",
      "2026-12-25",
    ];

    for (const ad of sampleAdDates) {
      const bs = convertAdToBs(ad);
      expect(bs).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const roundTripAd = convertBsToAd(bs);
      expect(roundTripAd).toBe(ad);

      // Cross-check directly against nepali-date-converter + dayjs
      const directBs = NepaliDate.fromAD(dayjs(ad).toDate()).format("YYYY-MM-DD");
      expect(bs).toBe(directBs);
    }
  });

  it("handles null, empty, and malformed inputs gracefully", () => {
    expect(convertAdToBs(null)).toBe("");
    expect(convertAdToBs(undefined)).toBe("");
    expect(convertAdToBs("")).toBe("");
    expect(convertAdToBs("not-a-date")).toBe("");

    expect(convertBsToAd("")).toBeNull();
    expect(convertBsToAd("2083/09/10")).toBeNull();
    expect(convertBsToAd("invalid")).toBeNull();
  });
});
