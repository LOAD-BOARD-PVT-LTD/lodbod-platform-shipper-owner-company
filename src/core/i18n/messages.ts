import type { SupportedLocale } from "./formatters";

export const MESSAGES = {
  en: {
    "common.loading": "Loading...",
    "common.retry": "Retry",
    "common.save": "Save",
    "common.cancel": "Cancel",
    "common.search": "Search",
    "common.logout": "Logout",
    "common.profile": "My Profile",
    "nav.dashboards": "Dashboards",
    "nav.orders": "Orders",
    "nav.requestsAndBids": "Requests and Bids",
    "nav.vehicles": "Vehicles",
    "nav.vehicleOwner": "Vehicle Owner",
    "nav.drivers": "Drivers",
    "nav.shipper": "Shipper",
    "nav.users": "Users",
    "nav.roles": "Roles and Permissions",
    "nav.settings": "Settings",
    "nav.skipToContent": "Skip to main content",
    "auth.login": "Login",
    "auth.continue": "Continue",
    "auth.signIn": "Sign In",
    "error.unexpected": "An unexpected error occurred. Please try again.",
    "error.sectionUnavailable": "Unable to load this section",
  },
  ne: {
    "common.loading": "लोड हुँदैछ...",
    "common.retry": "पुनः प्रयास गर्नुहोस्",
    "common.save": "सुरक्षित गर्नुहोस्",
    "common.cancel": "रद्द गर्नुहोस्",
    "common.search": "खोज्नुहोस्",
    "common.logout": "लगआउट",
    "common.profile": "मेरो प्रोफाइल",
    "nav.dashboards": "ड्यासबोर्ड",
    "nav.orders": "अर्डरहरू",
    "nav.requestsAndBids": "अनुरोध र बोलकबोल",
    "nav.vehicles": "सवारी साधनहरू",
    "nav.vehicleOwner": "सवारी धनी",
    "nav.drivers": "चालकहरू",
    "nav.shipper": "शिपर",
    "nav.users": "प्रयोगकर्ताहरू",
    "nav.roles": "भूमिका र अनुमतिहरू",
    "nav.settings": "सेटिङहरू",
    "nav.skipToContent": "मुख्य सामग्रीमा जानुहोस्",
    "auth.login": "लगइन",
    "auth.continue": "जारी राख्नुहोस्",
    "auth.signIn": "साइन इन",
    "error.unexpected": "अप्रत्याशित त्रुटि भयो। कृपया पुनः प्रयास गर्नुहोस्।",
    "error.sectionUnavailable": "यो खण्ड लोड गर्न सकिएन",
  },
} as const satisfies Record<SupportedLocale, Record<string, string>>;

export type MessageKey = keyof typeof MESSAGES.en;

export function translate(key: MessageKey, locale: SupportedLocale = "en"): string {
  return MESSAGES[locale]?.[key] ?? MESSAGES.en[key] ?? key;
}
