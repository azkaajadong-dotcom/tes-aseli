"use client";

import * as React from "react";
import { flushSync } from "react-dom";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";
import { Monitor, Moon, Sun, SunMoon } from "lucide-react";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "./dropdown-menu";
import { IconButton } from "./icon-button";
import { SegmentedControl, type SegmentedControlOption } from "./segmented-control";

const emptySubscribe = () => () => {};
const getMountedSnapshot = () => true;
const getServerSnapshot = () => false;

/** False during SSR and hydration, true afterwards — keeps theme-dependent markup hydration-safe. */
function useMounted() {
  return React.useSyncExternalStore(emptySubscribe, getMountedSnapshot, getServerSnapshot);
}

/**
 * Applies a theme change. Cross-fades through the View Transitions API when the
 * browser supports it and the person has not asked for reduced motion
 * (globals.css styles the ::view-transition cross-fade); otherwise switches directly.
 */
function applyThemeChange(apply: () => void) {
  const reduceMotion =
    typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (typeof document.startViewTransition === "function" && !reduceMotion) {
    document.startViewTransition(() => {
      // flushSync commits the theme class before the browser snapshots the new state.
      flushSync(apply);
    });
  } else {
    apply();
  }
}

export interface ThemeSelectProps {
  /** Visual style. Only "segmented" (Light · Dark · System) is implemented. */
  variant?: "segmented";
  /** While "System" is selected, show which theme it currently resolves to ("Currently dark"). Default true. */
  showResolved?: boolean;
  /** "glass" renders the switcher on a Liquid Glass chip — for headers and floating bars. */
  tone?: "default" | "glass";
  className?: string;
}

/**
 * Light / Dark / System switcher for settings screens. Renders an invisible
 * same-size placeholder until mounted so server and client markup match.
 */
export function ThemeSelect({ showResolved = true, tone = "default", className }: ThemeSelectProps) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const t = useTranslations("Common");
  const current = theme ?? "system";
  const THEME_OPTIONS: SegmentedControlOption[] = [
    { value: "light", label: t("light"), icon: Sun },
    { value: "dark", label: t("dark"), icon: Moon },
    { value: "system", label: t("system"), icon: Monitor },
  ];
  const themeLabel = (value: string | undefined) =>
    value === "dark" ? t("dark").toLowerCase() : value === "light" ? t("light").toLowerCase() : (value ?? "");

  function handleChange(next: string) {
    applyThemeChange(() => setTheme(next));
  }

  if (!mounted) {
    return (
      <div className={cn("inline-flex flex-col gap-2", className)}>
        <div inert aria-hidden="true" className="invisible">
          <SegmentedControl aria-label={t("theme")} value="" onValueChange={() => {}} options={THEME_OPTIONS} tone={tone} />
        </div>
      </div>
    );
  }

  const showSystemStatus =
    showResolved && current === "system" && (resolvedTheme === "dark" || resolvedTheme === "light");

  return (
    <div className={cn("inline-flex flex-col gap-2", className)}>
      <SegmentedControl aria-label={t("theme")} value={current} onValueChange={handleChange} options={THEME_OPTIONS} tone={tone} />
      {showSystemStatus ? (
        <p aria-live="polite" className="text-caption text-fg-secondary">
          {t("currently", { theme: themeLabel(resolvedTheme) })}
        </p>
      ) : null}
    </div>
  );
}

export interface ThemeMenuRadioGroupProps {
  className?: string;
  /** Called after the theme has been applied (e.g. to close the surrounding menu). */
  onValueChange?: (theme: string) => void;
}

/**
 * Light / Dark / System radio group for the user menu. Render it inside a
 * DropdownMenuContent, typically under a <DropdownMenuLabel>Theme</DropdownMenuLabel>.
 */
export function ThemeMenuRadioGroup({ className, onValueChange }: ThemeMenuRadioGroupProps) {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  const t = useTranslations("Common");

  function handleChange(next: string) {
    if (!next) return;
    applyThemeChange(() => setTheme(next));
    onValueChange?.(next);
  }

  return (
    <DropdownMenuRadioGroup
      value={mounted ? (theme ?? "system") : undefined}
      onValueChange={handleChange}
      className={className}
    >
      <DropdownMenuRadioItem value="light">{t("light")}</DropdownMenuRadioItem>
      <DropdownMenuRadioItem value="dark">{t("dark")}</DropdownMenuRadioItem>
      <DropdownMenuRadioItem value="system">{t("system")}</DropdownMenuRadioItem>
    </DropdownMenuRadioGroup>
  );
}

/**
 * Compact theme menu for tight headers (auth layout on small screens): an icon trigger
 * opening the same Light / Dark / System radio list as the user menu.
 */
export function ThemeMenu({ tone = "glass", className }: { tone?: "default" | "glass"; className?: string }) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const t = useTranslations("Common");
  const current = mounted ? (theme ?? "system") : "system";
  const currentLabel = current === "dark" ? t("dark") : current === "light" ? t("light") : t("system");
  function handleChange(next: string) {
    if (!next) return;
    applyThemeChange(() => setTheme(next));
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          label={t("themeFor", { theme: currentLabel })}
          icon={SunMoon}
          variant="ghost"
          size="md"
          tooltip={false}
          className={cn("rounded-full", tone === "glass" && "glass-chip", className)}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuRadioGroup value={mounted ? current : undefined} onValueChange={handleChange}>
          <DropdownMenuRadioItem value="light">{t("light")}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">{t("dark")}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">{t("system")}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
