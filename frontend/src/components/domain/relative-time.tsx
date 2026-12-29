"use client";

import { useLocale } from "next-intl";
import { useNow } from "@/lib/hooks/use-client-values";
import { cn, formatDateTime } from "@/lib/utils";

/**
 * Renders a deterministic absolute date on the server, then "3 hours ago" in the
 * reader's language after mount. Always use this instead of computing relative time in render.
 */
export function RelativeTime({ date, className, prefix }: { date: string; className?: string; prefix?: string }) {
  const now = useNow();
  const locale = useLocale();
  return (
    <time dateTime={date} title={formatDateTime(date, locale)} className={cn("tabular", className)}>
      {prefix}
      {now === null ? formatDate(date, locale) : formatRelativeLocalized(date, now, locale)}
    </time>
  );
}

function formatDate(iso: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}

function formatRelativeLocalized(iso: string, now: number, locale: string) {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (abs < minute) return locale.startsWith("id") ? "baru saja" : "just now";
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (abs < hour) return rtf.format(Math.round(diff / minute), "minute");
  if (abs < day) return rtf.format(Math.round(diff / hour), "hour");
  if (abs < 30 * day) return rtf.format(Math.round(diff / day), "day");
  return formatDate(iso, locale);
}
