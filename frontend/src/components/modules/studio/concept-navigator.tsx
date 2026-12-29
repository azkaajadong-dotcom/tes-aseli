"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMetaText } from "@/i18n/meta";
import {
  CircleCheck,
  CirclePause,
  CircleX,
  Columns3,
  Compass,
  GitBranch,
  ListFilter,
  Sparkles,
  ThumbsUp,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/filter-chip";
import { SearchInput } from "@/components/ui/search-input";
import { provenanceOf } from "@/components/domain/provenance-badge";
import { TraceId } from "@/components/domain/trace-id";
import { CONCEPT_STATUS, PROVENANCE } from "@/lib/meta";
import type { Concept, ID } from "@/lib/store/types";
import { cn } from "@/lib/utils";
import {
  branchNames,
  CONCEPT_FILTER_ORDER,
  matchesConceptFilter,
  sortConceptsForPicker,
  type ConceptFilter,
} from "./studio-helpers";

const FILTER_META: Record<ConceptFilter, { icon: LucideIcon }> = {
  all: { icon: ListFilter },
  proposed: { icon: Sparkles },
  exploring: { icon: Compass },
  selected: { icon: CircleCheck },
  parked: { icon: CirclePause },
  rejected: { icon: CircleX },
};

/** Compact provenance mark for navigator rows: icon + accessible label, dashed circle while unconfirmed. */
function ProvenanceMark({ concept }: { concept: Concept }) {
  const t = useTranslations("App.Studio.navigator");
  const kind = provenanceOf(concept.origin, concept.review);
  const meta = PROVENANCE[kind];
  const label =
    kind === "ai-proposal"
      ? t("provenance.aiProposal")
      : kind === "ai-accepted"
        ? t("provenance.aiAccepted")
        : kind === "ai-dismissed"
          ? t("provenance.aiDismissed")
          : t("provenance.human");

  if (kind === "ai-proposal") {
    return (
      <span
        title={label}
        className="grid size-5 shrink-0 place-items-center rounded-full border border-dashed border-border-ai bg-brand-subtle text-brand"
      >
        <Sparkles className="size-3" aria-hidden />
        <span className="sr-only">{label}</span>
      </span>
    );
  }
  const Icon = kind === "human" ? UserRound : meta.icon;
  return (
    <span
      title={label}
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded-full",
        kind === "ai-accepted" ? "text-success" : "text-fg-secondary",
      )}
    >
      <Icon className="size-4" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

function ConceptRow({
  concept,
  selected,
  onSelect,
}: {
  concept: Concept;
  selected: boolean;
  onSelect: (id: ID) => void;
}) {
  const tDomain = useTranslations("App.Domain.concept");
  const mt = useMetaText();
  const status = CONCEPT_STATUS[concept.status];
  const metaText = selected ? "font-medium text-fg" : "text-fg-secondary";
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(concept.id)}
        className={cn(
          "flex w-full flex-col gap-1.5 rounded-md border px-3 py-2.5 text-left transition-colors duration-150 ease-out",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          selected ? "border-border-strong bg-selected" : "border-transparent hover:bg-hover",
        )}
      >
        <span className="flex items-center gap-2">
          <TraceId id={concept.traceId} />
          <span className="min-w-0 flex-1 truncate text-small font-semibold text-fg">{concept.title}</span>
          <ProvenanceMark concept={concept} />
        </span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Badge tone={status.tone} size="sm" icon={status.icon}>
            {mt.label("conceptStatus", concept.status, status.label)}
          </Badge>
          <span className={cn("inline-flex items-center gap-1 text-caption", metaText)}>
            <GitBranch className="size-3 shrink-0" aria-hidden />
            <span className="tabular">v{concept.version}</span>
          </span>
          {concept.votes.length ? (
            <span className={cn("inline-flex items-center gap-1 text-caption", metaText)}>
              <ThumbsUp className="size-3 shrink-0" aria-hidden />
              <span className="tabular">{concept.votes.length}</span>
              <span className="sr-only"> {concept.votes.length === 1 ? tDomain("voteOne") : tDomain("voteOther")}</span>
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

export interface ConceptNavigatorProps {
  concepts: Concept[];
  /** Currently open concept (highlighted with aria-pressed and bg-selected). */
  selectedId: ID | null;
  /** Called when a row is chosen. */
  onSelect: (id: ID) => void;
  /** "aside" wraps the list in a surface card for the desktop column; "sheet" is flush for the mobile sheet. */
  variant?: "aside" | "sheet";
  /** When set, renders a "Compare concepts" link at the bottom (prefilled with the selected concept). */
  compareHref?: string;
  className?: string;
}

/**
 * Left region of the studio: search, status filter chips (including "Awaiting review")
 * and concept rows grouped by branch. Rows are toggle buttons (aria-pressed).
 */
export function ConceptNavigator({
  concepts,
  selectedId,
  onSelect,
  variant = "aside",
  compareHref,
  className,
}: ConceptNavigatorProps) {
  const t = useTranslations("App.Studio.navigator");
  const tDomain = useTranslations("App.Domain.concept");
  const mt = useMetaText();
  const baseId = useId();
  const headingId = `${baseId}-heading`;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ConceptFilter>("all");

  const counts = useMemo(() => {
    const result: Record<ConceptFilter, number> = {
      all: concepts.length,
      proposed: 0,
      exploring: 0,
      selected: 0,
      parked: 0,
      rejected: 0,
    };
    for (const concept of concepts) {
      for (const key of CONCEPT_FILTER_ORDER) {
        if (matchesConceptFilter(concept, key)) result[key] += 1;
      }
    }
    return result;
  }, [concepts]);

  const visibleFilters = CONCEPT_FILTER_ORDER.filter((key) => counts[key] > 0 || key === filter);
  const needle = query.trim().toLowerCase();

  const filtered = concepts.filter((concept) => {
    if (!matchesConceptFilter(concept, filter)) return false;
    if (!needle) return true;
    const haystack = [
      concept.traceId,
      concept.title,
      concept.summary,
      concept.branch,
      ...concept.attributes.flatMap((a) => [a.label, a.value]),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });

  const groups = branchNames(filtered).map((branch) => ({
    branch,
    items: sortConceptsForPicker(filtered.filter((c) => c.branch === branch)),
  }));
  const hasActiveFilter = filter !== "all" || needle.length > 0;
  const filterLabel = (key: ConceptFilter) => {
    if (key === "all") return t("filters.all");
    if (key === "proposed") return t("filters.proposed");
    return mt.label("conceptStatus", key, CONCEPT_STATUS[key].label);
  };

  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <h3 id={headingId} className="text-h4 text-fg">
          {t("heading")}
        </h3>
        <span className="tabular text-caption text-fg-secondary">{t("total", { count: concepts.length })}</span>
      </div>

      <SearchInput
        value={query}
        onValueChange={setQuery}
        placeholder={t("searchPlaceholder")}
        size="sm"
        aria-label={t("searchAria")}
      />

      <div role="group" aria-label={t("filterAria")} className="flex flex-wrap gap-1.5">
        {visibleFilters.map((key) => (
          <FilterChip
            key={key}
            pressed={filter === key}
            onPressedChange={(pressed) => setFilter(pressed ? key : "all")}
            icon={FILTER_META[key].icon}
            count={counts[key]}
          >
            {filterLabel(key)}
          </FilterChip>
        ))}
      </div>

      {groups.length ? (
        <div className="space-y-4">
          {groups.map(({ branch, items }, index) => {
            const groupId = `${baseId}-branch-${index}`;
            return (
              <section key={branch} aria-labelledby={groupId} className="space-y-1">
                <h4
                  id={groupId}
                  className="flex items-center gap-1.5 px-1 pb-1 text-caption font-semibold text-fg-secondary"
                >
                  <GitBranch className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{branch === "main" ? tDomain("mainBranch") : t("branchName", { branch })}</span>
                  <span className="tabular ml-auto font-medium">{items.length}</span>
                </h4>
                <ul className="space-y-1">
                  {items.map((concept) => (
                    <ConceptRow
                      key={concept.id}
                      concept={concept}
                      selected={concept.id === selectedId}
                      onSelect={onSelect}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="rounded-md border border-border bg-sunken p-4 text-center">
          <p className="text-small font-semibold text-fg">{t("emptyTitle")}</p>
          <p className="mt-1 text-caption text-fg-secondary">
            {needle
              ? t("noMatch", {
                  query: query.trim(),
                  filter: filter !== "all" ? t("withFilter", { filter: filterLabel(filter) }) : "",
                })
              : t("noStatus")}
          </p>
          {hasActiveFilter ? (
            <Button
              size="sm"
              variant="secondary"
              className="mt-3"
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
            >
              {t("clearFilters")}
            </Button>
          ) : null}
        </div>
      )}

      {compareHref ? (
        <div className="border-t border-border pt-3">
          <Button asChild variant="secondary" size="sm" fullWidth leadingIcon={Columns3}>
            <Link href={compareHref}>{t("compareLink")}</Link>
          </Button>
        </div>
      ) : null}
    </>
  );

  if (variant === "sheet") {
    return (
      <div aria-labelledby={headingId} className={cn("space-y-3", className)}>
        {body}
      </div>
    );
  }

  return (
    <aside
      aria-label={t("aria")}
      className={cn("rounded-lg border border-border bg-surface p-4 shadow-xs", className)}
    >
      <div className="space-y-3">{body}</div>
    </aside>
  );
}
