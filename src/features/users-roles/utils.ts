export {
  unwrapList,
  computeBlockStatus,
  formatDateTime,
  formatDateOnly,
  downloadCsv,
} from "@/features/shared/utils/dataUtils";

import { unwrapList } from "@/features/shared/utils/dataUtils";

export interface PermissionMatrixItem {
  key: string;
  permissionId?: number;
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
  const arr = unwrapList<unknown>(rawList, ["permissions", "data", "items"]);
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
      const obj = entry as { permissionId?: number; id?: number; resource?: string; action?: string };
      if (!obj.resource || !obj.action || obj.action === "list") continue;
      if (EXCLUDED_PERMISSION_RESOURCES.has(obj.resource)) continue;
      const key = `${obj.resource}:${obj.action}`;
      const actionLabel =
        obj.resource === "order" && obj.action === "list_all"
          ? "access"
          : obj.action === "list_all"
          ? "list"
          : obj.action;
      items.push({
        key,
        permissionId: obj.permissionId ?? obj.id,
        resource: obj.resource,
        action: obj.action,
        actionLabel,
      });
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
