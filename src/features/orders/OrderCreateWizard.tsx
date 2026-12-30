"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AimOutlined,
  CalculatorOutlined,
  EnvironmentOutlined,
  PlusOutlined,
  SaveOutlined,
  SendOutlined,
  TableOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import {
  Alert,
  AutoComplete,
  Button,
  Card,
  Checkbox,
  Col,
  Collapse,
  Descriptions,
  Divider,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Steps,
  Table,
  Tag,
  TimePicker,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { useRouter, useSearchParams } from "next/navigation";
import { isCustomCreatedRole, isPlatformAdmin, isStaff } from "@/core/auth/rbac";
import type {
  GeoCoordinate,
  OrderDto,
  ReverseGeocodeResultItem,
  ShipperDto,
  UnitOption,
  VehicleType,
} from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import { normalizeVehicleType } from "@/features/fleet/api/fleetNormalizers";
import type { OsmSearchPlace } from "@/core/cache/geoCache";
import MapCanvas, {
  haversineMeters,
  type ResolvedRouteInfo,
} from "@/features/shared/components/MapCanvas";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import { fetchCachedRoadRoute } from "@/features/shared/utils/clientGeoRoute";
import { useDebouncedValue } from "@/features/shared/hooks/useDebouncedValue";
import {
  loadRecentSearches,
  loadSavedPlaces,
  recordRecentSearch,
  savePlace,
  type RecentSearchItem,
} from "@/features/shared/utils/savedPlacesStore";
import type { SavedPlaceItem, SavedPlaceKind } from "@/core/geo/types";
import { useUnsavedChangesGuard } from "@/features/shared/hooks/useUnsavedChangesGuard";
import { normalizeShipper } from "@/features/users-roles/normalizers";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { SHIPMENT_MATERIALS, SHIPMENT_NATURES, formatNpr } from "./constants";

export interface OrderCreateWizardProps {
  initialUnits: UnitOption[];
  initialVehicleTypes: VehicleType[];
}

interface VehicleEntryDraft {
  key: string;
  vehicleTypeId: number;
  vehicleTypeName: string;
  numberOfVehicles: number;
  requestStatus?: string;
}

interface VehicleSpecRow {
  key: string;
  vehicleSpecificationId: number;
  vehicleTypeId: number;
  vehicleTypeName: string;
  weight: number;
  pickupLabour: number;
  deliveryLabour: number;
  offerPrice: number;
  estimatedFare?: number | null;
  remarks: string;
}

interface SavedLocationOption {
  id: number;
  label: string;
  streetAddress: string;
  lat: number;
  lng: number;
}

const DEFAULT_MAP_CENTER: GeoCoordinate = { lat: 27.7172, lng: 85.324 };

function parseLocationOptions(raw: unknown, idField: "pickupLocationId" | "deliveryLocationId"): SavedLocationOption[] {
  const list = unwrapList<Record<string, unknown>>(raw, ["items", "data", "locations"]);
  const seen = new Set<string>();
  const out: SavedLocationOption[] = [];

  for (const item of list) {
    const id = Number(item[idField] ?? item.id ?? out.length + 1);
    const street = typeof item.streetAddress === "string" ? item.streetAddress : "";
    const div = (item.administrativeDivision ?? {}) as Record<string, unknown>;
    const label = [
      street,
      div.municipality,
      div.district,
      div.state,
    ]
      .filter((v) => typeof v === "string" && v.trim().length > 0)
      .join(", ");

    if (!label || seen.has(label)) continue;
    seen.add(label);

    const locObj = (item.location ?? {}) as Record<string, unknown>;
    const coords = Array.isArray(locObj.coordinates) ? locObj.coordinates : [];
    const lat = Number(coords[0]);
    const lng = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) continue;

    out.push({
      id,
      label,
      streetAddress: street || label,
      lat,
      lng,
    });
  }
  return out;
}

function formatShipperOptionLabel(s: ShipperDto): string {
  const company = (s.companyName ?? "").trim();
  const contact = (s.contactPersonName ?? "").trim();
  const phone = (s.contactNumber ?? "").trim();
  const primary =
    company && contact && company.toLowerCase() !== contact.toLowerCase()
      ? `${company} — ${contact}`
      : company || contact || `Shipper #${s.shipperId || s.userId}`;
  return phone ? `${primary} (${phone})` : primary;
}

function asRec(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

export function OrderCreateWizard({
  initialUnits,
  initialVehicleTypes,
}: OrderCreateWizardProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryOrderId = searchParams.get("orderId");
  const action = searchParams.get("action"); // "draft" | "repeat" | null
  const userProfile = useAppStore((s) => s.userProfile);

  const showShipperSelector =
    (isPlatformAdmin(userProfile) || isCustomCreatedRole(userProfile)) &&
    !isStaff(userProfile);

  const [step, setStep] = useState(0);
  const [units, setUnits] = useState<UnitOption[]>(initialUnits);
  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>(initialVehicleTypes);
  const [shippers, setShippers] = useState<ShipperDto[]>([]);
  const [shippersLoaded, setShippersLoaded] = useState(false);
  const shippersLoading = showShipperSelector && !shippersLoaded;
  const [selectedShipperId, setSelectedShipperId] = useState<number | undefined>(undefined);
  const [savedPickupLocations, setSavedPickupLocations] = useState<SavedLocationOption[]>([]);
  const [savedDeliveryLocations, setSavedDeliveryLocations] = useState<SavedLocationOption[]>([]);

  const [hydrating, setHydrating] = useState<boolean>(Boolean(queryOrderId));
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [estimatingFare, setEstimatingFare] = useState(false);
  const [activeOrderId, setActiveOrderId] = useState<number | null>(
    queryOrderId && action !== "repeat" ? Number(queryOrderId) : null
  );

  // Step 1: Shipment Details + Pickup + Delivery + Vehicle Type Selection
  const [pickupLocation, setPickupLocation] = useState("");
  const [pickupCoord, setPickupCoord] = useState<GeoCoordinate>(DEFAULT_MAP_CENTER);
  const [pickupSelected, setPickupSelected] = useState(false);
  const [pickupDate, setPickupDate] = useState<string | null>(
    dayjs().add(1, "day").format("YYYY-MM-DD")
  );
  const [pickupStartTime, setPickupStartTime] = useState("08:00");
  const [pickupEndTime, setPickupEndTime] = useState("11:00");
  const [pickupContactName, setPickupContactName] = useState("");
  const [pickupContactNumber, setPickupContactNumber] = useState("");

  const [shipmentMaterials, setShipmentMaterials] = useState<string[]>([]);
  const [shipmentNature, setShipmentNature] = useState<string[]>([]);
  const [totalWeight, setTotalWeight] = useState<number>(0);
  const [unitId, setUnitId] = useState<number>(initialUnits[0]?.unitId ?? 1);

  const [deliveryLocation, setDeliveryLocation] = useState("");
  const [deliveryCoord, setDeliveryCoord] = useState<GeoCoordinate>(DEFAULT_MAP_CENTER);
  const [deliverySelected, setDeliverySelected] = useState(false);
  const [deliveryDate, setDeliveryDate] = useState<string | null>(
    dayjs().add(2, "day").format("YYYY-MM-DD")
  );
  const [deliveryStartTime, setDeliveryStartTime] = useState("10:00");
  const [deliveryEndTime, setDeliveryEndTime] = useState("15:00");
  const [deliveryContactName, setDeliveryContactName] = useState("");
  const [deliveryContactNumber, setDeliveryContactNumber] = useState("");

  // Vehicle Type adder
  const [pendingVehicleTypeId, setPendingVehicleTypeId] = useState<number | undefined>(
    initialVehicleTypes[0]?.vehicleTypeId
  );
  const [pendingVehicleCount, setPendingVehicleCount] = useState<number>(1);
  const [vehicleEntries, setVehicleEntries] = useState<VehicleEntryDraft[]>([]);

  // Map modal state
  const [mapModalTarget, setMapModalTarget] = useState<"pickup" | "delivery" | null>(null);
  const [resolvingGeo, setResolvingGeo] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [roadRouteInfo, setRoadRouteInfo] = useState<ResolvedRouteInfo | null>(null);
  const [mapSearchQuery, setMapSearchQuery] = useState("");
  const [osmMapHits, setOsmMapHits] = useState<OsmSearchPlace[]>([]);
  const [osmPickupHits, setOsmPickupHits] = useState<OsmSearchPlace[]>([]);
  const [osmDeliveryHits, setOsmDeliveryHits] = useState<OsmSearchPlace[]>([]);
  const [recentPlaces, setRecentPlaces] = useState<RecentSearchItem[]>(() => loadRecentSearches());
  const [savedPlaces, setSavedPlaces] = useState<SavedPlaceItem[]>(() => loadSavedPlaces());
  const [saveKind, setSaveKind] = useState<SavedPlaceKind>("warehouse");
  const [selectedRouteId, setSelectedRouteId] = useState<string>("route-0");

  const debouncedPickupQuery = useDebouncedValue(pickupLocation, 350);
  const debouncedDeliveryQuery = useDebouncedValue(deliveryLocation, 350);
  const debouncedMapSearchQuery = useDebouncedValue(mapSearchQuery, 350);

  // Step 2 & 3: Vehicle Specifications
  const [specs, setSpecs] = useState<VehicleSpecRow[]>([]);
  const [approvalPendingMode, setApprovalPendingMode] = useState(false);

  useUnsavedChangesGuard(
    (vehicleEntries.length > 0 || specs.length > 0) && !submitting && !savingDraft
  );

  // Load reference data on mount
  useEffect(() => {
    let active = true;
    bffProxy<unknown>("order/units").then((res) => {
      if (!active) return;
      if (res.success && res.data) {
        const list = unwrapList<Record<string, unknown>>(res.data, ["items", "units", "data"]).map(
          (u) => ({
            unitId: Number(u.unitId ?? u.unit_id ?? u.id ?? 1),
            name: String(u.unitName ?? u.unit_name ?? u.name ?? "Ton"),
            symbol: String(u.symbol ?? u.unitSymbol ?? u.unitName ?? "Ton"),
          })
        );
        if (list.length > 0) {
          setUnits(list);
          setUnitId((prev) => prev || list[0].unitId);
        }
      } else if (initialUnits.length === 0) {
        bffFetch<unknown>("reference/units").then((r) => {
          if (!active || !r.success || !r.data) return;
          const list = unwrapList<UnitOption>(r.data, ["items", "units", "data"]);
          if (list.length > 0) {
            setUnits(list);
            setUnitId(list[0].unitId);
          }
        });
      }
    });

    bffProxy<unknown>("order/vehicle-types", { query: { allowBid: true } }).then((res) => {
      if (!active) return;
      const list =
        res.success && res.data
          ? unwrapList<unknown>(res.data, ["vehicleTypes", "items", "data"]).map(
              normalizeVehicleType
            )
          : [];
      if (list.length > 0) {
        setVehicleTypes(list);
        setPendingVehicleTypeId((prev) => prev ?? list[0].vehicleTypeId);
      } else if (initialVehicleTypes.length === 0) {
        bffFetch<unknown>("reference/vehicle-types").then((r) => {
          if (!active || !r.success || !r.data) return;
          const fallbackList = unwrapList<unknown>(r.data, ["items", "vehicleTypes", "data"]).map(
            normalizeVehicleType
          );
          if (fallbackList.length > 0) {
            setVehicleTypes(fallbackList);
            setPendingVehicleTypeId((prev) => prev ?? fallbackList[0].vehicleTypeId);
          }
        });
      }
    });

    bffProxy<unknown>("order/location/pickup").then((res) => {
      if (active && res.success && res.data) {
        setSavedPickupLocations(parseLocationOptions(res.data, "pickupLocationId"));
      }
    });

    bffProxy<unknown>("order/location/delivery").then((res) => {
      if (active && res.success && res.data) {
        setSavedDeliveryLocations(parseLocationOptions(res.data, "deliveryLocationId"));
      }
    });

    if (showShipperSelector) {
      bffFetch<unknown>("reference/shippers")
        .then(async (res) => {
          if (!active) return;
          const list =
            res.success && res.data
              ? unwrapList<unknown>(res.data, ["shippers", "items", "data"]).map(normalizeShipper)
              : [];
          if (list.length > 0) {
            setShippers(list);
            return;
          }
          const r = await bffProxy<unknown>("users/shipper/list", {
            query: { page: 1, limit: 200 },
          });
          if (!active || !r.success || !r.data) return;
          setShippers(
            unwrapList<unknown>(r.data, ["shippers", "items", "data"]).map(normalizeShipper)
          );
        })
        .finally(() => {
          if (active) setShippersLoaded(true);
        });
    }

    return () => {
      active = false;
    };
  }, [showShipperSelector, initialUnits.length, initialVehicleTypes.length]);

  // Hydrate draft or repeat order
  useEffect(() => {
    if (!queryOrderId) return;
    let active = true;
    bffProxy<unknown>(`order/${queryOrderId}`)
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) {
          const raw = asRec(res.data) ?? {};
          const o = res.data as Partial<OrderDto>;
          const shipment = asRec(raw.__shipment__);

          if (raw.shipperId) setSelectedShipperId(Number(raw.shipperId));

          const mats =
            (Array.isArray(shipment?.materials) ? (shipment.materials as string[]) : null) ??
            o.shipmentMaterials ??
            [];
          if (mats.length > 0) setShipmentMaterials(mats);

          const natureList: string[] = Array.isArray(o.shipmentNature)
            ? [...o.shipmentNature]
            : [];
          if (shipment?.stackableItem) natureList.push("Stackable");
          if (shipment?.fragileItem) natureList.push("Fragile Items");
          if (shipment?.hazardousItem) natureList.push("Hazardous/Dangerous Goods");
          if (natureList.length > 0) setShipmentNature(Array.from(new Set(natureList)));

          const w = Number(shipment?.weight ?? o.totalWeight ?? 18);
          if (w > 0) setTotalWeight(w);

          const rawSpecArr = Array.isArray(raw.vehicleSpecification)
            ? raw.vehicleSpecification
            : null;
          if (rawSpecArr && rawSpecArr.length > 0) {
            const firstSpec = asRec(rawSpecArr[0]);
            const locSpecs = Array.isArray(firstSpec?.locationSpecification)
              ? firstSpec.locationSpecification
              : [];
            const firstLoc = asRec(locSpecs[0]);
            const pLoc = Array.isArray(firstLoc?.pickupLocation)
              ? asRec(firstLoc.pickupLocation[0])
              : null;
            const dLoc = Array.isArray(firstLoc?.deliveryLocation)
              ? asRec(firstLoc.deliveryLocation[0])
              : null;

            if (pLoc) {
              const pDiv = asRec(pLoc.administrativeDivision);
              const label = [pLoc.streetAddress, pDiv?.municipality, pDiv?.district, pDiv?.state]
                .filter(Boolean)
                .join(", ");
              if (label) setPickupLocation(label);
              const pCoords = asRec(pLoc.location)?.coordinates;
              if (Array.isArray(pCoords) && pCoords.length >= 2) {
                setPickupCoord({ lat: Number(pCoords[0]), lng: Number(pCoords[1]) });
                setPickupSelected(true);
              }
              if (typeof pLoc.date === "string") {
                setPickupDate(
                  action === "repeat"
                    ? dayjs().add(1, "day").format("YYYY-MM-DD")
                    : pLoc.date.slice(0, 10)
                );
              }
              const pParty = Array.isArray(pLoc.party) ? asRec(pLoc.party[0]) : null;
              if (pParty?.contactPersonName) {
                setPickupContactName(String(pParty.contactPersonName));
              }
              if (pParty?.contactPersonNumber) {
                setPickupContactNumber(String(pParty.contactPersonNumber));
              }
            }

            if (dLoc) {
              const dDiv = asRec(dLoc.administrativeDivision);
              const label = [dLoc.streetAddress, dDiv?.municipality, dDiv?.district, dDiv?.state]
                .filter(Boolean)
                .join(", ");
              if (label) setDeliveryLocation(label);
              const dCoords = asRec(dLoc.location)?.coordinates;
              if (Array.isArray(dCoords) && dCoords.length >= 2) {
                setDeliveryCoord({ lat: Number(dCoords[0]), lng: Number(dCoords[1]) });
                setDeliverySelected(true);
              }
              if (typeof dLoc.date === "string") {
                setDeliveryDate(
                  action === "repeat"
                    ? dayjs().add(2, "day").format("YYYY-MM-DD")
                    : dLoc.date.slice(0, 10)
                );
              }
              const dParty = Array.isArray(dLoc.party) ? asRec(dLoc.party[0]) : null;
              if (dParty?.contactPersonName) {
                setDeliveryContactName(String(dParty.contactPersonName));
              }
              if (dParty?.contactPersonNumber) {
                setDeliveryContactNumber(String(dParty.contactPersonNumber));
              }
            }

            const grouped = new Map<number, VehicleEntryDraft>();
            const hydratedSpecs: VehicleSpecRow[] = [];
            rawSpecArr.forEach((rawSpec, idx) => {
              const s = asRec(rawSpec) ?? {};
              const vt = asRec(s.vehicleType);
              const vtId = Number(vt?.vehicleTypeId ?? s.vehicleTypeId ?? 1);
              const vtName = String(vt?.typeName ?? s.vehicleTypeName ?? "Truck");
              const existing = grouped.get(vtId);
              if (existing) {
                existing.numberOfVehicles += 1;
              } else {
                grouped.set(vtId, {
                  key: `entry-${vtId}`,
                  vehicleTypeId: vtId,
                  vehicleTypeName: vtName,
                  numberOfVehicles: 1,
                  requestStatus: typeof s.requestStatus === "string" ? s.requestStatus : undefined,
                });
              }
              hydratedSpecs.push({
                key: `spec-${Number(s.vehicleSpecificationId ?? idx + 1)}-${idx}`,
                vehicleSpecificationId: Number(s.vehicleSpecificationId ?? idx + 1),
                vehicleTypeId: vtId,
                vehicleTypeName: vtName,
                weight: Number(s.weight ?? w),
                pickupLabour: Number(s.pickupLabourRequirement ?? 0),
                deliveryLabour: Number(s.deliveryLabourRequirement ?? 0),
                offerPrice: Number(s.offerPrice ?? 50000),
                estimatedFare: s.estimatedFare !== undefined ? Number(s.estimatedFare) : null,
                remarks: String(s.remarks ?? ""),
              });
            });
            setVehicleEntries(Array.from(grouped.values()));
            setSpecs(hydratedSpecs);
          } else {
            if (o.pickup) {
              setPickupLocation(o.pickup.locationName);
              setPickupCoord({ lat: o.pickup.lat, lng: o.pickup.lng });
              setPickupDate(
                action === "repeat" ? dayjs().add(1, "day").format("YYYY-MM-DD") : o.pickup.date
              );
              setPickupStartTime(o.pickup.startTime || "08:00");
              setPickupEndTime(o.pickup.endTime || "11:00");
              setPickupContactName(o.pickup.contactPersonName || "");
              setPickupContactNumber(o.pickup.contactPersonNumber || "");
            }
            if (o.delivery) {
              setDeliveryLocation(o.delivery.locationName);
              setDeliveryCoord({ lat: o.delivery.lat, lng: o.delivery.lng });
              setDeliveryDate(
                action === "repeat"
                  ? dayjs().add(2, "day").format("YYYY-MM-DD")
                  : o.delivery.date
              );
              setDeliveryStartTime(o.delivery.startTime || "10:00");
              setDeliveryEndTime(o.delivery.endTime || "15:00");
              setDeliveryContactName(o.delivery.contactPersonName || "");
              setDeliveryContactNumber(o.delivery.contactPersonNumber || "");
            }
            if (o.vehicleSpecifications?.length) {
              setVehicleEntries(
                o.vehicleSpecifications.map((s, idx) => ({
                  key: `entry-${s.vehicleTypeId}-${idx}`,
                  vehicleTypeId: s.vehicleTypeId,
                  vehicleTypeName: s.vehicleTypeName,
                  numberOfVehicles: s.quantity ?? 1,
                }))
              );
              setSpecs(
                o.vehicleSpecifications.map((s, idx) => ({
                  key: `spec-${s.vehicleSpecificationId ?? idx + 1}`,
                  vehicleSpecificationId: s.vehicleSpecificationId ?? idx + 1,
                  vehicleTypeId: s.vehicleTypeId,
                  vehicleTypeName: s.vehicleTypeName,
                  weight: s.weight,
                  pickupLabour: s.pickupLabour ?? 0,
                  deliveryLabour: s.deliveryLabour ?? 0,
                  offerPrice: s.offerPrice ?? 50000,
                  remarks: s.remarks ?? "",
                }))
              );
            }
          }

          if (action === "draft") {
            message.info(`Resumed draft ${o.orderCode ?? `#${queryOrderId}`}`);
            if (raw.savedPage === 2) setStep(1);
            if (raw.savedPage === 3) setStep(2);
          } else if (action === "repeat") {
            message.info(`Loaded template from ${o.orderCode ?? `#${queryOrderId}`}`);
          }
        } else {
          message.warning("Could not load order details; starting fresh.");
        }
      })
      .finally(() => {
        if (active) setHydrating(false);
      });
    return () => {
      active = false;
    };
  }, [queryOrderId, action]);

  const straightLineKm = useMemo(() => {
    if (!pickupSelected || !deliverySelected) return 0;
    const meters = haversineMeters(pickupCoord, deliveryCoord);
    return Math.max(1, Math.round(meters / 1000));
  }, [pickupSelected, deliverySelected, pickupCoord, deliveryCoord]);

  const distanceKm = useMemo(() => {
    if (roadRouteInfo && roadRouteInfo.distanceKm > 0) {
      return Math.max(1, Math.round(roadRouteInfo.distanceKm));
    }
    return straightLineKm;
  }, [roadRouteInfo, straightLineKm]);

  // Fetch accurate OSRM driving route via shared cache only once both locations are selected
  const routeCoordKey =
    pickupSelected && deliverySelected
      ? `${pickupCoord.lat.toFixed(5)},${pickupCoord.lng.toFixed(5)}|${deliveryCoord.lat.toFixed(5)},${deliveryCoord.lng.toFixed(5)}|${Math.round(totalWeight || 10)}`
      : "";

  useEffect(() => {
    if (!routeCoordKey) return;
    const controller = new AbortController();
    const [pickupPair, deliveryPair, weightStr] = routeCoordKey.split("|");
    const [pLat, pLng] = pickupPair.split(",").map(Number);
    const [dLat, dLng] = deliveryPair.split(",").map(Number);
    const weightTons = Number(weightStr) || 10;

    fetchCachedRoadRoute({
      waypoints: [
        { lat: pLat, lng: pLng },
        { lat: dLat, lng: dLng },
      ],
      alternatives: true,
      steps: true,
      vehicleProfile: { weightTons },
      signal: controller.signal,
    })
      .then((route) => {
        if (controller.signal.aborted || !route) return;
        setRoadRouteInfo({
          distanceKm: route.distanceKm,
          distanceMeters: route.distanceMeters,
          durationSeconds: route.durationSeconds,
          durationText: route.durationText,
          source: route.source,
          alternatives: route.alternatives,
          instructions: route.instructions,
          fuelEstimate: route.fuelEstimate,
          truckAdvisory: route.truckAdvisory,
        });
        setSelectedRouteId("route-0");
      })
      .catch(() => {
        // Fallback smoothly to straight-line estimate
      });
    return () => controller.abort();
  }, [routeCoordKey]);

  // Live OpenStreetMap place search for Pickup AutoComplete
  useEffect(() => {
    const q = debouncedPickupQuery.trim();
    if (q.length < 3) return;
    const controller = new AbortController();
    bffFetch<OsmSearchPlace[]>("geo/search", {
      query: { q, limit: 6, lang: "en" },
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted && res.success && Array.isArray(res.data)) {
          setOsmPickupHits(res.data);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [debouncedPickupQuery]);

  // Live OpenStreetMap place search for Delivery AutoComplete
  useEffect(() => {
    const q = debouncedDeliveryQuery.trim();
    if (q.length < 3) return;
    const controller = new AbortController();
    bffFetch<OsmSearchPlace[]>("geo/search", {
      query: { q, limit: 6, lang: "en" },
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted && res.success && Array.isArray(res.data)) {
          setOsmDeliveryHits(res.data);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [debouncedDeliveryQuery]);

  // Live OpenStreetMap place search inside Map Pin Modal
  useEffect(() => {
    const q = debouncedMapSearchQuery.trim();
    if (!mapModalTarget || q.length < 2) return;
    const controller = new AbortController();
    bffFetch<OsmSearchPlace[]>("geo/search", {
      query: { q, limit: 6, lang: "en" },
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted && res.success && Array.isArray(res.data)) {
          setOsmMapHits(res.data);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [debouncedMapSearchQuery, mapModalTarget]);

  const pickupOptions = useMemo(() => {
    const seen = new Set<string>();
    const merged: Array<{ value: string; label: string }> = [];
    for (const loc of [...savedPickupLocations, ...osmPickupHits]) {
      const label = loc.label;
      if (!label || seen.has(label)) continue;
      seen.add(label);
      merged.push({ value: label, label });
    }
    return merged;
  }, [savedPickupLocations, osmPickupHits]);

  const deliveryOptions = useMemo(() => {
    const seen = new Set<string>();
    const merged: Array<{ value: string; label: string }> = [];
    for (const loc of [...savedDeliveryLocations, ...osmDeliveryHits]) {
      const label = loc.label;
      if (!label || seen.has(label)) continue;
      seen.add(label);
      merged.push({ value: label, label });
    }
    return merged;
  }, [savedDeliveryLocations, osmDeliveryHits]);

  const shipperOptions = useMemo(() => {
    const seen = new Set<number>();
    const options: Array<{ value: number; label: string }> = [];
    for (const s of shippers) {
      const value = s.userId || s.shipperId;
      if (!value || seen.has(value)) continue;
      seen.add(value);
      options.push({
        value,
        label: formatShipperOptionLabel(s),
      });
    }
    return options;
  }, [shippers]);

  const selectedUnitName = useMemo(
    () => units.find((u) => u.unitId === unitId)?.name ?? "Ton",
    [units, unitId]
  );

  const distributedWeightSum = useMemo(
    () => specs.reduce((sum, s) => sum + (Number(s.weight) || 0), 0),
    [specs]
  );

  const weightMatchesRequest = useMemo(
    () => Math.abs(distributedWeightSum - totalWeight) < 0.001,
    [distributedWeightSum, totalWeight]
  );

  const estimatedTotal = useMemo(() => {
    return specs.reduce((sum, s) => sum + (Number(s.offerPrice) || 0), 0);
  }, [specs]);

  const updatePinCoord = async (target: "pickup" | "delivery", coord: GeoCoordinate) => {
    if (target === "pickup") {
      setPickupCoord(coord);
      setPickupSelected(true);
    } else {
      setDeliveryCoord(coord);
      setDeliverySelected(true);
    }
    setResolvingGeo(true);
    try {
      const res = await bffFetch<ReverseGeocodeResultItem[]>("geo/reverse-batch", {
        method: "POST",
        body: { coordinates: [coord] },
      });
      const label = res.success && res.data?.[0]?.label ? res.data[0].label : null;
      if (label) {
        if (target === "pickup") setPickupLocation(label);
        else setDeliveryLocation(label);
      }
    } finally {
      setResolvingGeo(false);
    }
  };

  const handleMapClick = async (coord: GeoCoordinate) => {
    if (!mapModalTarget) return;
    await updatePinCoord(mapModalTarget, coord);
  };

  const handleUseCurrentLocation = () => {
    if (!mapModalTarget) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      message.warning("Geolocation is not supported in this browser.");
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingGps(false);
        void updatePinCoord(mapModalTarget, {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => {
        setLocatingGps(false);
        message.warning("Unable to retrieve current GPS location.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleAddVehicleEntry = () => {
    if (!pendingVehicleTypeId) {
      message.error("Please select a vehicle type.");
      return;
    }
    if (!pendingVehicleCount || pendingVehicleCount <= 0) {
      message.error("Please set valid number of vehicles.");
      return;
    }
    const vt = vehicleTypes.find((v) => v.vehicleTypeId === pendingVehicleTypeId);
    setVehicleEntries((prev) => [
      ...prev,
      {
        key: `entry-${Date.now()}-${prev.length}`,
        vehicleTypeId: pendingVehicleTypeId,
        vehicleTypeName: vt?.name ?? `Vehicle Type #${pendingVehicleTypeId}`,
        numberOfVehicles: pendingVehicleCount,
      },
    ]);
    setPendingVehicleCount(1);
  };

  const ensureVehicleEntries = (): VehicleEntryDraft[] | null => {
    if (vehicleEntries.length > 0) return vehicleEntries;
    if (pendingVehicleTypeId && pendingVehicleCount > 0) {
      const vt = vehicleTypes.find((v) => v.vehicleTypeId === pendingVehicleTypeId);
      const fallbackEntry: VehicleEntryDraft = {
        key: `entry-${Date.now()}`,
        vehicleTypeId: pendingVehicleTypeId,
        vehicleTypeName: vt?.name ?? `Vehicle Type #${pendingVehicleTypeId}`,
        numberOfVehicles: pendingVehicleCount,
      };
      setVehicleEntries([fallbackEntry]);
      return [fallbackEntry];
    }
    return null;
  };

  const buildSpecsFromEntries = (entries: VehicleEntryDraft[], serverSpecs?: unknown[]): VehicleSpecRow[] => {
    if (Array.isArray(serverSpecs) && serverSpecs.length > 0) {
      const defaultPerSpecWeight = Number((totalWeight / serverSpecs.length).toFixed(2));
      return serverSpecs.map((rawItem, idx) => {
        const item = asRec(rawItem) ?? {};
        const vt = asRec(item.vehicleType);
        return {
          key: `spec-${Number(item.vehicleSpecificationId ?? idx + 1)}-${idx}`,
          vehicleSpecificationId: Number(item.vehicleSpecificationId ?? idx + 1),
          vehicleTypeId: Number(vt?.vehicleTypeId ?? item.vehicleTypeId ?? entries[0]?.vehicleTypeId ?? 1),
          vehicleTypeName: String(
            vt?.typeName ?? item.vehicleTypeName ?? entries[0]?.vehicleTypeName ?? "Truck"
          ),
          weight: Number(item.weight ?? defaultPerSpecWeight),
          pickupLabour: Number(item.pickupLabour ?? 0),
          deliveryLabour: Number(item.deliveryLabour ?? 0),
          offerPrice: Number(item.offerPrice ?? Math.round(distanceKm * 450)),
          estimatedFare: item.estimatedFare !== undefined ? Number(item.estimatedFare) : null,
          remarks: String(item.remarks ?? ""),
        };
      });
    }

    const expanded: VehicleSpecRow[] = [];
    const totalVehicles = entries.reduce((sum, e) => sum + e.numberOfVehicles, 0) || 1;
    const baseWeight = Math.floor((totalWeight / totalVehicles) * 1000) / 1000;
    let allocated = 0;

    let idxCounter = 0;
    entries.forEach((entry) => {
      for (let i = 0; i < entry.numberOfVehicles; i++) {
        idxCounter += 1;
        const isLast = idxCounter === totalVehicles;
        const w = isLast
          ? Number(Math.max(0, totalWeight - allocated).toFixed(3))
          : baseWeight;
        allocated = Number((allocated + w).toFixed(3));
        expanded.push({
          key: `spec-${entry.vehicleTypeId}-${idxCounter}`,
          vehicleSpecificationId: idxCounter,
          vehicleTypeId: entry.vehicleTypeId,
          vehicleTypeName: entry.vehicleTypeName,
          weight: w,
          pickupLabour: 0,
          deliveryLabour: 0,
          offerPrice: 0,
          estimatedFare: null,
          remarks: "",
        });
      }
    });
    return expanded;
  };

  const validateStep1 = (): VehicleEntryDraft[] | null => {
    if (showShipperSelector && shippers.length > 0 && !selectedShipperId) {
      message.error("Please select the shipper!");
      return null;
    }
    if (!pickupLocation.trim()) {
      message.error("Please select pickup location!");
      return null;
    }
    if (!pickupDate) {
      message.error("Please select pickup date!");
      return null;
    }
    if (!pickupContactName.trim() || !pickupContactNumber.trim()) {
      message.error("Please fill pickup contact person name and number!");
      return null;
    }
    if (shipmentMaterials.length === 0) {
      message.error("Please select materials!");
      return null;
    }
    if (!totalWeight || totalWeight <= 0) {
      message.error("Total weight must be greater than 0.");
      return null;
    }
    if (!deliveryLocation.trim()) {
      message.error("Please select delivery location!");
      return null;
    }
    if (!deliveryDate) {
      message.error("Please select delivery date!");
      return null;
    }
    if (dayjs(deliveryDate).isBefore(dayjs(pickupDate), "day")) {
      message.error("Delivery date cannot be earlier than pickup date.");
      return null;
    }
    if (!deliveryContactName.trim() || !deliveryContactNumber.trim()) {
      message.error("Please fill delivery contact person name and number!");
      return null;
    }
    const entries = ensureVehicleEntries();
    if (!entries || entries.length === 0) {
      message.error("Please add at least one vehicle type.");
      return null;
    }
    return entries;
  };

  const buildStep1Payload = (entries: VehicleEntryDraft[], mode: "save" | "next") => {
    const pickupDateStr = pickupDate ?? dayjs().format("YYYY-MM-DD");
    const deliveryDateStr = deliveryDate ?? dayjs().add(1, "day").format("YYYY-MM-DD");
    return {
      action: mode,
      status: mode === "save" ? "DRAFT" : "NEW",
      shipperId: selectedShipperId ?? userProfile?.user?.userId,
      weight: Number(totalWeight),
      totalWeight: Number(totalWeight),
      unitId,
      unitName: selectedUnitName,
      travelDistance: distanceKm,
      materials: shipmentMaterials,
      shipmentMaterials,
      shipmentNature,
      stackableItem: shipmentNature.includes("Stackable"),
      fragileItem: shipmentNature.includes("Fragile Items"),
      hazardousItem: shipmentNature.includes("Hazardous/Dangerous Goods"),
      pickup: {
        locationName: pickupLocation,
        lat: pickupCoord.lat,
        lng: pickupCoord.lng,
        date: pickupDateStr,
        startTime: pickupStartTime,
        endTime: pickupEndTime,
        contactPersonName: pickupContactName.trim(),
        contactPersonNumber: pickupContactNumber.trim(),
      },
      delivery: {
        locationName: deliveryLocation,
        lat: deliveryCoord.lat,
        lng: deliveryCoord.lng,
        date: deliveryDateStr,
        startTime: deliveryStartTime,
        endTime: deliveryEndTime,
        contactPersonName: deliveryContactName.trim(),
        contactPersonNumber: deliveryContactNumber.trim(),
      },
      pickupLocation: [
        {
          latitude: String(pickupCoord.lat),
          longitude: String(pickupCoord.lng),
          streetAddress: pickupLocation,
          date: pickupDateStr,
          timeFrom: dayjs(pickupStartTime, "HH:mm").format("hh:mm A"),
          timeTo: dayjs(pickupEndTime, "HH:mm").format("hh:mm A"),
          party: [
            {
              contactPersonName: pickupContactName.trim(),
              contactPersonNumber: pickupContactNumber.trim(),
            },
          ],
        },
      ],
      deliveryLocation: [
        {
          latitude: String(deliveryCoord.lat),
          longitude: String(deliveryCoord.lng),
          streetAddress: deliveryLocation,
          date: deliveryDateStr,
          timeFrom: dayjs(deliveryStartTime, "HH:mm").format("hh:mm A"),
          timeTo: dayjs(deliveryEndTime, "HH:mm").format("hh:mm A"),
          party: [
            {
              contactPersonName: deliveryContactName.trim(),
              contactPersonNumber: deliveryContactNumber.trim(),
            },
          ],
        },
      ],
      vehicles: entries.map((e) => ({
        vehicleTypeId: e.vehicleTypeId,
        numberOfVehicles: e.numberOfVehicles,
        requestStatus: e.requestStatus ?? "creating",
      })),
    };
  };

  const handleStep1Action = async (mode: "save" | "next") => {
    const entries = mode === "next" ? validateStep1() : ensureVehicleEntries() ?? [];
    if (mode === "next" && !entries) return;

    const payload = buildStep1Payload(entries ?? [], mode);
    if (mode === "save") setSavingDraft(true);
    else setSubmitting(true);

    try {
      const res =
        activeOrderId && action !== "repeat"
          ? await bffProxy<Record<string, unknown>>(`order/${activeOrderId}`, {
              method: "PUT",
              body: payload,
            })
          : await bffProxy<Record<string, unknown>>("order", {
              method: "POST",
              query: { action: mode },
              body: payload,
            });

      if (res.success) {
        const resObj = asRec(res.data) ?? {};
        const createdId = Number(resObj.orderId ?? activeOrderId ?? 0);
        if (createdId > 0) setActiveOrderId(createdId);

        if (mode === "save") {
          message.success("Order saved to draft.");
          router.push("/orders");
          return;
        }

        let serverSpecs = Array.isArray(resObj.vehicleSpecification)
          ? resObj.vehicleSpecification
          : undefined;
        if (!serverSpecs && createdId > 0) {
          const detailRes = await bffProxy<Record<string, unknown>>(`order/${createdId}`);
          if (detailRes.success && detailRes.data) {
            const dObj = asRec(detailRes.data);
            if (Array.isArray(dObj?.vehicleSpecification)) {
              serverSpecs = dObj.vehicleSpecification;
            }
          }
        }

        setSpecs(buildSpecsFromEntries(entries ?? [], serverSpecs));
        setStep(1);
      } else {
        message.error(res.error?.message ?? "Failed to submit Shipment Details.");
      }
    } finally {
      setSavingDraft(false);
      setSubmitting(false);
    }
  };

  const handleStep2Action = async (mode: "save" | "next") => {
    if (specs.length === 0) {
      message.error("No vehicle specifications available.");
      return;
    }
    if (mode === "next" && !weightMatchesRequest) {
      message.error(
        `Distributed weight (${distributedWeightSum} ${selectedUnitName}) must equal total request weight (${totalWeight} ${selectedUnitName}).`
      );
      return;
    }

    if (mode === "save") setSavingDraft(true);
    else setSubmitting(true);

    try {
      const targetId = activeOrderId ?? 1;
      const res = await bffProxy(`order/specification/${targetId}`, {
        method: "PUT",
        body: {
          action: mode,
          specification: specs.map((s) => ({
            vehicleSpecificationId: s.vehicleSpecificationId,
            weight: s.weight,
            pickupLabourRequirement: s.pickupLabour,
            deliveryLabourRequirement: s.deliveryLabour,
            remarks: s.remarks,
          })),
        },
      });
      if (res.success) {
        if (mode === "save") {
          message.success("Order saved to draft.");
          router.push("/orders");
        } else {
          setStep(2);
        }
      } else {
        message.error(res.error?.message ?? "Failed to update request details.");
      }
    } finally {
      setSavingDraft(false);
      setSubmitting(false);
    }
  };

  const handleApplyEstimatedFare = async () => {
    setEstimatingFare(true);
    try {
      const res = await bffProxy<Record<string, unknown>>("order/apply-estimated-fare", {
        method: "POST",
        body: {
          orderId: activeOrderId ?? undefined,
          travelDistance: distanceKm,
          weight: totalWeight,
          specifications: specs.map((s) => ({
            vehicleSpecificationId: s.vehicleSpecificationId,
            vehicleTypeId: s.vehicleTypeId,
            weight: s.weight,
          })),
        },
      });
      if (res.success) {
        const dataObj = asRec(res.data) ?? {};
        const estList = Array.isArray(dataObj.specifications)
          ? (dataObj.specifications as Array<Record<string, unknown>>)
          : null;
        const singleEst = Number(dataObj.estimatedPrice ?? dataObj.estimatedFare ?? 0);

        let appliedCount = 0;
        setSpecs((prev) =>
          prev.map((s) => {
            const matched = estList?.find(
              (item) => Number(item.vehicleSpecificationId) === s.vehicleSpecificationId
            );
            const rawFare = Number(
              matched?.estimatedFare ??
                (singleEst > 0 ? Math.round(singleEst / Math.max(1, prev.length)) : 0)
            );
            if (rawFare > 0) {
              appliedCount += 1;
              return {
                ...s,
                estimatedFare: rawFare,
                offerPrice: rawFare,
              };
            }
            return s;
          })
        );
        if (appliedCount > 0) {
          message.success("Estimated fare applied.");
        } else {
          message.warning(
            "Backend did not return an estimated fare for this route. Please enter your offer price manually."
          );
        }
      } else {
        message.error(res.error?.message ?? "Failed to calculate estimated fare.");
      }
    } finally {
      setEstimatingFare(false);
    }
  };

  const handleStep3Action = async (mode: "save" | "submit") => {
    const targetId = activeOrderId ?? 1;
    if (mode === "save") setSavingDraft(true);
    else setSubmitting(true);

    try {
      const endpoint =
        mode === "submit" && approvalPendingMode
          ? `order/specification/${targetId}/approval-pending`
          : `order/identify-vehicle/${targetId}`;

      const res = await bffProxy(endpoint, {
        method: "PUT",
        body: {
          action: mode,
          specification: specs.map((s) => ({
            vehicleSpecificationId: s.vehicleSpecificationId,
            weight: s.weight,
            pickupLabourRequirement: s.pickupLabour,
            deliveryLabourRequirement: s.deliveryLabour,
            offerPrice: s.offerPrice,
            remarks: s.remarks,
          })),
        },
      });

      if (res.success) {
        message.success(
          mode === "save"
            ? "Order saved to draft."
            : approvalPendingMode
            ? "Request submitted for approval."
            : "Request placed successfully!"
        );
        router.push("/orders");
      } else {
        message.error(res.error?.message ?? "Failed to finalize order.");
      }
    } finally {
      setSavingDraft(false);
      setSubmitting(false);
    }
  };

  const step2Columns: ColumnsType<VehicleSpecRow> = [
    {
      title: "Vehicle Type",
      dataIndex: "vehicleTypeName",
      width: 200,
    },
    {
      title: "Pickup Location",
      width: 180,
      render: () => pickupLocation,
    },
    {
      title: "Delivery Location",
      width: 180,
      render: () => deliveryLocation,
    },
    {
      title: "Material",
      width: 160,
      render: () => shipmentMaterials.join(", "),
    },
    {
      title: `Weight (${selectedUnitName})`,
      width: 140,
      render: (_, r, idx) => (
        <InputNumber
          min={0.001}
          step={0.1}
          style={{ width: "100%" }}
          status={!weightMatchesRequest ? "error" : undefined}
          value={r.weight}
          onChange={(val) =>
            setSpecs((prev) =>
              prev.map((item, i) =>
                i === idx ? { ...item, weight: Number(val ?? 0) } : item
              )
            )
          }
        />
      ),
    },
    {
      title: "Pickup Labour",
      width: 120,
      render: (_, r, idx) => (
        <InputNumber
          min={0}
          style={{ width: "100%" }}
          value={r.pickupLabour}
          onChange={(val) =>
            setSpecs((prev) =>
              prev.map((item, i) =>
                i === idx ? { ...item, pickupLabour: Number(val ?? 0) } : item
              )
            )
          }
        />
      ),
    },
    {
      title: "Delivery Labour",
      width: 120,
      render: (_, r, idx) => (
        <InputNumber
          min={0}
          style={{ width: "100%" }}
          value={r.deliveryLabour}
          onChange={(val) =>
            setSpecs((prev) =>
              prev.map((item, i) =>
                i === idx ? { ...item, deliveryLabour: Number(val ?? 0) } : item
              )
            )
          }
        />
      ),
    },
    {
      title: "Pick up Date/Time",
      width: 160,
      render: () => (
        <div>
          <div>{pickupDate}</div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {pickupStartTime} - {pickupEndTime}
          </Typography.Text>
        </div>
      ),
    },
    {
      title: "Delivery Date/Time",
      width: 160,
      render: () => (
        <div>
          <div>{deliveryDate}</div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {deliveryStartTime} - {deliveryEndTime}
          </Typography.Text>
        </div>
      ),
    },
    {
      title: "Remarks",
      width: 200,
      render: (_, r, idx) => (
        <Input
          value={r.remarks}
          placeholder="Optional remarks..."
          onChange={(e) =>
            setSpecs((prev) =>
              prev.map((item, i) =>
                i === idx ? { ...item, remarks: e.target.value } : item
              )
            )
          }
        />
      ),
    },
  ];

  const step3Columns: ColumnsType<VehicleSpecRow> = [
    {
      title: "Vehicle Type",
      dataIndex: "vehicleTypeName",
      width: 180,
    },
    {
      title: "Pickup Location",
      width: 170,
      render: () => pickupLocation,
    },
    {
      title: "Delivery Location",
      width: 170,
      render: () => deliveryLocation,
    },
    {
      title: "Material",
      width: 150,
      render: () => shipmentMaterials.join(", "),
    },
    {
      title: "Weight",
      width: 100,
      render: (_, r) => `${r.weight} ${selectedUnitName}`,
    },
    {
      title: "Pickup / Delivery Labour",
      width: 140,
      render: (_, r) => `${r.pickupLabour} / ${r.deliveryLabour}`,
    },
    {
      title: "Offer Price",
      width: 160,
      render: (_, r, idx) => (
        <InputNumber
          addonBefore="Rs."
          min={0}
          step={500}
          style={{ width: "100%" }}
          value={r.offerPrice}
          onChange={(val) =>
            setSpecs((prev) =>
              prev.map((item, i) =>
                i === idx ? { ...item, offerPrice: Number(val ?? 0) } : item
              )
            )
          }
        />
      ),
    },
    {
      title: "Estimated Rate",
      width: 130,
      render: (_, r) =>
        r.estimatedFare !== undefined && r.estimatedFare !== null
          ? formatNpr(r.estimatedFare)
          : "—",
    },
    {
      title: "Remarks",
      dataIndex: "remarks",
      width: 180,
      render: (v: string) => v || "—",
    },
  ];

  if (hydrating) {
    return (
      <div style={{ padding: 64, textAlign: "center" }}>
        <Spin size="large" tip="Loading order draft..." />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={
          action === "draft"
            ? "Resume Order Draft"
            : action === "repeat"
            ? "Repeat Order Request"
            : "Create New Request"
        }
        subtitle="Complete Shipment Details, Request Details, and Summary to dispatch your freight request."
        backHref="/orders"
        breadcrumbs={[
          { title: "Requests & Bids", href: "/orders" },
          { title: "Create New Request" },
        ]}
        extra={
          <Space wrap>
            <Button icon={<UploadOutlined />} onClick={() => router.push("/orders/create/csv")}>
              Via CSV file
            </Button>
            <Button icon={<TableOutlined />} onClick={() => router.push("/orders/create/table")}>
              Table Entry
            </Button>
          </Space>
        }
      />

      <Card style={{ marginBottom: 20, borderRadius: 10 }}>
        <Steps
          current={step}
          onChange={(next) => {
            if (next < step) setStep(next);
          }}
          items={[
            { title: "Shipment Details" },
            { title: "Request Details" },
            { title: "Summary" },
          ]}
        />
      </Card>

      {step === 0 && (
        <Space direction="vertical" size={16} style={{ width: "100%" }}>
          {showShipperSelector && (
            <Card style={{ borderRadius: 10 }}>
              <Form layout="vertical">
                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item label="Please select the shipper" required>
                      <Select
                        showSearch
                        allowClear
                        loading={shippersLoading}
                        placeholder="Select shipper"
                        optionFilterProp="label"
                        notFoundContent={
                          shippersLoading ? "Loading shippers..." : "No shippers found"
                        }
                        value={selectedShipperId}
                        onChange={(v) => setSelectedShipperId(v)}
                        options={shipperOptions}
                      />
                    </Form.Item>
                  </Col>
                </Row>
              </Form>
            </Card>
          )}

          {/* Pickup Details + Contact Person Details + Shipment Details */}
          <Card title="Pickup Details" style={{ borderRadius: 10 }}>
            <Form layout="vertical">
              <Row gutter={12} align="bottom">
                <Col xs={24} md={19}>
                  <Form.Item label="Select Location" required>
                    <AutoComplete
                      value={pickupLocation}
                      onChange={(v) => setPickupLocation(v)}
                      onSelect={(val) => {
                        const match =
                          osmPickupHits.find((l) => l.label === val) ??
                          savedPickupLocations.find((l) => l.label === val);
                        setPickupLocation(val);
                        if (match) {
                          setPickupCoord({ lat: match.lat, lng: match.lng });
                          setPickupSelected(true);
                        }
                      }}
                      options={pickupOptions}
                      placeholder="Search OpenStreetMap or select saved pickup location"
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={5}>
                  <Form.Item>
                    <Button
                      block
                      icon={<EnvironmentOutlined />}
                      onClick={() => setMapModalTarget("pickup")}
                    >
                      Pin on Map
                    </Button>
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item label="Pickup Date" required>
                    <NepaliDateInput
                      value={pickupDate}
                      onChange={(ad) => {
                        setPickupDate(ad);
                        if (ad && deliveryDate && dayjs(deliveryDate).isBefore(dayjs(ad), "day")) {
                          setDeliveryDate(null);
                        }
                      }}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item label="Pickup Time" required>
                    <TimePicker.RangePicker
                      style={{ width: "100%" }}
                      format="HH:mm"
                      value={[dayjs(pickupStartTime, "HH:mm"), dayjs(pickupEndTime, "HH:mm")]}
                      onChange={(vals) => {
                        setPickupStartTime(vals?.[0] ? vals[0].format("HH:mm") : "08:00");
                        setPickupEndTime(vals?.[1] ? vals[1].format("HH:mm") : "11:00");
                      }}
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Divider orientation="left" style={{ margin: "12px 0" }}>
                Contact Person Details
              </Divider>
              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item label="Contact Name" required>
                    <Input
                      value={pickupContactName}
                      onChange={(e) => setPickupContactName(e.target.value)}
                      placeholder="Full name"
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item label="Contact Number" required>
                    <Input
                      value={pickupContactNumber}
                      onChange={(e) => setPickupContactNumber(e.target.value)}
                      placeholder="98XXXXXXXX"
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Divider orientation="left" style={{ margin: "12px 0" }}>
                Shipment Details
              </Divider>
              <Row gutter={16}>
                <Col xs={24} md={10}>
                  <Form.Item label="Materials" required>
                    <Select
                      mode="multiple"
                      placeholder="Select materials"
                      value={shipmentMaterials}
                      onChange={setShipmentMaterials}
                      options={SHIPMENT_MATERIALS.map((m) => ({ value: m, label: m }))}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={8}>
                  <Form.Item label="Total Weight" required>
                    <InputNumber
                      style={{ width: "100%" }}
                      min={0.5}
                      step={0.5}
                      value={totalWeight}
                      onChange={(v) => setTotalWeight(Number(v ?? 0))}
                      addonAfter={
                        <Select
                          value={unitId}
                          onChange={setUnitId}
                          style={{ width: 90 }}
                          options={units.map((u) => ({
                            value: u.unitId,
                            label: u.name,
                          }))}
                        />
                      }
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={6}>
                  <Form.Item label="Materials Nature">
                    <Checkbox.Group
                      value={shipmentNature}
                      onChange={(vals) => setShipmentNature(vals as string[])}
                      style={{ display: "flex", flexDirection: "column", gap: 4 }}
                      options={SHIPMENT_NATURES.map((n) => ({ value: n, label: n }))}
                    />
                  </Form.Item>
                </Col>
              </Row>
            </Form>
          </Card>

          {/* Delivery Details + Vehicle Type */}
          <Card title="Delivery Details" style={{ borderRadius: 10 }}>
            <Form layout="vertical">
              <Row gutter={12} align="bottom">
                <Col xs={24} md={19}>
                  <Form.Item label="Select Location" required>
                    <AutoComplete
                      value={deliveryLocation}
                      onChange={(v) => setDeliveryLocation(v)}
                      onSelect={(val) => {
                        const match =
                          osmDeliveryHits.find((l) => l.label === val) ??
                          savedDeliveryLocations.find((l) => l.label === val);
                        setDeliveryLocation(val);
                        if (match) {
                          setDeliveryCoord({ lat: match.lat, lng: match.lng });
                          setDeliverySelected(true);
                        }
                      }}
                      options={deliveryOptions}
                      placeholder="Search OpenStreetMap or select saved delivery location"
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={5}>
                  <Form.Item>
                    <Button
                      block
                      icon={<EnvironmentOutlined />}
                      onClick={() => setMapModalTarget("delivery")}
                    >
                      Pin on Map
                    </Button>
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item label="Delivery Date" required>
                    <NepaliDateInput
                      value={deliveryDate}
                      onChange={(ad) => setDeliveryDate(ad)}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item label="Delivery Time" required>
                    <TimePicker.RangePicker
                      style={{ width: "100%" }}
                      format="HH:mm"
                      value={[dayjs(deliveryStartTime, "HH:mm"), dayjs(deliveryEndTime, "HH:mm")]}
                      onChange={(vals) => {
                        setDeliveryStartTime(vals?.[0] ? vals[0].format("HH:mm") : "10:00");
                        setDeliveryEndTime(vals?.[1] ? vals[1].format("HH:mm") : "15:00");
                      }}
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Divider orientation="left" style={{ margin: "12px 0" }}>
                Contact Person Details
              </Divider>
              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item label="Contact Name" required>
                    <Input
                      value={deliveryContactName}
                      onChange={(e) => setDeliveryContactName(e.target.value)}
                      placeholder="Full name"
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item label="Contact Number" required>
                    <Input
                      value={deliveryContactNumber}
                      onChange={(e) => setDeliveryContactNumber(e.target.value)}
                      placeholder="98XXXXXXXX"
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Divider orientation="left" style={{ margin: "12px 0" }}>
                Vehicle Type
              </Divider>
              <Row gutter={16} align="bottom">
                <Col xs={24} md={12}>
                  <Form.Item label="Vehicle Type" required>
                    <Select
                      showSearch
                      optionFilterProp="label"
                      placeholder="Select vehicle type"
                      value={pendingVehicleTypeId}
                      onChange={(val) => setPendingVehicleTypeId(val)}
                      options={vehicleTypes.map((v) => ({
                        value: v.vehicleTypeId,
                        label: v.capacity
                          ? `${v.name} (${v.capacity} ${v.unitName ?? "Ton"})`
                          : v.name,
                      }))}
                    />
                  </Form.Item>
                </Col>
                <Col xs={16} md={7}>
                  <Form.Item label="Number of Vehicles" required>
                    <InputNumber
                      style={{ width: "100%" }}
                      min={1}
                      value={pendingVehicleCount}
                      onChange={(v) => setPendingVehicleCount(Number(v ?? 1))}
                    />
                  </Form.Item>
                </Col>
                <Col xs={8} md={5}>
                  <Form.Item>
                    <Button
                      block
                      type="dashed"
                      icon={<PlusOutlined />}
                      onClick={handleAddVehicleEntry}
                    >
                      Add Vehicle
                    </Button>
                  </Form.Item>
                </Col>
              </Row>

              {vehicleEntries.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <Space wrap>
                    {vehicleEntries.map((entry, idx) => (
                      <Tag
                        key={entry.key}
                        color="orange"
                        closable
                        onClose={() =>
                          setVehicleEntries((prev) => prev.filter((_, i) => i !== idx))
                        }
                        style={{ padding: "4px 10px", fontSize: 13 }}
                      >
                        {entry.vehicleTypeName} × {entry.numberOfVehicles}
                      </Tag>
                    ))}
                  </Space>
                </div>
              )}
            </Form>

            <Divider />
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <Space>
                <Button onClick={() => router.push("/orders")}>Cancel</Button>
                <Button
                  icon={<SaveOutlined />}
                  loading={savingDraft}
                  onClick={() => void handleStep1Action("save")}
                >
                  Save
                </Button>
              </Space>
              <Button
                type="primary"
                loading={submitting}
                onClick={() => void handleStep1Action("next")}
              >
                Next
              </Button>
            </div>
          </Card>
        </Space>
      )}

      {step === 1 && (
        <Card title="Request Details" style={{ borderRadius: 10 }}>
          {!weightMatchesRequest && (
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: 16 }}
              message="Weight distribution mismatch"
              description={`Distributed weight (${distributedWeightSum} ${selectedUnitName}) must equal Total Request Weight (${totalWeight} ${selectedUnitName}).`}
            />
          )}

          <Table<VehicleSpecRow>
            rowKey="key"
            pagination={false}
            scroll={{ x: 1350 }}
            dataSource={specs}
            columns={step2Columns}
          />

          <div style={{ marginTop: 14 }}>
            <Typography.Text strong>
              Total Weight: {distributedWeightSum} out of {totalWeight} {selectedUnitName}
            </Typography.Text>
          </div>

          <Divider />
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <Space>
              <Button onClick={() => setStep(0)}>Previous</Button>
              <Button
                icon={<SaveOutlined />}
                loading={savingDraft}
                onClick={() => void handleStep2Action("save")}
              >
                Save
              </Button>
            </Space>
            <Button
              type="primary"
              loading={submitting}
              disabled={!weightMatchesRequest}
              onClick={() => void handleStep2Action("next")}
            >
              Next
            </Button>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Space direction="vertical" size={16} style={{ width: "100%" }}>
          <Card
            title="Summary"
            style={{ borderRadius: 10 }}
            extra={
              <Button
                icon={<CalculatorOutlined />}
                loading={estimatingFare}
                onClick={handleApplyEstimatedFare}
              >
                Apply Estimated Fare
              </Button>
            }
          >
            <Table<VehicleSpecRow>
              rowKey="key"
              pagination={false}
              scroll={{ x: 1250 }}
              dataSource={specs}
              columns={step3Columns}
            />
          </Card>

          <Card title="Shipment & Route Overview" style={{ borderRadius: 10 }}>
            <Descriptions bordered column={{ xs: 1, sm: 2, md: 3 }} size="small">
              <Descriptions.Item label="Materials">
                {shipmentMaterials.join(", ")}
              </Descriptions.Item>
              <Descriptions.Item label="Materials Nature">
                {shipmentNature.join(", ") || "Standard"}
              </Descriptions.Item>
              <Descriptions.Item label="Total Weight">
                {totalWeight} {selectedUnitName}
              </Descriptions.Item>
              <Descriptions.Item label="Pickup">
                {pickupLocation} ({pickupDate})
              </Descriptions.Item>
              <Descriptions.Item label="Delivery">
                {deliveryLocation} ({deliveryDate})
              </Descriptions.Item>
              <Descriptions.Item label="Road Distance">
                {roadRouteInfo
                  ? `${roadRouteInfo.distanceKm} km (~${roadRouteInfo.durationText})`
                  : `~${distanceKm} km`}
              </Descriptions.Item>
              <Descriptions.Item label="Total Offer Price">
                <Typography.Text strong style={{ color: color.PRIMARY, fontSize: 16 }}>
                  {formatNpr(estimatedTotal)}
                </Typography.Text>
              </Descriptions.Item>
            </Descriptions>

            <div style={{ marginTop: 16 }}>
              <Typography.Text strong style={{ display: "block", marginBottom: 8 }}>
                Directional Road Route &amp; 3D Freight Preview
              </Typography.Text>
              <MapCanvas
                center={{
                  lat: (pickupCoord.lat + deliveryCoord.lat) / 2,
                  lng: (pickupCoord.lng + deliveryCoord.lng) / 2,
                }}
                zoom={8}
                height={320}
                markers={[
                  {
                    id: "pickup",
                    lat: pickupCoord.lat,
                    lng: pickupCoord.lng,
                    title: "Pickup Location",
                    subtitle: pickupLocation,
                    color: color.SUCCESS,
                    pinLabel: "P",
                  },
                  {
                    id: "delivery",
                    lat: deliveryCoord.lat,
                    lng: deliveryCoord.lng,
                    title: "Delivery Location",
                    subtitle: deliveryLocation,
                    color: color.PRIMARY,
                    pinLabel: "D",
                  },
                ]}
                routePoints={[pickupCoord, deliveryCoord]}
                onRouteResolved={(info) => setRoadRouteInfo(info)}
              />
            </div>

            <div style={{ marginTop: 14 }}>
              <Checkbox
                checked={approvalPendingMode}
                onChange={(e) => setApprovalPendingMode(e.target.checked)}
              >
                Submit as Approval Pending
              </Checkbox>
            </div>

            <Divider />
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <Space>
                <Button onClick={() => setStep(1)}>Previous</Button>
                <Button
                  icon={<SaveOutlined />}
                  loading={savingDraft}
                  onClick={() => void handleStep3Action("save")}
                >
                  Save
                </Button>
              </Space>
              <Button
                type="primary"
                icon={<SendOutlined />}
                loading={submitting}
                onClick={() => void handleStep3Action("submit")}
              >
                Submit
              </Button>
            </div>
          </Card>
        </Space>
      )}

      <Modal
        open={Boolean(mapModalTarget)}
        centered
        title={`Pin ${mapModalTarget === "pickup" ? "Pickup" : "Delivery"} Location (OpenStreetMap)`}
        onCancel={() => {
          setMapModalTarget(null);
          setMapSearchQuery("");
          setOsmMapHits([]);
        }}
        onOk={() => {
          setMapModalTarget(null);
          setMapSearchQuery("");
          setOsmMapHits([]);
        }}
        width={880}
        styles={{ body: { maxHeight: "76vh", overflowY: "auto", paddingTop: 8 } }}
      >
        <Space direction="vertical" size={8} style={{ width: "100%", marginBottom: 10 }}>
          <Row gutter={[8, 8]} align="middle">
            <Col xs={24} sm={17}>
              <AutoComplete
                style={{ width: "100%" }}
                value={mapSearchQuery}
                onChange={(v) => setMapSearchQuery(v)}
                onSelect={(val) => {
                  const hit = osmMapHits.find((h) => h.label === val);
                  if (hit && mapModalTarget) {
                    const coord = { lat: hit.lat, lng: hit.lng };
                    if (mapModalTarget === "pickup") {
                      setPickupCoord(coord);
                      setPickupSelected(true);
                      setPickupLocation(hit.label);
                    } else {
                      setDeliveryCoord(coord);
                      setDeliverySelected(true);
                      setDeliveryLocation(hit.label);
                    }
                    setRecentPlaces(
                      recordRecentSearch({ label: hit.label, lat: hit.lat, lng: hit.lng })
                    );
                  }
                }}
                options={osmMapHits.map((h) => ({
                  value: h.label,
                  label: `${h.label} (${h.lat.toFixed(4)}, ${h.lng.toFixed(4)})`,
                }))}
                placeholder="Search OpenStreetMap street, chowk, highway, or city..."
                allowClear
              />
            </Col>
            <Col xs={24} sm={7}>
              <Button
                block
                icon={<AimOutlined />}
                loading={locatingGps}
                onClick={handleUseCurrentLocation}
              >
                Use My Location
              </Button>
            </Col>
          </Row>

          {/* Manual lat/lng precision inputs + Save Place */}
          <Row gutter={[8, 6]} align="middle">
            <Col xs={8} sm={5}>
              <InputNumber
                size="small"
                style={{ width: "100%" }}
                step={0.0005}
                min={-90}
                max={90}
                addonBefore="Lat"
                value={mapModalTarget === "pickup" ? pickupCoord.lat : deliveryCoord.lat}
                onChange={(v) => {
                  const num = Number(v);
                  if (!Number.isFinite(num) || !mapModalTarget) return;
                  if (mapModalTarget === "pickup") {
                    setPickupCoord((prev) => ({ ...prev, lat: num }));
                    setPickupSelected(true);
                  } else {
                    setDeliveryCoord((prev) => ({ ...prev, lat: num }));
                    setDeliverySelected(true);
                  }
                }}
              />
            </Col>
            <Col xs={8} sm={5}>
              <InputNumber
                size="small"
                style={{ width: "100%" }}
                step={0.0005}
                min={-180}
                max={180}
                addonBefore="Lng"
                value={mapModalTarget === "pickup" ? pickupCoord.lng : deliveryCoord.lng}
                onChange={(v) => {
                  const num = Number(v);
                  if (!Number.isFinite(num) || !mapModalTarget) return;
                  if (mapModalTarget === "pickup") {
                    setPickupCoord((prev) => ({ ...prev, lng: num }));
                    setPickupSelected(true);
                  } else {
                    setDeliveryCoord((prev) => ({ ...prev, lng: num }));
                    setDeliverySelected(true);
                  }
                }}
              />
            </Col>
            <Col xs={8} sm={6}>
              <Select
                size="small"
                style={{ width: "100%" }}
                value={saveKind}
                onChange={(v) => setSaveKind(v)}
                options={[
                  { label: "Warehouse", value: "warehouse" },
                  { label: "Factory", value: "factory" },
                  { label: "Depot", value: "depot" },
                  { label: "Home", value: "home" },
                ]}
              />
            </Col>
            <Col xs={24} sm={8}>
              <Button
                size="small"
                block
                onClick={() => {
                  if (!mapModalTarget) return;
                  const coord = mapModalTarget === "pickup" ? pickupCoord : deliveryCoord;
                  const label = mapModalTarget === "pickup" ? pickupLocation : deliveryLocation;
                  setSavedPlaces(
                    savePlace({
                      label: label || `${coord.lat.toFixed(4)}, ${coord.lng.toFixed(4)}`,
                      kind: saveKind,
                      lat: coord.lat,
                      lng: coord.lng,
                    })
                  );
                  message.success(`Saved to ${saveKind} places.`);
                }}
              >
                Save Current Place
              </Button>
            </Col>
          </Row>

          {/* Recent Searches & Saved Places chips */}
          {(savedPlaces.length > 0 || recentPlaces.length > 0) && (
            <Space wrap size={[4, 4]}>
              {savedPlaces.slice(0, 4).map((sp) => (
                <Tag
                  key={sp.id}
                  color="purple"
                  style={{ cursor: "pointer" }}
                  onClick={() => {
                    if (!mapModalTarget) return;
                    if (mapModalTarget === "pickup") {
                      setPickupCoord({ lat: sp.lat, lng: sp.lng });
                      setPickupSelected(true);
                      setPickupLocation(sp.label);
                    } else {
                      setDeliveryCoord({ lat: sp.lat, lng: sp.lng });
                      setDeliverySelected(true);
                      setDeliveryLocation(sp.label);
                    }
                  }}
                >
                  [{sp.kind}] {sp.label.slice(0, 22)}
                </Tag>
              ))}
              {recentPlaces.slice(0, 3).map((rp) => (
                <Tag
                  key={`${rp.label}-${rp.ts}`}
                  style={{ cursor: "pointer" }}
                  onClick={() => {
                    if (!mapModalTarget) return;
                    if (mapModalTarget === "pickup") {
                      setPickupCoord({ lat: rp.lat, lng: rp.lng });
                      setPickupSelected(true);
                      setPickupLocation(rp.label);
                    } else {
                      setDeliveryCoord({ lat: rp.lat, lng: rp.lng });
                      setDeliverySelected(true);
                      setDeliveryLocation(rp.label);
                    }
                  }}
                >
                  Recent: {rp.label.slice(0, 20)}
                </Tag>
              ))}
            </Space>
          )}

          <Space wrap>
            {(roadRouteInfo || distanceKm > 0) && (
              <Tag color="blue">
                {roadRouteInfo
                  ? `${roadRouteInfo.source === "osrm" ? "Road" : "Est. Road"}: ${roadRouteInfo.distanceKm} km · ~${roadRouteInfo.durationText}`
                  : `Estimated Distance: ~${distanceKm} km`}
              </Tag>
            )}
            {roadRouteInfo?.fuelEstimate && (
              <Tag color="orange">
                Est. Fuel: {roadRouteInfo.fuelEstimate.litres}L (~NPR{" "}
                {roadRouteInfo.fuelEstimate.costNpr.toLocaleString()})
              </Tag>
            )}
            <Tag color="green">
              {mapModalTarget === "pickup"
                ? `Pickup: ${pickupCoord.lat.toFixed(5)}, ${pickupCoord.lng.toFixed(5)}`
                : `Delivery: ${deliveryCoord.lat.toFixed(5)}, ${deliveryCoord.lng.toFixed(5)}`}
            </Tag>
            {resolvingGeo && <Tag color="processing">Resolving exact OSM address...</Tag>}
          </Space>

          {/* Alternative route selector chips */}
          {roadRouteInfo?.alternatives && roadRouteInfo.alternatives.length > 0 && (
            <Space wrap size={[6, 4]}>
              <Tag
                color={selectedRouteId === "route-0" ? "blue" : "default"}
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedRouteId("route-0")}
              >
                Primary ({roadRouteInfo.distanceKm} km · ~{roadRouteInfo.durationText})
              </Tag>
              {roadRouteInfo.alternatives.map((alt) => (
                <Tag
                  key={alt.id}
                  color={selectedRouteId === alt.id ? "blue" : "default"}
                  style={{ cursor: "pointer" }}
                  onClick={() => setSelectedRouteId(alt.id)}
                >
                  {alt.label} ({alt.distanceKm} km · ~{alt.durationText})
                </Tag>
              ))}
            </Space>
          )}
        </Space>

        <MapCanvas
          center={mapModalTarget === "pickup" ? pickupCoord : deliveryCoord}
          zoom={12}
          height={340}
          fitBounds={false}
          requestAlternatives
          requestSteps
          vehicleWeightTons={totalWeight || 10}
          selectedRouteId={selectedRouteId}
          onSelectRouteOption={(opt) => setSelectedRouteId(opt.id)}
          markers={[
            ...(pickupSelected
              ? [
                  {
                    id: "pickup",
                    lat: pickupCoord.lat,
                    lng: pickupCoord.lng,
                    title: "Pickup Location",
                    subtitle: pickupLocation,
                    color: color.SUCCESS,
                    draggable: true,
                    pinLabel: "P",
                  },
                ]
              : []),
            ...(deliverySelected
              ? [
                  {
                    id: "delivery",
                    lat: deliveryCoord.lat,
                    lng: deliveryCoord.lng,
                    title: "Delivery Location",
                    subtitle: deliveryLocation,
                    color: color.PRIMARY,
                    draggable: true,
                    pinLabel: "D",
                  },
                ]
              : []),
          ]}
          routePoints={pickupSelected && deliverySelected ? [pickupCoord, deliveryCoord] : []}
          onMapClick={handleMapClick}
          onMarkerDragEnd={(id, coord) => {
            if (id === "pickup" || id === "delivery") {
              void updatePinCoord(id, coord);
            }
          }}
          onRouteResolved={(info) => setRoadRouteInfo(info)}
        />

        {roadRouteInfo?.truckAdvisory && (
          <Alert
            type="warning"
            showIcon
            style={{ marginTop: 10 }}
            message="Heavy Truck Verification Advisory"
            description={roadRouteInfo.truckAdvisory.warnings.join(" ")}
          />
        )}

        {roadRouteInfo?.instructions && roadRouteInfo.instructions.length > 0 && (
          <Collapse
            size="small"
            style={{ marginTop: 8 }}
            items={[
              {
                key: "steps",
                label: `Turn-by-Turn Road Instructions (${roadRouteInfo.instructions.length} steps)`,
                children: (
                  <ol style={{ margin: 0, paddingLeft: 18, maxHeight: 160, overflowY: "auto" }}>
                    {roadRouteInfo.instructions.map((s) => (
                      <li key={s.index} style={{ fontSize: 12, marginBottom: 4 }}>
                        {s.text}{" "}
                        <Typography.Text type="secondary">
                          ({(s.distanceMeters / 1000).toFixed(1)} km)
                        </Typography.Text>
                      </li>
                    ))}
                  </ol>
                ),
              },
            ]}
          />
        )}
      </Modal>
    </div>
  );
}

export default OrderCreateWizard;
