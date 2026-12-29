import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface BreadcrumbItem {
  label: string;
  /** Omit on the current (last) page — it renders as plain text with aria-current="page". */
  href?: string;
}

export interface BreadcrumbsProps {
  /** Trail from the highest ancestor to the current page. The last item is the current page. */
  items: BreadcrumbItem[];
  className?: string;
}

/**
 * Breadcrumb trail: <nav aria-label="Breadcrumb"> with an ordered list.
 * Every label truncates at 12rem and keeps the full text in a title attribute.
 */
export function Breadcrumbs({ items, className }: BreadcrumbsProps) {
  const t = useTranslations("Ui");
  if (items.length === 0) return null;

  return (
    <nav aria-label={t("breadcrumb")} className={className}>
      <ol className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="flex min-w-0 items-center gap-1.5">
              {index > 0 ? <ChevronRight aria-hidden className="size-3.5 shrink-0 text-fg-muted" /> : null}
              {isLast || !item.href ? (
                <span
                  aria-current={isLast ? "page" : undefined}
                  title={item.label}
                  className={cn(
                    "max-w-48 truncate text-small",
                    isLast ? "font-medium text-fg" : "text-fg-secondary",
                  )}
                >
                  {item.label}
                </span>
              ) : (
                <Link
                  href={item.href}
                  title={item.label}
                  className="max-w-48 truncate rounded-xs text-small text-fg-secondary underline-offset-4 hover:text-fg hover:underline"
                >
                  {item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
