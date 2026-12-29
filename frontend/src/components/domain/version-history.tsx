"use client";

import { useTranslations } from "next-intl";
import { History, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import { RelativeTime } from "./relative-time";
import { UserChip } from "./user-chip";

export interface VersionItem {
  id: string;
  version: number;
  label?: string;
  at: string;
  byUserId?: string;
  current?: boolean;
}

/** Newest-first version list. Restoring never deletes history — callers snapshot first. */
export function VersionHistory({
  items,
  onRestore,
  onSelect,
  selectedId,
  readOnly,
  className,
  emptyTitle,
  emptyDescription,
}: {
  items: VersionItem[];
  onRestore?: (item: VersionItem) => void;
  onSelect?: (item: VersionItem) => void;
  selectedId?: string;
  readOnly?: boolean;
  className?: string;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const t = useTranslations("App.Domain.versionHistory");
  if (!items.length)
    return (
      <EmptyState
        icon={History}
        title={emptyTitle ?? t("emptyTitle")}
        description={emptyDescription ?? t("emptyDescription")}
        size="sm"
      />
    );
  const sorted = [...items].sort((a, b) => b.version - a.version);
  return (
    <ol className={cn("divide-y divide-border rounded-md border border-border bg-surface", className)}>
      {sorted.map((item) => (
        <li
          key={item.id}
          className={cn("flex flex-wrap items-center gap-3 px-4 py-3", selectedId === item.id && "bg-selected")}
        >
          <button
            type="button"
            className="min-w-0 flex-1 text-left disabled:cursor-default"
            onClick={onSelect ? () => onSelect(item) : undefined}
            disabled={!onSelect}
            aria-pressed={onSelect ? selectedId === item.id : undefined}
          >
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-small font-semibold text-fg tabular">v{item.version}</span>
              {item.label ? <span className="truncate text-small text-fg">{item.label}</span> : null}
              {item.current ? <Badge tone="brand" size="sm">{t("current")}</Badge> : null}
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-2 text-caption text-fg-secondary">
              <RelativeTime date={item.at} />
              {item.byUserId ? <UserChip userId={item.byUserId} size="xs" showSampleTag={false} /> : null}
            </span>
          </button>
          {onRestore && !item.current && !readOnly ? (
            <Button size="sm" variant="ghost" leadingIcon={RotateCcw} onClick={() => onRestore(item)}>
              {t("restore")}
            </Button>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
