"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import {
  Button,
  Card,
  Checkbox,
  Col,
  Divider,
  Form,
  Input,
  InputNumber,
  Radio,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  Table,
  Tabs,
  Typography,
} from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import { useRouter } from "next/navigation";
import { hasPermission, isPlatformAdmin } from "@/core/auth/rbac";
import type {
  VehicleCategory,
  VehicleDto,
  VehicleOwnerDto,
} from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import FileUploadField from "@/features/shared/components/FileUploadField";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { useUnsavedChangesGuard } from "@/features/shared/hooks/useUnsavedChangesGuard";
import { normalizeVehicleOwner } from "@/features/users-roles/normalizers";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { fleetApi } from "../../api/fleetApi";
import {
  normalizeVehicle,
  normalizeVehicleCategory,
  normalizeVehicleType,
  type NormalizedVehicleType,
} from "../../api/fleetNormalizers";
import {
  EMBOSSED_STATES,
  formatPlateParts,
  NEPAL_PROVINCES,
  NEPAL_ZONES,
  PLATE_SYMBOLS,
  type PlateType,
} from "../../utils/plateNumber";
import AccessRestrictedCard from "../AccessRestrictedCard";

interface PlateColorOption {
  id?: number;
  plateColorId?: number;
  key?: string;
  value?: string;
  colorName?: string;
}

interface InsuranceCompanyOption {
  insuranceCompanyId?: number;
  id?: number;
  insuranceCompanyName?: string;
  name?: string;
}

interface PolicyTypeOption {
  policyTypeId?: number;
  id?: number;
  name?: string;
  policyTypeName?: string;
}

interface SthaniyaOption {
  sthaniyaSanghId?: number;
  id?: number;
  sthaniyaSanghName?: string;
  name?: string;
}

interface OwnerRowItem {
  key: string;
  vehicleOwnerId?: number;
  ownerType: "BENEFICIARY" | "PAPER";
  ownerName: string;
  contactNumber: string;
  address?: string | null;
  subType?: string;
  isMainPaperOwner: boolean;
}

interface ExistingDocumentIds {
  checkPassDocumentId?: number;
  routePermitDocumentId?: number;
  insuranceDocumentId?: number;
  bluebookDocumentId?: number;
}

function asObj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

function extractMediaId(file?: UploadFile): number | undefined {
  if (!file) return undefined;
  const r = asObj(file.response);
  const nested = asObj(r.data);
  const raw = r.mediaId ?? nested.mediaId ?? r.id ?? nested.id;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function extractFileUrl(file?: UploadFile): string | undefined {
  if (!file) return undefined;
  const r = asObj(file.response);
  const nested = asObj(r.data);
  const url = r.fileUrl ?? nested.fileUrl ?? r.path ?? nested.path ?? file.url;
  return typeof url === "string" && url.trim() ? url.trim() : undefined;
}

function makeExpiryAfterValidator(
  form: ReturnType<typeof Form.useForm>[0],
  startFieldName: string,
  errorText: string
) {
  return async (_: unknown, value: unknown) => {
    const startVal = form.getFieldValue(startFieldName) as string | null | undefined;
    if (!value || !startVal) return;
    const startTime = new Date(startVal).getTime();
    const expiryTime = new Date(String(value)).getTime();
    if (Number.isFinite(startTime) && Number.isFinite(expiryTime) && expiryTime <= startTime) {
      throw new Error(errorText);
    }
  };
}

export function VehicleFormView({ vehicleId }: { vehicleId?: string }) {
  const router = useRouter();
  const [form] = Form.useForm();
  const userProfile = useAppStore((s) => s.userProfile);
  const adminMode = isPlatformAdmin(userProfile);
  const isEdit = Boolean(vehicleId);
  const canAccess = hasPermission(userProfile, isEdit ? "vehicle:update" : "vehicle:create");

  const [activeTab, setActiveTab] = useState("details");
  const [loading, setLoading] = useState(canAccess);
  const [submitting, setSubmitting] = useState(false);

  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [vehicleTypes, setVehicleTypes] = useState<NormalizedVehicleType[]>([]);
  const [plateColors, setPlateColors] = useState<PlateColorOption[]>([]);
  const [insuranceCompanies, setInsuranceCompanies] = useState<InsuranceCompanyOption[]>([]);
  const [policyTypes, setPolicyTypes] = useState<PolicyTypeOption[]>([]);
  const [sthaniyaList, setSthaniyaList] = useState<SthaniyaOption[]>([]);
  const [owners, setOwners] = useState<VehicleOwnerDto[]>([]);

  const [selectedCategoryId, setSelectedCategoryId] = useState<number | undefined>();
  const [plateType, setPlateType] = useState<PlateType>("PROVINCIAL");
  const [linkedWithSthaniya, setLinkedWithSthaniya] = useState(false);
  const [plateError, setPlateError] = useState<string | null>(null);
  const [checkingUnique, setCheckingUnique] = useState(false);
  const uniqueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Owner table rows (matching OwnerDetailsForPlatformAdmin)
  const [ownerRows, setOwnerRows] = useState<OwnerRowItem[]>([]);
  const [draftOwnerType, setDraftOwnerType] = useState<"BENEFICIARY" | "PAPER" | undefined>();
  const [draftOwnerUserId, setDraftOwnerUserId] = useState<number | undefined>();
  const [draftSubType, setDraftSubType] = useState<string | undefined>();

  // Step 3 Document uploads + existing IDs when editing
  const [existingDocIds, setExistingDocIds] = useState<ExistingDocumentIds>({});
  const [checkPassFiles, setCheckPassFiles] = useState<UploadFile[]>([]);
  const [routePermitFiles, setRoutePermitFiles] = useState<UploadFile[]>([]);
  const [insuranceFiles, setInsuranceFiles] = useState<UploadFile[]>([]);
  const [blueBookFiles, setBlueBookFiles] = useState<UploadFile[]>([]);
  const [otherFiles, setOtherFiles] = useState<UploadFile[]>([]);

  useUnsavedChangesGuard(
    (blueBookFiles.length > 0 ||
      insuranceFiles.length > 0 ||
      otherFiles.length > 0) &&
      !submitting
  );

  useEffect(() => {
    if (!canAccess) return;
    let active = true;
    const load = async () => {
      try {
        const [
          catRes,
          typeRes,
          colorRes,
          insRes,
          polRes,
          sthRes,
          ownV2Res,
          vehRes,
        ] = await Promise.all([
          fleetApi.getReference("vehicle-categories"),
          fleetApi.getReference("vehicle-types"),
          fleetApi.getReference<PlateColorOption[]>("plate-colors"),
          fleetApi.getReference<InsuranceCompanyOption[]>("insurance-companies"),
          fleetApi.getReference<PolicyTypeOption[]>("policy-types"),
          fleetApi.getReference<SthaniyaOption[]>("sthaniya"),
          fleetApi.listVehicleOwnersV2({ page: 1, limit: 100 }),
          vehicleId ? fleetApi.getVehicle(vehicleId) : Promise.resolve(null),
        ]);
        if (!active) return;

        let loadedCats = unwrapList<unknown>(catRes.data, [
          "items",
          "vehicleCategories",
          "categories",
          "data",
        ]).map(normalizeVehicleCategory);
        if (loadedCats.length === 0) {
          const directCat = await fleetApi.listVehicleCategories({ page: 1, limit: 100 });
          if (directCat.success && directCat.data) {
            loadedCats = unwrapList<unknown>(directCat.data, [
              "items",
              "vehicleCategories",
              "categories",
              "data",
            ]).map(normalizeVehicleCategory);
          }
        }
        setCategories(loadedCats);

        let loadedTypes = unwrapList<unknown>(typeRes.data, [
          "items",
          "vehicleTypes",
          "data",
        ]).map(normalizeVehicleType);
        if (loadedTypes.length === 0) {
          const directTypes = await fleetApi.listVehicleTypes({ page: 1, limit: 100 });
          if (directTypes.success && directTypes.data) {
            loadedTypes = unwrapList<unknown>(directTypes.data, [
              "items",
              "vehicleTypes",
              "data",
            ]).map(normalizeVehicleType);
          }
        }
        setVehicleTypes(loadedTypes);

        const loadedColors = unwrapList<PlateColorOption>(colorRes.data, [
          "items",
          "plateColors",
          "data",
        ]);
        setPlateColors(loadedColors);
        setInsuranceCompanies(
          unwrapList<InsuranceCompanyOption>(insRes.data, [
            "items",
            "insuranceCompany",
            "data",
          ])
        );
        setPolicyTypes(
          unwrapList<PolicyTypeOption>(polRes.data, [
            "items",
            "vehiclePolicyTypes",
            "policyTypes",
            "data",
          ])
        );
        setSthaniyaList(
          unwrapList<SthaniyaOption>(sthRes.data, ["items", "sthaniya", "data"])
        );

        let ownerList =
          ownV2Res.success && ownV2Res.data
            ? unwrapList<unknown>(ownV2Res.data, ["vehicleOwners", "data", "items"]).map(
                normalizeVehicleOwner
              )
            : [];
        if (ownerList.length === 0) {
          const fallbackOwn = await fleetApi.listVehicleOwners({ page: 1, limit: 100 });
          if (fallbackOwn.success && fallbackOwn.data) {
            ownerList = unwrapList<unknown>(fallbackOwn.data, [
              "vehicleOwners",
              "data",
              "items",
            ]).map(normalizeVehicleOwner);
          }
        }
        setOwners(ownerList);

        if (vehRes && vehRes.success && vehRes.data) {
          const v = normalizeVehicle(vehRes.data);
          setSelectedCategoryId(v.vehicleCategoryId);
          setPlateType(v.plateType || "PROVINCIAL");
          const isLinked = Boolean(
            v.linkedWithSthaniya || (v.sthaniyaIds && v.sthaniyaIds.length > 0)
          );
          setLinkedWithSthaniya(isLinked);

          if (v.vehicleOwnerEntries && v.vehicleOwnerEntries.length > 0) {
            setOwnerRows(
              v.vehicleOwnerEntries.map((entry, idx) => ({
                key: `own-${idx}-${entry.contactNumber || idx}`,
                vehicleOwnerId: entry.vehicleOwnerId,
                ownerType:
                  String(entry.ownerType || "BENEFICIARY").toUpperCase() === "PAPER"
                    ? "PAPER"
                    : "BENEFICIARY",
                ownerName: entry.ownerName || "—",
                contactNumber: entry.contactNumber || "—",
                address: entry.address ?? null,
                subType: entry.subType,
                isMainPaperOwner: Boolean(entry.isMainPaperOwner || idx === 0),
              }))
            );
          } else if (v.vehicleOwnerName) {
            setOwnerRows([
              {
                key: `own-primary-${v.vehicleOwnerId}`,
                vehicleOwnerId: v.vehicleOwnerId,
                ownerType: "BENEFICIARY",
                ownerName: v.vehicleOwnerName,
                contactNumber: "—",
                isMainPaperOwner: true,
              },
            ]);
          }

          const rawDocs = asObj(v.rawDocuments);
          const checkPassDoc = asObj(rawDocs.checkPassDocument);
          const bluebookDoc = asObj(rawDocs.bluebookDocument ?? rawDocs.blueBookDocument);
          const routeFirst = Array.isArray(rawDocs.routePermit)
            ? asObj(rawDocs.routePermit[0])
            : asObj(rawDocs.routePermitDocument);
          const routePermitDoc = asObj(routeFirst.routePermitDocument ?? routeFirst.document);
          const insFirst = Array.isArray(rawDocs.insurance)
            ? asObj(rawDocs.insurance[0])
            : asObj(rawDocs.insuranceDocument);
          const insDoc = asObj(insFirst.insuranceDocument ?? insFirst.document);
          const insComp = asObj(insFirst.insuranceCompany);
          const polType = asObj(insFirst.policyType);

          setExistingDocIds({
            checkPassDocumentId: Number(checkPassDoc.mediaId ?? rawDocs.checkPassDocumentId) || undefined,
            routePermitDocumentId:
              Number(routePermitDoc.mediaId ?? routeFirst.routePermitDocumentId) || undefined,
            insuranceDocumentId:
              Number(insDoc.mediaId ?? insFirst.insuranceDocumentId) || undefined,
            bluebookDocumentId:
              Number(bluebookDoc.mediaId ?? rawDocs.bluebookDocumentId) || undefined,
          });

          const matchedColor = loadedColors.find(
            (c) =>
              (v.plateColorId !== null &&
                v.plateColorId !== undefined &&
                (c.plateColorId ?? c.id) === v.plateColorId) ||
              (v.plateColor && (c.colorName || c.value) === v.plateColor)
          );
          const initialPlateColorVal =
            matchedColor?.plateColorId ??
            matchedColor?.id ??
            v.plateColorId ??
            matchedColor?.colorName ??
            matchedColor?.value ??
            v.plateColor ??
            undefined;

          form.setFieldsValue({
            vehicleCategoryId: v.vehicleCategoryId,
            vehicleTypeId: v.vehicleTypeId,
            capacity: v.capacity,
            tireCount: v.tireCount ?? undefined,
            unitName: v.unitName || "Ton",
            registrationDate: v.registrationDate ?? null,
            engineNumber: v.engineNumber ?? "",
            chassisNumber: v.chassisNumber ?? "",
            companyName: v.companyName ?? "",
            modelNumber: v.modelNo ?? "",
            tareWeight: v.tareWeight ?? undefined,
            plateType: v.plateType,
            plateColor: initialPlateColorVal,
            vehicleNumber: v.vehicleNumber,
            linkedWithSthaniya: isLinked,
            sthaniya: v.sthaniyaIds ?? [],
            vehicleOwnerId: v.vehicleOwnerId,
            isContractVehicle: Boolean(v.isContractVehicle),
            checkPassDate: (rawDocs.checkPassDate as string) ?? (checkPassDoc.entryDate as string) ?? null,
            fitnessExpiry: v.fitnessExpiry ?? null,
            routes: (routeFirst.routes as string) ?? undefined,
            routePermitExpiry: v.routePermitExpiry ?? null,
            insuranceCompanyId:
              insComp.insuranceCompanyId ?? insFirst.insuranceCompanyId ?? undefined,
            policyNumber: (insFirst.policyNumber as string) ?? undefined,
            policyTypeId: polType.policyTypeId ?? insFirst.policyTypeId ?? undefined,
            policyStartDate:
              (insFirst.policyStartDate as string) ?? (insFirst.entryDate as string) ?? null,
            insuranceExpiry: v.insuranceExpiry ?? null,
            blueBookRegistrationDate:
              (rawDocs.bluebookRegistrationDate as string) ??
              (bluebookDoc.entryDate as string) ??
              null,
            blueBookExpiry: v.blueBookExpiry ?? null,
          });
        } else {
          const defaultColor = loadedColors[0];
          form.setFieldsValue({
            plateType: "PROVINCIAL",
            plateColor:
              defaultColor?.plateColorId ??
              defaultColor?.id ??
              defaultColor?.colorName ??
              defaultColor?.value ??
              "Black",
            unitName: "Ton",
            isContractVehicle: false,
            linkedWithSthaniya: false,
          });
          if (!adminMode && userProfile?.user) {
            const u = userProfile.user;
            const fullName = [u.firstName, u.middleName, u.lastName]
              .filter(Boolean)
              .join(" ");
            setOwnerRows([
              {
                key: `self-${u.userId}`,
                vehicleOwnerId: u.userId,
                ownerType: "BENEFICIARY",
                ownerName: u.company?.companyName || fullName || u.email,
                contactNumber: u.contactNumber || "—",
                subType: u.company ? "COMPANY" : "INDIVIDUAL",
                isMainPaperOwner: true,
              },
            ]);
            form.setFieldValue("vehicleOwnerId", u.userId);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [canAccess, vehicleId, form, adminMode, userProfile]);

  const filteredTypes = useMemo(() => {
    if (!selectedCategoryId) return vehicleTypes;
    const subset = vehicleTypes.filter((t) => t.vehicleCategoryId === selectedCategoryId);
    return subset.length > 0 ? subset : vehicleTypes;
  }, [vehicleTypes, selectedCategoryId]);

  const plateColorOptions = useMemo(() => {
    if (plateColors.length > 0) {
      return plateColors.map((c, idx) => {
        const label = c.colorName || c.value || "Black";
        const val = c.plateColorId ?? c.id ?? label ?? idx;
        return { label, value: val };
      });
    }
    return [
      { label: "Black", value: "Black" },
      { label: "Yellow", value: "Yellow" },
      { label: "White", value: "White" },
      { label: "Red", value: "Red" },
      { label: "Green", value: "Green" },
    ];
  }, [plateColors]);

  if (!canAccess) {
    return (
      <AccessRestrictedCard
        subtitle={`You do not have permission to ${isEdit ? "edit" : "create"} vehicles.`}
      />
    );
  }

  const handleCategoryChange = (catId: number) => {
    setSelectedCategoryId(catId);
    form.setFieldsValue({
      vehicleTypeId: undefined,
      capacity: undefined,
      tireCount: undefined,
    });
  };

  const handleTypeChange = (typeId: number) => {
    const found = vehicleTypes.find((t) => t.vehicleTypeId === typeId);
    if (found) {
      form.setFieldsValue({
        capacity: found.capacity ?? 10,
        unitName: found.unitName ?? "Ton",
        tireCount: found.tireCount ?? found.axleCount ?? undefined,
      });
    }
  };

  const triggerUniqueCheck = (candidateNumber: string) => {
    if (uniqueTimerRef.current) clearTimeout(uniqueTimerRef.current);
    const trimmed = candidateNumber.trim();
    if (trimmed.length < 4) {
      setPlateError(null);
      return;
    }
    uniqueTimerRef.current = setTimeout(async () => {
      setCheckingUnique(true);
      try {
        const isUnique = await fleetApi.checkVehicleNumberUnique(
          trimmed,
          vehicleId ? Number(vehicleId) : undefined
        );
        setPlateError(isUnique ? null : "Vehicle number already exists");
      } finally {
        setCheckingUnique(false);
      }
    }, 450);
  };

  const handlePlateBuilderChange = () => {
    const vals = form.getFieldsValue([
      "plateType",
      "province",
      "registeredOffice",
      "lotNumber",
      "symbol",
      "plateDigits",
      "zonalCode",
      "state",
      "vehicleTypeInPlate",
      "embossedVAIC",
    ]);
    const built = formatPlateParts(vals.plateType || plateType, {
      province: vals.province,
      registeredOffice: vals.registeredOffice,
      lotNumber: vals.lotNumber,
      symbol: vals.symbol,
      number: vals.plateDigits,
      zonalCode: vals.zonalCode,
      state: vals.state,
      vehicleTypeInPlate: vals.vehicleTypeInPlate,
      embossedVAIC: vals.embossedVAIC,
    });
    if (built) {
      form.setFieldValue("vehicleNumber", built);
      triggerUniqueCheck(built);
    }
  };

  const hasBeneficiaryOwner = ownerRows.some((r) => r.ownerType === "BENEFICIARY");

  const handleAddOwnerRow = () => {
    if (!draftOwnerType || !draftOwnerUserId) {
      message.warning("Select both Owner Type and Owner Name");
      return;
    }
    const chosen = owners.find(
      (o) => o.userId === draftOwnerUserId || o.vehicleOwnerId === draftOwnerUserId
    );
    if (!chosen) return;

    const duplicate = ownerRows.some(
      (r) => r.contactNumber === chosen.contactNumber && r.ownerType === draftOwnerType
    );
    if (duplicate) {
      message.error(`Contact number already exists as ${draftOwnerType.toLowerCase()} owner`);
      return;
    }
    if (draftOwnerType === "BENEFICIARY" && hasBeneficiaryOwner) {
      message.error("Cannot add more than one beneficiary owner.");
      return;
    }

    const nextRow: OwnerRowItem = {
      key: `${draftOwnerUserId}-${Date.now()}`,
      vehicleOwnerId: chosen.vehicleOwnerId,
      ownerType: draftOwnerType,
      ownerName: chosen.companyName || chosen.fullName,
      contactNumber: chosen.contactNumber,
      address: null,
      subType: draftSubType || (chosen.companyName ? "COMPANY" : "INDIVIDUAL"),
      isMainPaperOwner: ownerRows.length === 0,
    };
    const nextRows = [...ownerRows, nextRow];
    setOwnerRows(nextRows);
    form.setFieldValue("vehicleOwnerId", chosen.vehicleOwnerId);
    setDraftOwnerType(undefined);
    setDraftOwnerUserId(undefined);
    setDraftSubType(undefined);
  };

  const handleRemoveOwnerRow = (key: string) => {
    const remaining = ownerRows.filter((r) => r.key !== key);
    if (remaining.length > 0 && !remaining.some((r) => r.isMainPaperOwner)) {
      remaining[0] = { ...remaining[0], isMainPaperOwner: true };
    }
    setOwnerRows(remaining);
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      const vehicleNumber = String(values.vehicleNumber ?? "").trim();
      if (!vehicleNumber) {
        message.error("Vehicle number is required");
        setActiveTab("details");
        return;
      }

      const isUnique = await fleetApi.checkVehicleNumberUnique(
        vehicleNumber,
        vehicleId ? Number(vehicleId) : undefined
      );
      if (!isUnique) {
        setPlateError("Vehicle number already exists");
        setActiveTab("details");
        message.error("Vehicle number must be unique");
        return;
      }

      setSubmitting(true);
      const selectedOwnerId =
        ownerRows.find((r) => r.isMainPaperOwner)?.vehicleOwnerId ??
        ownerRows[0]?.vehicleOwnerId ??
        values.vehicleOwnerId ??
        owners[0]?.vehicleOwnerId;
      const owner = owners.find((o) => o.vehicleOwnerId === selectedOwnerId);
      const cat = categories.find((c) => c.vehicleCategoryId === values.vehicleCategoryId);
      const vType = vehicleTypes.find((t) => t.vehicleTypeId === values.vehicleTypeId);

      const matchedColor = plateColors.find(
        (c) =>
          (c.plateColorId ?? c.id) === values.plateColor ||
          (c.colorName ?? c.value) === values.plateColor
      );
      const plateColorId =
        typeof values.plateColor === "number"
          ? values.plateColor
          : matchedColor?.plateColorId ?? matchedColor?.id;
      const plateColorLabel =
        matchedColor?.colorName ??
        matchedColor?.value ??
        (typeof values.plateColor === "string" ? values.plateColor : undefined);

      const checkPassMediaId =
        extractMediaId(checkPassFiles[0]) ?? existingDocIds.checkPassDocumentId;
      const routePermitMediaId =
        extractMediaId(routePermitFiles[0]) ?? existingDocIds.routePermitDocumentId;
      const insuranceMediaId =
        extractMediaId(insuranceFiles[0]) ?? existingDocIds.insuranceDocumentId;
      const bluebookMediaId =
        extractMediaId(blueBookFiles[0]) ?? existingDocIds.bluebookDocumentId;

      const otherDocuments = otherFiles
        .map((f) => {
          const mediaId = extractMediaId(f);
          if (!mediaId) return null;
          return {
            documentName: f.name,
            expiryDate: null,
            mediaId,
          };
        })
        .filter(Boolean);

      const mapUploadedDocuments = (
        files: UploadFile[],
        type: string,
        expiryDate: string | null
      ): NonNullable<VehicleDto["documents"]> => {
        const result: NonNullable<VehicleDto["documents"]> = [];
        for (const f of files) {
          const mediaId = extractMediaId(f);
          const fileUrl = extractFileUrl(f);
          if (!mediaId && !fileUrl) continue;
          result.push({
            documentId: mediaId ?? 0,
            type,
            fileUrl: fileUrl ?? "",
            expiryDate,
          });
        }
        return result;
      };

      const documents: NonNullable<VehicleDto["documents"]> = [
        ...mapUploadedDocuments(
          checkPassFiles,
          "CHECK_PASS",
          (values.fitnessExpiry as string | null) ?? null
        ),
        ...mapUploadedDocuments(
          routePermitFiles,
          "ROUTE_PERMIT",
          (values.routePermitExpiry as string | null) ?? null
        ),
        ...mapUploadedDocuments(
          insuranceFiles,
          "INSURANCE",
          (values.insuranceExpiry as string | null) ?? null
        ),
        ...mapUploadedDocuments(
          blueBookFiles,
          "BLUEBOOK",
          (values.blueBookExpiry as string | null) ?? null
        ),
        ...mapUploadedDocuments(otherFiles, "OTHER", null),
      ];

      const vehicleDocument = {
        checkPassDate: values.checkPassDate || null,
        checkPassExpiryDate: values.fitnessExpiry || null,
        ...(checkPassMediaId ? { checkPassDocumentId: checkPassMediaId } : {}),
        bluebookRegistrationDate: values.blueBookRegistrationDate || null,
        bluebookExpiryDate: values.blueBookExpiry || null,
        ...(bluebookMediaId ? { bluebookDocumentId: bluebookMediaId } : {}),
        active: true,
        features: "",
        insurance: [
          {
            insuranceCompanyId: values.insuranceCompanyId,
            policyNumber: values.policyNumber,
            policyTypeId: values.policyTypeId,
            policyStartDate: values.policyStartDate || null,
            expiryDate: values.insuranceExpiry || null,
            ...(insuranceMediaId ? { insuranceDocumentId: insuranceMediaId } : {}),
          },
        ],
        routePermit: [
          {
            routes: values.routes,
            expiryDate: values.routePermitExpiry || null,
            ...(routePermitMediaId ? { routePermitDocumentId: routePermitMediaId } : {}),
          },
        ],
        ...(otherDocuments.length > 0 ? { otherDocuments } : {}),
      };

      const payload: Partial<VehicleDto> & Record<string, unknown> = {
        vehicleNumber,
        plateType: values.plateType,
        ...(plateColorId !== undefined ? { plateColorId } : {}),
        ...(plateColorLabel ? { plateColor: plateColorLabel } : {}),
        vehicleCategoryId: values.vehicleCategoryId,
        vehicleCategoryName: cat?.name,
        vehicleTypeId: values.vehicleTypeId,
        vehicleTypeName: vType?.name,
        capacity: Number(values.capacity ?? vType?.capacity ?? 10),
        unitName: values.unitName || vType?.unitName || "Ton",
        tireCount: values.tireCount ? Number(values.tireCount) : undefined,
        registrationDate: values.registrationDate || null,
        engineNumber: values.engineNumber || undefined,
        chassisNumber: values.chassisNumber || undefined,
        companyName: values.companyName || undefined,
        modelNo: values.modelNumber || undefined,
        tareWeight: values.tareWeight ? Number(values.tareWeight) : undefined,
        linkedWithSthaniya: Boolean(linkedWithSthaniya),
        sthaniya: linkedWithSthaniya ? values.sthaniya ?? [] : [],
        vehicleOwnerId: selectedOwnerId ?? 201,
        vehicleOwnerName:
          ownerRows[0]?.ownerName ||
          owner?.companyName ||
          owner?.fullName ||
          "Narayani Freight Carriers",
        ...(ownerRows.length > 0 ? { vehicleOwner: ownerRows } : {}),
        isContractVehicle: Boolean(values.isContractVehicle),
        blueBookExpiry: values.blueBookExpiry || null,
        insuranceExpiry: values.insuranceExpiry || null,
        routePermitExpiry: values.routePermitExpiry || null,
        fitnessExpiry: values.fitnessExpiry || null,
        vehicleDocument,
        ...(documents.length > 0 ? { documents } : {}),
      };

      const res = isEdit
        ? await fleetApi.updateVehicle(vehicleId!, payload)
        : await fleetApi.createVehicle(payload);

      if (res.success) {
        message.success(
          isEdit ? "Vehicle updated successfully" : "Vehicle created successfully"
        );
        router.push("/vehicle");
      } else {
        message.error(res.error?.message || "Failed to save vehicle");
      }
    } catch (err: unknown) {
      const errorInfo = err as { errorFields?: Array<{ name?: Array<string | number> }> };
      const firstField = String(errorInfo?.errorFields?.[0]?.name?.[0] ?? "");
      if (
        [
          "checkPassDate",
          "fitnessExpiry",
          "routes",
          "routePermitExpiry",
          "insuranceCompanyId",
          "policyNumber",
          "policyTypeId",
          "policyStartDate",
          "insuranceExpiry",
          "blueBookRegistrationDate",
          "blueBookExpiry",
        ].includes(firstField)
      ) {
        setActiveTab("documents");
      } else if (firstField === "vehicleOwnerId") {
        setActiveTab("owner");
      } else if (firstField) {
        setActiveTab("details");
      }
      message.error("Please review highlighted fields across steps");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={isEdit ? "Edit Vehicle" : "Create New Vehicle"}
        subtitle="Configure vehicle details, owner assignments, and compliance documents"
        backHref="/vehicle"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicles", href: "/vehicle" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Spin spinning={loading}>
        <Card style={{ borderRadius: 12, borderColor: color.BORDER_GREY }}>
          <Form form={form} layout="vertical">
            <Tabs
              activeKey={activeTab}
              onChange={setActiveTab}
              items={[
                {
                  key: "details",
                  label: "1. Vehicle Details",
                  forceRender: true,
                  children: (
                    <div>
                      <Row gutter={16}>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="vehicleCategoryId"
                            label="Vehicle Category"
                            rules={[
                              { required: true, message: "Please select the vehicle category!" },
                            ]}
                          >
                            <Select
                              showSearch
                              optionFilterProp="label"
                              placeholder="Select category"
                              onChange={handleCategoryChange}
                              options={categories.map((c) => ({
                                label: c.name,
                                value: c.vehicleCategoryId,
                              }))}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="vehicleTypeId"
                            label="Vehicle Type."
                            rules={[
                              { required: true, message: "Please select the vehicle type!" },
                            ]}
                          >
                            <Select
                              showSearch
                              optionFilterProp="label"
                              placeholder="Select type"
                              onChange={handleTypeChange}
                              options={filteredTypes.map((t) => ({
                                label: t.name,
                                value: t.vehicleTypeId,
                              }))}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={8}>
                          <Form.Item name="capacity" label="Vehicle Capacity">
                            <InputNumber style={{ width: "100%" }} min={0.5} step={0.5} />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={8}>
                          <Form.Item name="tireCount" label="No of Tires">
                            <InputNumber style={{ width: "100%" }} min={2} />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={8}>
                          <Form.Item name="unitName" label="Unit">
                            <Input disabled />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item name="registrationDate" label="Registration Date">
                            <NepaliDateInput
                              value={form.getFieldValue("registrationDate")}
                              onChange={(ad) => form.setFieldValue("registrationDate", ad)}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item name="engineNumber" label="Engine Number">
                            <Input placeholder="Engine Number" />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item name="chassisNumber" label="Chassis Number">
                            <Input placeholder="Chassis Number" />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item name="companyName" label="Company Name">
                            <Input placeholder="Manufacturer / Company Name" />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item name="modelNumber" label="Model No">
                            <Input placeholder="Model Number" />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item name="tareWeight" label="Tare Weight(in Kg)">
                            <InputNumber style={{ width: "100%" }} min={0} />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={10}>
                          <Form.Item
                            name="plateColor"
                            label="Plate color"
                            rules={[{ required: true, message: "Please select a plate color" }]}
                          >
                            <Select
                              placeholder="Select plate color"
                              options={plateColorOptions}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={10}>
                          <Form.Item
                            name="plateType"
                            label="Plate type"
                            rules={[{ required: true, message: "Please select the Plate type!" }]}
                          >
                            <Select
                              disabled={isEdit}
                              onChange={(val: PlateType) => {
                                setPlateType(val);
                                setPlateError(null);
                              }}
                              options={[
                                { label: "Embossed", value: "EMBOSSED" },
                                { label: "Provincial", value: "PROVINCIAL" },
                                { label: "Zonal", value: "ZONAL" },
                              ]}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={4}>
                          <Form.Item
                            name="isContractVehicle"
                            label="Contract Vehicle"
                            valuePropName="checked"
                          >
                            <Switch checkedChildren="Yes" unCheckedChildren="No" />
                          </Form.Item>
                        </Col>
                      </Row>

                      <Divider orientation="left" plain>
                        Nepal Plate Number Builder
                      </Divider>

                      {plateType === "PROVINCIAL" && (
                        <Row gutter={12}>
                          <Col xs={12} md={6}>
                            <Form.Item name="province" label="Province">
                              <Select
                                allowClear
                                placeholder="Province"
                                onChange={handlePlateBuilderChange}
                                options={NEPAL_PROVINCES.map((p) => ({
                                  label: p.label,
                                  value: p.key,
                                }))}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={12} md={4}>
                            <Form.Item name="registeredOffice" label="Registered Office">
                              <Input
                                maxLength={2}
                                placeholder="03"
                                onChange={handlePlateBuilderChange}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={8} md={4}>
                            <Form.Item name="lotNumber" label="Lot Number">
                              <Input
                                maxLength={3}
                                placeholder="001"
                                onChange={handlePlateBuilderChange}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={8} md={5}>
                            <Form.Item name="symbol" label="Symbol">
                              <Select
                                allowClear
                                placeholder="Kha"
                                onChange={handlePlateBuilderChange}
                                options={PLATE_SYMBOLS.map((s) => ({ label: s, value: s }))}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={8} md={5}>
                            <Form.Item name="plateDigits" label="Number">
                              <Input
                                maxLength={4}
                                placeholder="4821"
                                onChange={handlePlateBuilderChange}
                              />
                            </Form.Item>
                          </Col>
                        </Row>
                      )}

                      {plateType === "ZONAL" && (
                        <Row gutter={12}>
                          <Col xs={12} md={6}>
                            <Form.Item name="zonalCode" label="Zonal Code">
                              <Select
                                allowClear
                                placeholder="NA"
                                onChange={handlePlateBuilderChange}
                                options={NEPAL_ZONES.map((z) => ({ label: z, value: z }))}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={12} md={6}>
                            <Form.Item name="lotNumber" label="Lot Number">
                              <Input
                                maxLength={3}
                                placeholder="06"
                                onChange={handlePlateBuilderChange}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={12} md={6}>
                            <Form.Item name="symbol" label="Symbol">
                              <Select
                                allowClear
                                placeholder="KHA"
                                onChange={handlePlateBuilderChange}
                                options={PLATE_SYMBOLS.map((s) => ({ label: s, value: s }))}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={12} md={6}>
                            <Form.Item name="plateDigits" label="Number">
                              <Input
                                maxLength={4}
                                placeholder="3319"
                                onChange={handlePlateBuilderChange}
                              />
                            </Form.Item>
                          </Col>
                        </Row>
                      )}

                      {plateType === "EMBOSSED" && (
                        <Row gutter={12}>
                          <Col xs={12} md={8}>
                            <Form.Item name="state" label="State">
                              <Select
                                allowClear
                                placeholder="State-3"
                                onChange={handlePlateBuilderChange}
                                options={EMBOSSED_STATES.map((s) => ({
                                  label: s.label,
                                  value: s.key,
                                }))}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={12} md={5}>
                            <Form.Item name="vehicleTypeInPlate" label="Type">
                              <Input
                                maxLength={2}
                                placeholder="01"
                                onChange={handlePlateBuilderChange}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={12} md={5}>
                            <Form.Item name="embossedVAIC" label="Embossed VAIC">
                              <Input
                                maxLength={2}
                                placeholder="KA"
                                onChange={handlePlateBuilderChange}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={12} md={6}>
                            <Form.Item name="plateDigits" label="Number">
                              <Input
                                maxLength={4}
                                placeholder="7712"
                                onChange={handlePlateBuilderChange}
                              />
                            </Form.Item>
                          </Col>
                        </Row>
                      )}

                      <Form.Item
                        name="vehicleNumber"
                        label="Vehicle Number"
                        validateStatus={
                          plateError ? "error" : checkingUnique ? "validating" : undefined
                        }
                        help={plateError || undefined}
                        rules={[
                          { required: true, message: "Please input the vehicle number!" },
                          { min: 4, message: "Vehicle number must be at least 4 characters" },
                        ]}
                      >
                        <Input
                          placeholder="e.g. Ba Pra-01-004-Kha-9104"
                          onChange={(e) => triggerUniqueCheck(e.target.value)}
                        />
                      </Form.Item>

                      <Row gutter={16}>
                        <Col xs={24} md={12}>
                          <Form.Item name="linkedWithSthaniya" valuePropName="checked">
                            <Checkbox
                              checked={linkedWithSthaniya}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setLinkedWithSthaniya(checked);
                                form.setFieldValue("linkedWithSthaniya", checked);
                                if (!checked) form.setFieldValue("sthaniya", []);
                              }}
                            >
                              Linked with Sthaniya
                            </Checkbox>
                          </Form.Item>
                        </Col>
                      </Row>

                      {linkedWithSthaniya && (
                        <Row gutter={16}>
                          <Col xs={24} md={12}>
                            <Form.Item
                              name="sthaniya"
                              label="Sthaniya"
                              rules={[
                                {
                                  required: linkedWithSthaniya,
                                  message: "Please select at least one sthaniya!",
                                },
                              ]}
                            >
                              <Select
                                mode="multiple"
                                optionFilterProp="label"
                                placeholder="Select Sthaniya"
                                options={sthaniyaList.map((s) => ({
                                  label: s.sthaniyaSanghName || s.name || "Sthaniya",
                                  value: s.sthaniyaSanghId ?? s.id ?? 0,
                                }))}
                              />
                            </Form.Item>
                          </Col>
                        </Row>
                      )}

                      <div style={{ display: "flex", justifyContent: "flex-end" }}>
                        <Button type="primary" onClick={() => setActiveTab("owner")}>
                          Next
                        </Button>
                      </div>
                    </div>
                  ),
                },
                {
                  key: "owner",
                  label: "2. Owner Details",
                  forceRender: true,
                  children: (
                    <div>
                      <Row gutter={16}>
                        <Col xs={24} md={8}>
                          <Form.Item label="Owner Type">
                            <Select
                              allowClear
                              placeholder="Select owner type"
                              value={draftOwnerType}
                              onChange={(val) => setDraftOwnerType(val)}
                              options={[
                                {
                                  label: hasBeneficiaryOwner
                                    ? "Beneficiary Owner (Already Added)"
                                    : "Beneficiary Owner",
                                  value: "BENEFICIARY",
                                  disabled: hasBeneficiaryOwner,
                                },
                                { label: "Paper Owner", value: "PAPER" },
                              ]}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={10}>
                          <Form.Item label="Owner Name">
                            <Select
                              allowClear
                              showSearch
                              optionFilterProp="label"
                              placeholder="Search vehicle owner..."
                              value={draftOwnerUserId}
                              onChange={(val) => {
                                setDraftOwnerUserId(val);
                                const matched = owners.find(
                                  (o) => o.userId === val || o.vehicleOwnerId === val
                                );
                                if (matched) {
                                  setDraftSubType(matched.companyName ? "COMPANY" : "INDIVIDUAL");
                                  form.setFieldValue("vehicleOwnerId", matched.vehicleOwnerId);
                                }
                              }}
                              options={owners.map((o) => ({
                                label: `${o.companyName || o.fullName} (${o.contactNumber})`,
                                value: o.userId || o.vehicleOwnerId,
                              }))}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={6}>
                          <Form.Item label="Subtype">
                            <Select
                              allowClear
                              placeholder="Subtype"
                              value={draftSubType}
                              onChange={setDraftSubType}
                              options={[
                                { label: "Bank & Finance", value: "BANK_FINANCE" },
                                { label: "Company", value: "COMPANY" },
                                { label: "Individual", value: "INDIVIDUAL" },
                              ]}
                            />
                          </Form.Item>
                        </Col>
                      </Row>

                      <Space style={{ marginBottom: 16 }}>
                        <Button
                          type="primary"
                          icon={<PlusOutlined />}
                          onClick={handleAddOwnerRow}
                        >
                          + Add
                        </Button>
                      </Space>

                      <Table<OwnerRowItem>
                        rowKey="key"
                        pagination={false}
                        dataSource={ownerRows}
                        style={{ marginBottom: 16 }}
                        columns={[
                          { title: "Owner Type", dataIndex: "ownerType", key: "ownerType" },
                          { title: "Owner Name", dataIndex: "ownerName", key: "ownerName" },
                          {
                            title: "Address",
                            dataIndex: "address",
                            key: "address",
                            render: (v?: string | null) => v || "N/A",
                          },
                          {
                            title: "Contact Number",
                            dataIndex: "contactNumber",
                            key: "contactNumber",
                          },
                          { title: "Sub type", dataIndex: "subType", key: "subType" },
                          {
                            title: "Main Owner",
                            key: "isMainPaperOwner",
                            render: (_, record) => (
                              <Radio
                                checked={record.isMainPaperOwner}
                                onChange={() =>
                                  setOwnerRows((prev) =>
                                    prev.map((item) => ({
                                      ...item,
                                      isMainPaperOwner: item.key === record.key,
                                    }))
                                  )
                                }
                              />
                            ),
                          },
                          {
                            title: "Action",
                            key: "action",
                            render: (_, record) => (
                              <Button
                                type="link"
                                danger
                                icon={<DeleteOutlined />}
                                onClick={() => handleRemoveOwnerRow(record.key)}
                              >
                                Remove
                              </Button>
                            ),
                          },
                        ]}
                      />

                      <Form.Item
                        name="vehicleOwnerId"
                        label="Primary Registered Vehicle Owner"
                        rules={
                          ownerRows.length === 0
                            ? [{ required: true, message: "Select a vehicle owner" }]
                            : []
                        }
                      >
                        <Select
                          showSearch
                          optionFilterProp="label"
                          placeholder="Select vehicle owner"
                          options={owners.map((o) => ({
                            label: `${o.companyName || o.fullName} (${o.contactNumber})`,
                            value: o.vehicleOwnerId,
                          }))}
                        />
                      </Form.Item>

                      <Space style={{ display: "flex", justifyContent: "space-between" }}>
                        <Button onClick={() => setActiveTab("details")}>Go Back</Button>
                        <Button type="primary" onClick={() => setActiveTab("documents")}>
                          Next
                        </Button>
                      </Space>
                    </div>
                  ),
                },
                {
                  key: "documents",
                  label: "3. Documents",
                  forceRender: true,
                  children: (
                    <div>
                      <Typography.Title level={5} style={{ marginTop: 0 }}>
                        Check Pass Details
                      </Typography.Title>
                      <Row gutter={16}>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="checkPassDate"
                            label="Check Pass Date"
                            rules={
                              adminMode
                                ? []
                                : [{ required: true, message: "Please select your check pass date!" }]
                            }
                          >
                            <NepaliDateInput
                              value={form.getFieldValue("checkPassDate")}
                              onChange={(ad) => form.setFieldValue("checkPassDate", ad)}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="fitnessExpiry"
                            label="Expiry Date"
                            dependencies={["checkPassDate"]}
                            rules={[
                              ...(adminMode
                                ? []
                                : [{ required: true, message: "Please select your expiry date!" }]),
                              {
                                validator: makeExpiryAfterValidator(
                                  form,
                                  "checkPassDate",
                                  "Expiry date must be after check pass date!"
                                ),
                              },
                            ]}
                          >
                            <NepaliDateInput
                              value={form.getFieldValue("fitnessExpiry")}
                              onChange={(ad) => form.setFieldValue("fitnessExpiry", ad)}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24}>
                          <Form.Item label="Checkpass Document">
                            <FileUploadField
                              value={checkPassFiles}
                              onChange={setCheckPassFiles}
                              uploadEndpoint="/api/bff/proxy/vehicle/upload"
                              label="Upload Checkpass Document"
                            />
                          </Form.Item>
                        </Col>
                      </Row>

                      <Divider />
                      <Typography.Title level={5}>Route Permit Details</Typography.Title>
                      <Row gutter={16}>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="routes"
                            label="Routes"
                            rules={
                              adminMode
                                ? []
                                : [{ required: true, message: "Please input the routes!" }]
                            }
                          >
                            <Input placeholder="e.g. Birgunj - Kathmandu - Pokhara" />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="routePermitExpiry"
                            label="Expiry Date"
                            rules={
                              adminMode
                                ? []
                                : [{ required: true, message: "Please select your expiry date!" }]
                            }
                          >
                            <NepaliDateInput
                              value={form.getFieldValue("routePermitExpiry")}
                              onChange={(ad) => form.setFieldValue("routePermitExpiry", ad)}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24}>
                          <Form.Item label="Route Permit Document">
                            <FileUploadField
                              value={routePermitFiles}
                              onChange={setRoutePermitFiles}
                              uploadEndpoint="/api/bff/proxy/vehicle/upload"
                              label="Upload Route Permit Document"
                            />
                          </Form.Item>
                        </Col>
                      </Row>

                      <Divider />
                      <Typography.Title level={5}>Insurance Details</Typography.Title>
                      <Row gutter={16}>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="insuranceCompanyId"
                            label="Insurance Company"
                            rules={
                              adminMode
                                ? []
                                : [{ required: true, message: "Please select the insurance company!" }]
                            }
                          >
                            <Select
                              allowClear
                              showSearch
                              optionFilterProp="label"
                              placeholder="Select insurance company"
                              options={insuranceCompanies.map((ic) => ({
                                label: ic.insuranceCompanyName || ic.name || "Company",
                                value: ic.insuranceCompanyId ?? ic.id ?? 0,
                              }))}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="policyNumber"
                            label="Policy Number"
                            rules={
                              adminMode
                                ? []
                                : [{ required: true, message: "Please input the policy number!" }]
                            }
                          >
                            <Input placeholder="Policy Number" />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="policyTypeId"
                            label="Policy Type"
                            rules={
                              adminMode
                                ? []
                                : [{ required: true, message: "Please select the policy type!" }]
                            }
                          >
                            <Select
                              allowClear
                              showSearch
                              optionFilterProp="label"
                              placeholder="Select policy type"
                              options={policyTypes.map((pt) => ({
                                label: pt.name || pt.policyTypeName || "Policy Type",
                                value: pt.policyTypeId ?? pt.id ?? 0,
                              }))}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="policyStartDate"
                            label="Policy Start Date"
                            rules={
                              adminMode
                                ? []
                                : [{ required: true, message: "Please select the policy start date!" }]
                            }
                          >
                            <NepaliDateInput
                              value={form.getFieldValue("policyStartDate")}
                              onChange={(ad) => form.setFieldValue("policyStartDate", ad)}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="insuranceExpiry"
                            label="Expiry Date"
                            dependencies={["policyStartDate"]}
                            rules={[
                              ...(adminMode
                                ? []
                                : [{ required: true, message: "Please select the expiry date!" }]),
                              {
                                validator: makeExpiryAfterValidator(
                                  form,
                                  "policyStartDate",
                                  "Expiry date must be after policy start date!"
                                ),
                              },
                            ]}
                          >
                            <NepaliDateInput
                              value={form.getFieldValue("insuranceExpiry")}
                              onChange={(ad) => form.setFieldValue("insuranceExpiry", ad)}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24}>
                          <Form.Item label="Insurance Document">
                            <FileUploadField
                              value={insuranceFiles}
                              onChange={setInsuranceFiles}
                              uploadEndpoint="/api/bff/proxy/vehicle/upload"
                              label="Upload Insurance Document"
                            />
                          </Form.Item>
                        </Col>
                      </Row>

                      <Divider />
                      <Typography.Title level={5}>Bluebook Details</Typography.Title>
                      <Row gutter={16}>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="blueBookRegistrationDate"
                            label="Registration Date"
                            rules={
                              adminMode
                                ? []
                                : [{ required: true, message: "Please select the registration date!" }]
                            }
                          >
                            <NepaliDateInput
                              value={form.getFieldValue("blueBookRegistrationDate")}
                              onChange={(ad) =>
                                form.setFieldValue("blueBookRegistrationDate", ad)
                              }
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="blueBookExpiry"
                            label="Expiry Date"
                            dependencies={["blueBookRegistrationDate"]}
                            rules={[
                              ...(adminMode
                                ? []
                                : [{ required: true, message: "Please select the expiry date!" }]),
                              {
                                validator: makeExpiryAfterValidator(
                                  form,
                                  "blueBookRegistrationDate",
                                  "Expiry date must be after registration date!"
                                ),
                              },
                            ]}
                          >
                            <NepaliDateInput
                              value={form.getFieldValue("blueBookExpiry")}
                              onChange={(ad) => form.setFieldValue("blueBookExpiry", ad)}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24}>
                          <Form.Item label="Bluebook Document">
                            <FileUploadField
                              value={blueBookFiles}
                              onChange={setBlueBookFiles}
                              uploadEndpoint="/api/bff/proxy/vehicle/upload"
                              label="Upload Bluebook Document"
                            />
                          </Form.Item>
                        </Col>
                      </Row>

                      <Divider />
                      <Typography.Title level={5}>Other Documents</Typography.Title>
                      <Form.Item label="Other Documents">
                        <FileUploadField
                          value={otherFiles}
                          onChange={setOtherFiles}
                          uploadEndpoint="/api/bff/proxy/vehicle/upload"
                          label="Upload Other Documents"
                          maxFiles={10}
                        />
                      </Form.Item>

                      <Divider />
                      <Space style={{ display: "flex", justifyContent: "space-between" }}>
                        <Button onClick={() => setActiveTab("owner")}>Go Back</Button>
                        <Space>
                          <Button onClick={() => router.push("/vehicle")}>Cancel</Button>
                          <Button
                            type="primary"
                            loading={submitting}
                            onClick={() => void handleSubmit()}
                          >
                            {isEdit ? "Update Vehicle" : "Submit"}
                          </Button>
                        </Space>
                      </Space>
                    </div>
                  ),
                },
              ]}
            />
          </Form>
        </Card>
      </Spin>
    </div>
  );
}

export default VehicleFormView;
