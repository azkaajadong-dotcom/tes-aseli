import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

/**
 * Localized page metadata. Reads the locale cookie through next-intl, so it runs per request
 * (the root layout already declares `instant = false` for the same reason).
 */
export async function localizedMetadata(titleKey: string, descriptionKey?: string): Promise<Metadata> {
  const t = await getTranslations("Meta");
  return {
    title: t(`titles.${titleKey}`),
    ...(descriptionKey ? { description: t(`descriptions.${descriptionKey}`) } : {}),
  };
}
