"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Check, Languages } from "lucide-react";
import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, LOCALE_LABELS, LOCALES, type Locale } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "./dropdown-menu";
import { IconButton } from "./icon-button";
import { SegmentedControl } from "./segmented-control";

/** Writes the locale cookie and refreshes the server components. The URL never changes. */
export function useLocaleSwitch() {
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [, startTransition] = useTransition();
  return {
    locale,
    change(next: string) {
      if (next === locale) return;
      document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
      startTransition(() => router.refresh());
    },
  };
}

/**
 * Language switcher: "English · Indonesia", no flags. `tone="glass"` sits on a
 * Liquid Glass chip next to the theme switcher in headers.
 */
export function LocaleSelect({ tone = "default", className }: { tone?: "default" | "glass"; className?: string }) {
  const t = useTranslations("Common");
  const { locale, change } = useLocaleSwitch();
  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <Languages className="size-4 shrink-0 text-fg-secondary" aria-hidden />
      <SegmentedControl
        aria-label={t("language")}
        value={locale}
        onValueChange={change}
        tone={tone}
        options={LOCALES.map((l) => ({ value: l, label: LOCALE_LABELS[l] }))}
      />
    </div>
  );
}

/**
 * Compact language menu for tight headers: an icon trigger that opens a radio list
 * with the full labels "English" and "Indonesia".
 */
export function LocaleMenu({ tone = "glass", className }: { tone?: "default" | "glass"; className?: string }) {
  const t = useTranslations("Common");
  const { locale, change } = useLocaleSwitch();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          label={`${t("language")}: ${LOCALE_LABELS[locale]}`}
          icon={Languages}
          variant="ghost"
          size="md"
          tooltip={false}
          className={cn("rounded-full", tone === "glass" && "glass-chip", className)}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuRadioGroup value={locale} onValueChange={change}>
          {LOCALES.map((l) => (
            <DropdownMenuRadioItem key={l} value={l}>
              <span className="flex items-center gap-2">
                <span>{LOCALE_LABELS[l]}</span>
                {l === locale ? <Check className="size-3.5 text-brand" aria-hidden /> : null}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
