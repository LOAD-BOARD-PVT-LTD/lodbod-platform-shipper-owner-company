"use client";

import { useEffect, useMemo, useState } from "react";
import type { AdministrativeDivision } from "@/core/contracts/domain";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { bffFetch } from "@/features/shared/utils/bffClient";

const PROVINCE_ORDER = [
  "koshi",
  "madhesh",
  "bagmati",
  "gandaki",
  "lumbini",
  "karnali",
  "sudur",
];

function provinceRank(name: string): number {
  const lower = name.toLowerCase();
  const idx = PROVINCE_ORDER.findIndex((prefix) => lower.includes(prefix));
  return idx === -1 ? 99 : idx;
}

function normalizeDivisions(raw: unknown): AdministrativeDivision[] {
  const list = unwrapList<Record<string, unknown>>(raw, ["data", "items", "divisions"]);
  if (list.length === 0) return [];

  const hasHierarchy = list.some(
    (d) =>
      (d.type === "province" || d.type === "district" || d.type === "municipality") &&
      d.name
  );
  if (hasHierarchy) {
    return list as unknown as AdministrativeDivision[];
  }

  // Synthesize hierarchy from flat Rust/legacy rows:
  // { divisionId / administrativeDivisionId, province / state, district, localBody / municipality }
  const out: AdministrativeDivision[] = [];
  const provinceIds = new Map<string, number>();
  const districtIds = new Map<string, number>();
  let nextSyntheticId = 1_000_000;

  for (const row of list) {
    const provinceName = String(row.province ?? row.state ?? "").trim();
    const districtName = String(row.district ?? "").trim();
    const localBodyName = String(
      row.localBody ?? row.local_body ?? row.localLevel ?? row.municipality ?? ""
    ).trim();
    const divisionId = Number(
      row.divisionId ?? row.division_id ?? row.administrativeDivisionId ?? row.id ?? 0
    );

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
  // undefined = inherit initial prop; null = explicitly cleared; number = user selected
  const [selectedProvinceId, setSelectedProvinceId] = useState<
    number | null | undefined
  >(undefined);
  const [selectedDistrictId, setSelectedDistrictId] = useState<
    number | null | undefined
  >(undefined);

  const provinceId =
    selectedProvinceId === undefined
      ? initialProvinceId
      : (selectedProvinceId ?? undefined);
  const districtId =
    selectedDistrictId === undefined
      ? initialDistrictId
      : (selectedDistrictId ?? undefined);

  const setProvinceId = (id: number | undefined) => {
    setSelectedProvinceId(id ?? null);
  };

  const setDistrictId = (id: number | undefined) => {
    setSelectedDistrictId(id ?? null);
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await bffFetch<unknown>("/api/bff/reference/administrative-divisions");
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
    () =>
      divisions
        .filter((d) => d.type === "province")
        .sort((a, b) => provinceRank(a.name) - provinceRank(b.name) || a.name.localeCompare(b.name)),
    [divisions]
  );

  const districts = useMemo(
    () =>
      divisions
        .filter(
          (d) => d.type === "district" && (!provinceId || d.parentId === provinceId)
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [divisions, provinceId]
  );

  const municipalities = useMemo(
    () =>
      divisions
        .filter(
          (d) => d.type === "municipality" && (!districtId || d.parentId === districtId)
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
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
