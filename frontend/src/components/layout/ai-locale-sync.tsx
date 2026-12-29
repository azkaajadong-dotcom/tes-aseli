"use client";

import { useLocale } from "next-intl";
import { useEffect } from "react";
import { setAiLocale } from "@/lib/ai/demo-provider";

/** Keeps the offline demo AI provider's output language in step with the UI locale. */
export function AiLocaleSync() {
  const locale = useLocale();
  useEffect(() => {
    setAiLocale(locale);
  }, [locale]);
  return null;
}
