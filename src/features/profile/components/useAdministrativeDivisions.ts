"use client";

import { useEffect, useMemo, useState } from "react";
import type { AdministrativeDivision } from "@/core/contracts/domain";
import { unwrapList } from "@/features/users-roles/utils";
import { bffFetch } from "@/features/shared/utils/bffClient";

function normalizeDivisions(raw: unknown): AdministrativeDivision[] {
  const list = unwrapList<Record<string, unknown>>(raw, ["data", "items", "divisions"]);
  if (list.length === 0) return [];

  const hasHierarchy = list.some(
    (d) => (d.type === "province" || d.type === "district" || d.type === "municipality") && d.name
  );
  if (hasHierarchy) {
    return list as unknown as AdministrativeDivision[];
  }

  // Synthesize hierarchy from flat Rust rows: { divisionId, province, district, localBody }
  const out: AdministrativeDivision[] = [];
  const provinceIds = new Map<string, number>();
  const districtIds = new Map<string, number>();
  let nextSyntheticId = 1_000_000;

  for (const row of list) {
    const provinceName = String(row.province ?? "").trim();
    const districtName = String(row.district ?? "").trim();
    const localBodyName = String(row.localBody ?? row.local_body ?? row.municipality ?? "").trim();
    const divisionId = Number(row.divisionId ?? row.division_id ?? row.id ?? 0);

    let provinceId: number | undefined;
    if (provinceName) {
      provinceId = provinceIds.get(provinceName);
      if (!provinceId) {
        provinceId = nextSyntheticId++;
        provinceIds.set(provinceName, provinceId);
        out.push({ id: provinceId, name: provinceName, type: "province" });
      }
    }

    let districtId: number | undefined;
    if (districtName) {
      const districtKey = `${provinceName}::${districtName}`;
      districtId = districtIds.get(districtKey);
      if (!districtId) {
        districtId = nextSyntheticId++;
        districtIds.set(districtKey, districtId);
        out.push({
          id: districtId,
          name: districtName,
          type: "district",
          parentId: provinceId,
        });
      }
    }

    if (localBodyName && divisionId > 0) {
      out.push({
        id: divisionId,
        name: localBodyName,
        type: "municipality",
        parentId: districtId,
      });
    }
  }

  return out;
}

export function useAdministrativeDivisions(
  initialProvinceId?: number,
  initialDistrictId?: number
) {
  const [divisions, setDivisions] = useState<AdministrativeDivision[]>([]);
  const [loading, setLoading] = useState(true);
  const [provinceId, setProvinceId] = useState<number | undefined>(initialProvinceId);
  const [districtId, setDistrictId] = useState<number | undefined>(initialDistrictId);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await bffFetch<unknown>("/api/bff/reference/divisions");
        if (active && res.success) {
          setDivisions(normalizeDivisions(res.data));
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const provinces = useMemo(
    () => divisions.filter((d) => d.type === "province"),
    [divisions]
  );

  const districts = useMemo(
    () =>
      divisions.filter(
        (d) => d.type === "district" && (!provinceId || d.parentId === provinceId)
      ),
    [divisions, provinceId]
  );

  const municipalities = useMemo(
    () =>
      divisions.filter(
        (d) => d.type === "municipality" && (!districtId || d.parentId === districtId)
      ),
    [divisions, districtId]
  );

  return {
    divisions,
    loading,
    provinces,
    districts,
    municipalities,
    provinceId,
    setProvinceId,
    districtId,
    setDistrictId,
  };
}
