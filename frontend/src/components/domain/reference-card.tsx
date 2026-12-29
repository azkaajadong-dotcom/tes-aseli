"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { Reference, ReferenceLicense, ReferenceSource } from "@/lib/store/types";
import { PERMISSION_STATUS, REFERENCE_CATEGORY, type Meta } from "@/lib/meta";
import { useMetaText } from "@/i18n/meta";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ProvenanceBadge, provenanceOf } from "./provenance-badge";
import { TraceId } from "./trace-id";

export interface ReferenceCardProps {
  reference: Reference;
  projectId: string;
  /** Number of extracted elements (accepted or proposed). */
  elementCount?: number;
  /** Display name of the reviewer for accepted AI references. */
  reviewedBy?: string;
  /** Compact horizontal row for lists and the board. */
  variant?: "default" | "compact" | "board";
  /** Opens the preview (whole card is a button). */
  onOpen?: () => void;
  /** Highlight as the open reference. */
  selected?: boolean;
  className?: string;
}

/** "Museum of Ideas — museum.example" without inventing anything: shows only what is recorded. */
export function sourceSummary(source: ReferenceSource): string | null {
  const parts = [source.name, source.author, source.url].filter(Boolean) as string[];
  return parts.length ? parts.join(" · ") : null;
}

export function hasSource(source: ReferenceSource) {
  return Boolean(source.name || source.url || source.author || source.publishedAt);
}

/** Small, honest chips: viewing and reuse permissions are shown separately. */
export function PermissionChips({ license, size = "sm" }: { license: ReferenceLicense; size?: "sm" | "md" }) {
  const t = useTranslations("App.Domain.permission");
  const mt = useMetaText();
  const view = PERMISSION_STATUS[license.viewing];
  const reuse = PERMISSION_STATUS[license.reuse];
  const viewLabel = mt.label("permissionStatus", license.viewing, view.label);
  const reuseLabel = mt.label("permissionStatus", license.reuse, reuse.label);
  const viewDescription = mt.description("permissionStatus", license.viewing, view.description) ?? view.description ?? "";
  const reuseDescription = mt.description("permissionStatus", license.reuse, reuse.description) ?? reuse.description ?? "";
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge tone={view.tone} size={size} icon={view.icon} title={t("viewing", { value: viewDescription })}>
        {t("viewing", { value: viewLabel })}
      </Badge>
      <Badge tone={reuse.tone} size={size} icon={reuse.icon} title={t("reuse", { value: reuseDescription })}>
        {t("reuse", { value: reuseLabel })}
      </Badge>
    </span>
  );
}

export function CategoryBadge({ category, size = "sm" }: { category: Reference["category"]; size?: "sm" | "md" }) {
  const mt = useMetaText();
  const meta: Meta = REFERENCE_CATEGORY[category];
  return (
    <Badge tone={meta.tone} size={size} icon={meta.icon}>
      {mt.label("referenceCategory", category, meta.label)}
    </Badge>
  );
}

/**
 * Reference card. Default (grid), compact (list row) and board (small draggable tile).
 * The whole card is a button when `onOpen` is given; nested actions are not rendered inside it.
 */
export function ReferenceCard({ reference: r, projectId, elementCount = 0, reviewedBy, variant = "default", onOpen, selected, className }: ReferenceCardProps) {
  const t = useTranslations("App.Domain.reference");
  const mt = useMetaText();
  const category = REFERENCE_CATEGORY[r.category];
  const categoryLabel = mt.label("referenceCategory", r.category, category.label);
  const tint = category.tone === "neutral" ? "sky" : category.tone;
  const src = sourceSummary(r.source);
  const provenance = provenanceOf(r.origin, r.review);
  const pending = r.review.status === "proposed";

  const body =
    variant === "board" ? (
      <>
        <div className="flex items-center gap-1.5">
          <TraceId id={r.traceId} />
          <Badge tone={category.tone} size="sm" icon={category.icon}>
            {categoryLabel}
          </Badge>
        </div>
        <p className="mt-1.5 line-clamp-2 text-small font-semibold text-fg">{r.title}</p>
        <p className="mt-0.5 truncate text-caption text-fg-secondary">{r.domain}</p>
        <div className="mt-1.5 flex items-center gap-1.5">
          {pending ? <ProvenanceBadge kind="ai-proposal" /> : null}
          {!src ? (
            <span className="text-caption text-warning">{t("sourceNotProvided")}</span>
          ) : (
            <span className="truncate text-caption text-fg-secondary">{r.source.name ?? r.source.author ?? r.source.url}</span>
          )}
        </div>
      </>
    ) : variant === "compact" ? (
      <div className="flex min-w-0 items-start gap-3">
        <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-sm", `bg-tint-${tint} text-tint-${tint}-fg`)}>
          <category.icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <TraceId id={r.traceId} />
            <span className="text-caption text-fg-secondary">{categoryLabel} · {r.domain}</span>
            {pending ? <ProvenanceBadge kind="ai-proposal" /> : null}
          </div>
          <p className="mt-0.5 truncate text-body font-semibold text-fg">{r.title}</p>
          <p className="mt-0.5 line-clamp-1 text-small text-fg-secondary">{r.description}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {src ? <span className="truncate text-caption text-fg-secondary">{t("sourceWithValue", { value: src })}</span> : <span className="text-caption text-warning">{t("sourceNotProvided")}</span>}
            <PermissionChips license={r.license} />
          </div>
        </div>
      </div>
    ) : (
      <>
        <div className="flex items-center justify-between gap-2">
          <CategoryBadge category={r.category} />
          <TraceId id={r.traceId} />
        </div>
        <h3 className="mt-3 text-h4 text-fg">{r.title}</h3>
        <p className="mt-1 line-clamp-3 text-small text-fg-secondary">{r.description}</p>
        <dl className="mt-3 space-y-1.5 text-caption">
          <div className="flex items-start gap-1.5">
            <dt className="shrink-0 font-semibold text-fg-secondary">{t("sourceLabel")}</dt>
            <dd className={cn("min-w-0 truncate", src ? "text-fg" : "text-warning")}>{src ?? t("notProvided")}</dd>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <dt className="sr-only">{t("permissions")}</dt>
            <dd>
              <PermissionChips license={r.license} />
            </dd>
          </div>
        </dl>
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
          <ProvenanceBadge kind={provenance} by={reviewedBy} />
          <span className="ml-auto text-caption text-fg-secondary tabular">
            {r.domain}
            {elementCount ? ` · ${elementCount === 1 ? t("elementOne", { count: elementCount }) : t("elementOther", { count: elementCount })}` : ""}
          </span>
        </div>
        {r.tags.length ? (
          <p className="mt-2 truncate text-caption text-fg-secondary">#{r.tags.join(" #")}</p>
        ) : null}
      </>
    );

  if (variant === "board") {
    return (
      <div className={cn("rounded-md border border-border bg-surface p-2.5 shadow-xs", selected && "border-brand ring-2 ring-brand", className)}>
        {body}
      </div>
    );
  }

  if (onOpen) {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-pressed={selected}
        className={cn(
          "block w-full rounded-lg border bg-surface text-left shadow-xs transition-[border-color,box-shadow] duration-150 hover:border-border-strong hover:shadow-sm",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          pending && "border-dashed border-border-ai bg-brand-subtle",
          !pending && "border-border",
          selected && "border-brand shadow-sm",
          variant === "compact" ? "px-3 py-2.5" : "p-4",
          className,
        )}
      >
        {body}
      </button>
    );
  }
  return (
    <Card as="article" tone={pending ? "ai" : "default"} className={className}>
      {body}
    </Card>
  );
}
