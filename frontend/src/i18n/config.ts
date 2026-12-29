export const LOCALES = ["en", "id"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "karsavena-locale";
/** One year, so the choice survives reloads and revisits. */
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function isLocale(value: string | undefined | null): value is Locale {
  return value === "en" || value === "id";
}

export const LOCALE_LABELS: Record<Locale, string> = {
  en: "English",
  id: "Indonesia",
};
