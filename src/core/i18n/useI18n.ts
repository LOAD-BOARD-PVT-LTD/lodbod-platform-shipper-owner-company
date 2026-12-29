"use client";

import { useCallback } from "react";
import { useAppStore } from "@/core/store/useAppStore";
import { translate, type MessageKey } from "./messages";
import type { SupportedLocale } from "./formatters";

export { translate, type MessageKey } from "./messages";
export {
  formatNpr,
  formatNumber,
  formatPercentage,
  type SupportedLocale,
} from "./formatters";

export function useI18n(): {
  locale: SupportedLocale;
  setLocale: (locale: SupportedLocale) => void;
  t: (key: MessageKey) => string;
} {
  const locale = useAppStore((s) => s.locale);
  const setLocale = useAppStore((s) => s.setLocale);
  const t = useCallback((key: MessageKey) => translate(key, locale), [locale]);
  return { locale, setLocale, t };
}
