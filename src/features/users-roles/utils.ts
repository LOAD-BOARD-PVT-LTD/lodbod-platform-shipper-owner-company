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

export interface PermissionMatrixItem {
  key: string;
  resource: string;
  action: string;
  actionLabel: string;
}

export const EXCLUDED_PERMISSION_RESOURCES = new Set([
  "profile",
  "media",
  "driver_report",
  "device_location",
  "bid",
  "payment",
  "platform_admin",
  "insurance_company",
  "ownership_transfer",
  "default_user",
  "contract_owner",
  "contract_vehicle",
  "shipment_tracking",
]);

export function parsePermissionStrings(rawList: unknown): PermissionMatrixItem[] {
  const arr = Array.isArray(rawList) ? rawList : [];
  const items: PermissionMatrixItem[] = [];

  for (const entry of arr) {
    if (typeof entry === "string") {
      const [resource, action] = entry.split(":");
      if (!resource || !action || action === "list") continue;
      if (EXCLUDED_PERMISSION_RESOURCES.has(resource)) continue;
      const actionLabel =
        resource === "order" && action === "list_all"
          ? "access"
          : action === "list_all"
          ? "list"
          : action;
      items.push({ key: entry, resource, action, actionLabel });
    } else if (entry && typeof entry === "object") {
      const obj = entry as { resource?: string; action?: string };
      if (!obj.resource || !obj.action || obj.action === "list") continue;
      if (EXCLUDED_PERMISSION_RESOURCES.has(obj.resource)) continue;
      const key = `${obj.resource}:${obj.action}`;
      const actionLabel =
        obj.resource === "order" && obj.action === "list_all"
          ? "access"
          : obj.action === "list_all"
          ? "list"
          : obj.action;
      items.push({ key, resource: obj.resource, action: obj.action, actionLabel });
    }
  }

  return items;
}

export function groupPermissionsByResource(
  items: PermissionMatrixItem[]
): Record<string, PermissionMatrixItem[]> {
  return items.reduce<Record<string, PermissionMatrixItem[]>>((acc, item) => {
    if (!acc[item.resource]) {
      acc[item.resource] = [];
    }
    acc[item.resource].push(item);
    return acc;
  }, {});
}
