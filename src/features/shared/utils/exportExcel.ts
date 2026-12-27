"use client";

const MAX_EXPORT_ROWS = 5_000;
const MAX_ESTIMATED_BYTES = 5 * 1024 * 1024; // 5 MB safety guard

export async function exportRowsToExcel<T extends Record<string, unknown>>(
  rows: T[],
  fileName: string,
  sheetName = "Report"
): Promise<void> {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("No data rows available to export.");
  }
  if (rows.length > MAX_EXPORT_ROWS) {
    throw new Error(`Export exceeds maximum limit of ${MAX_EXPORT_ROWS} rows.`);
  }

  const approxBytes = new Blob([JSON.stringify(rows)]).size;
  if (approxBytes > MAX_ESTIMATED_BYTES) {
    throw new Error("Export payload exceeds the 5 MB safety limit.");
  }

  const XLSX = await import("xlsx");
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  const safeName = fileName.endsWith(".xlsx") ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(workbook, safeName);
}
