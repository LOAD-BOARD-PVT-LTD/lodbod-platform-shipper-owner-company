import dayjs from "dayjs";

export function unwrapList<T>(payload: unknown, keys: string[] = []): T[] {
  if (Array.isArray(payload)) {
    return payload as T[];
  }
  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    for (const k of [...keys, "items", "rows", "data", "list", "results"]) {
      if (Array.isArray(obj[k])) {
        return obj[k] as T[];
      }
    }
    if (obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)) {
      const inner = obj.data as Record<string, unknown>;
      for (const k of [...keys, "items", "rows", "data", "list", "results"]) {
        if (Array.isArray(inner[k])) {
          return inner[k] as T[];
        }
      }
    }
  }
  return [];
}

export function computeBlockStatus(
  cancelledOrders = 0,
  blockedUntil?: string | null
): "Permanent Block" | "Temporary Block" | "Unlocked" | "Active" {
  if (cancelledOrders >= 5) return "Permanent Block";
  if (cancelledOrders >= 3) {
    if (blockedUntil) {
      const until = new Date(blockedUntil);
      return until.getTime() > Date.now() ? "Temporary Block" : "Unlocked";
    }
    return "Unlocked";
  }
  return "Active";
}

export function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const d = dayjs(value);
  return d.isValid() ? d.format("YYYY-MM-DD hh:mm A") : String(value);
}

export function formatDateOnly(value?: string | null): string {
  if (!value) return "—";
  const d = dayjs(value);
  return d.isValid() ? d.format("YYYY-MM-DD") : String(value);
}

export function downloadCsv(
  rows: Array<Record<string, unknown>>,
  filenamePrefix: string
): void {
  if (!rows || rows.length === 0) {
    throw new Error("No data rows available to export.");
  }
  const headers = Object.keys(rows[0]);
  const csvLines = [
    headers.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(","),
    ...rows.map((row) =>
      headers
        .map((h) => `"${String(row[h] ?? "").replace(/"/g, '""')}"`)
        .join(",")
    ),
  ];
  const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute(
    "download",
    filenamePrefix.endsWith(".csv") ? filenamePrefix : `${filenamePrefix}.csv`
  );
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
