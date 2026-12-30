import type { SavedPlaceItem, SavedPlaceKind } from "@/core/geo/types";

const RECENT_KEY = "lodbod:geo:recent-searches";
const SAVED_KEY = "lodbod:geo:saved-places";
const MAX_RECENT = 8;
const MAX_SAVED = 20;

export interface RecentSearchItem {
  label: string;
  lat: number;
  lng: number;
  ts: number;
}

export function loadRecentSearches(): RecentSearchItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as RecentSearchItem[]).slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export function recordRecentSearch(item: Omit<RecentSearchItem, "ts">): RecentSearchItem[] {
  const existing = loadRecentSearches().filter(
    (r) => r.label.toLowerCase() !== item.label.toLowerCase()
  );
  const next: RecentSearchItem[] = [{ ...item, ts: Date.now() }, ...existing].slice(0, MAX_RECENT);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function loadSavedPlaces(): SavedPlaceItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SAVED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as SavedPlaceItem[]).slice(0, MAX_SAVED) : [];
  } catch {
    return [];
  }
}

export function savePlace(params: {
  label: string;
  kind: SavedPlaceKind;
  lat: number;
  lng: number;
  address?: string;
}): SavedPlaceItem[] {
  const cleanedLabel = params.label.trim();
  if (!cleanedLabel) return loadSavedPlaces();
  const existing = loadSavedPlaces().filter(
    (p) => !(p.label.toLowerCase() === cleanedLabel.toLowerCase() && p.kind === params.kind)
  );
  const next: SavedPlaceItem[] = [
    {
      id: `sp-${Date.now()}`,
      label: cleanedLabel,
      kind: params.kind,
      lat: params.lat,
      lng: params.lng,
      address: params.address,
      savedAt: new Date().toISOString(),
    },
    ...existing,
  ].slice(0, MAX_SAVED);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function removeSavedPlace(id: string): SavedPlaceItem[] {
  const next = loadSavedPlaces().filter((p) => p.id !== id);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}
