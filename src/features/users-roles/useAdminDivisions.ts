"use client";

import { useEffect, useMemo, useState } from "react";
import { bffFetch } from "@/features/shared/utils/bffClient";
import { unwrapList } from "./utils";

export interface FlatDivisionRow {
  administrativeDivisionId: number;
  state: string;
  district: string;
  municipality: string;
}

const PROVINCE_ORDER = [
  "Koshi",
  "Madhesh",
  "Bagmati",
  "Gandaki",
  "Lumbini",
  "Karnali",
  "Sudur Pashchim",
  "Sudurpashchim",
];

function normalizeFlatDivisions(raw: unknown): FlatDivisionRow[] {
  const list = unwrapList<Record<string, unknown>>(raw, ["data", "items", "divisions"]);
  if (list.length === 0) return [];

  const isHierarchical = list.some(
    (d) => d.type === "province" || d.type === "district" || d.type === "municipality"
  );

  if (isHierarchical) {
    const provinces = new Map<number, string>();
    const districts = new Map<number, { name: string; parentId?: number }>();
    const municipalities: Array<{ id: number; name: string; parentId?: number }> = [];

    for (const d of list) {
      const id = Number(d.id ?? 0);
      const name = String(d.name ?? "").trim();
      const type = String(d.type ?? "");
      const parentId = d.parentId !== undefined ? Number(d.parentId) : undefined;
      if (type === "province" && id && name) provinces.set(id, name);
      else if (type === "district" && id && name) districts.set(id, { name, parentId });
      else if (type === "municipality" && id && name) municipalities.push({ id, name, parentId });
    }

    const out: FlatDivisionRow[] = [];
    for (const m of municipalities) {
      const dist = m.parentId ? districts.get(m.parentId) : undefined;
      const prov = dist?.parentId ? provinces.get(dist.parentId) : undefined;
      if (prov && dist?.name) {
        out.push({
          administrativeDivisionId: m.id,
          state: prov,
          district: dist.name,
          municipality: m.name,
        });
      }
    }
    return out;
  }

  return list
    .map((row) => ({
      administrativeDivisionId: Number(
        row.administrativeDivisionId ?? row.divisionId ?? row.division_id ?? row.id ?? 0
      ),
      state: String(row.state ?? row.province ?? "").trim(),
      district: String(row.district ?? "").trim(),
      municipality: String(
        row.municipality ?? row.localBody ?? row.local_body ?? row.localLevel ?? ""
      ).trim(),
    }))
    .filter((r) => r.state && r.district);
}

export function useAdminDivisions(selectedState?: string, selectedDistrict?: string) {
  const [rows, setRows] = useState<FlatDivisionRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await bffFetch<unknown>("/api/bff/reference/administrative-divisions");
        if (active && res.success) {
          setRows(normalizeFlatDivisions(res.data));
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const provinces = useMemo(() => {
    const uniq = Array.from(new Set(rows.map((r) => r.state)));
    return uniq.sort((a, b) => {
      const ia = PROVINCE_ORDER.indexOf(a);
      const ib = PROVINCE_ORDER.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
  }, [rows]);

  const districts = useMemo(() => {
    if (!selectedState) return [];
    const uniq = Array.from(
      new Set(rows.filter((r) => r.state === selectedState).map((r) => r.district))
    );
    return uniq.sort((a, b) => a.localeCompare(b));
  }, [rows, selectedState]);

  const municipalities = useMemo(() => {
    if (!selectedDistrict) return [];
    const uniq = Array.from(
      new Set(
        rows
          .filter(
            (r) =>
              (!selectedState || r.state === selectedState) &&
              r.district === selectedDistrict &&
              r.municipality
          )
          .map((r) => r.municipality)
      )
    );
    return uniq.sort((a, b) => a.localeCompare(b));
  }, [rows, selectedState, selectedDistrict]);

  const findDivisionId = (state?: string, district?: string, municipality?: string) => {
    const found = rows.find(
      (r) =>
        r.state === state &&
        r.district === district &&
        (!municipality || r.municipality === municipality)
    );
    return found?.administrativeDivisionId ?? null;
  };

  return {
    rows,
    loading,
    provinces,
    districts,
    municipalities,
    findDivisionId,
  };
}
