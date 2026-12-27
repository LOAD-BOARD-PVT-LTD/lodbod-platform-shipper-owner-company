"use client";

import { useEffect, useMemo, useState } from "react";
import type { AdministrativeDivision } from "@/core/contracts/domain";
import { bffFetch } from "@/features/shared/utils/bffClient";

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
        const res = await bffFetch<AdministrativeDivision[]>(
          "/api/bff/reference/divisions"
        );
        if (active && res.success && Array.isArray(res.data)) {
          setDivisions(res.data);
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
