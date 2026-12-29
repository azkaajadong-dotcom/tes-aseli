"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Check, GitBranch, ThumbsUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardLink } from "@/components/ui/card";
import { useMetaText } from "@/i18n/meta";
import { EVIDENCE_BASIS, CONCEPT_STATUS } from "@/lib/meta";
import type { Concept, EvidenceBasis, ID } from "@/lib/store/types";
import { cn } from "@/lib/utils";
import { ProvenanceBadge, provenanceOf } from "./provenance-badge";
import { TraceId } from "./trace-id";

/** Count of linked evidence per basis. Bases stay separate — they are never summed into a score. */
export type ConceptEvidenceCounts = Record<EvidenceBasis, number>;

const BASIS_KEYS: EvidenceBasis[] = ["measured", "user-feedback", "ai-assumption", "estimate"];

export interface ConceptCardProps {
  /** The concept to display. */
  concept: Concept;
  /** Project id used to link the TraceId into Creative Lineage (link and plain modes only). */
  projectId: ID;
  /**
   * Visual density. `default` is the full card for grids; `compact` tightens spacing
   * and clamps the summary to two lines — use it in pickers and side lists.
   * @default "default"
   */
  variant?: "default" | "compact";
  /**
   * Linked evidence counts keyed by basis (see `evidenceCountsByBasis`). When omitted,
   * the evidence row is hidden. Pass counts to show measured / user feedback / AI assumption / estimate separately.
   */
  evidence?: ConceptEvidenceCounts;
  /** Name shown on accepted AI suggestions ("Accepted by {name}"). */
  reviewedBy?: string;
  /**
   * Selectable mode: the whole card becomes a toggle button with `aria-pressed`,
   * calling `onSelectChange` with the next state. Use it for pickers (e.g. Concept Comparison).
   * The title renders as plain text because it sits inside a button.
   * @default false
   */
  selectable?: boolean;
  /** Whether the card is selected in selectable mode. */
  selected?: boolean;
  /** Called with the next selected state when a selectable card is toggled. */
  onSelectChange?: (selected: boolean) => void;
  /** Disables the selectable toggle (for example when the maximum selection is reached). */
  disabled?: boolean;
  /**
   * Link mode: when set (and the card is not selectable), the title becomes a stretched
   * link to this href so the whole card is clickable. Omit for a plain, non-interactive card.
   */
  href?: string;
  /**
   * Passed to the link in link mode. Defaults to `false` so picking a card does not jump the page.
   * @default false
   */
  linkScroll?: boolean;
  /**
   * Heading element for the title in link and plain modes. Ignored in selectable mode.
   * Pick the level that keeps the surrounding page outline intact.
   * @default "h4"
   */
  titleAs?: "h3" | "h4" | "p";
  /** Element used for the card in link and plain modes. Use `"li"` inside a `<ul>`.
   * @default "article"
   */
  as?: "article" | "li" | "div";
  /** Extra actions rendered under the stats in link and plain modes (kept clickable above the stretched link). */
  footer?: ReactNode;
  /** Additional classes for the card root. */
  className?: string;
}

function EvidenceRow({ evidence }: { evidence: ConceptEvidenceCounts }) {
  const t = useTranslations("App.Domain.concept");
  const mt = useMetaText();
  return (
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-label={t("evidenceAria")}>
      {BASIS_KEYS.map((basis) => {
        const meta = EVIDENCE_BASIS[basis];
        const label = mt.label("provenance", basis, meta.label);
        const count = evidence[basis];
        return (
          <li
            key={basis}
            title={t("evidenceTitle", { label, count })}
            className="inline-flex items-center gap-1 text-caption text-fg-secondary"
          >
            <meta.icon aria-hidden className="size-3.5 shrink-0" />
            <span className="sr-only">{label}: </span>
            <span className={cn("tabular", count > 0 ? "font-semibold text-fg" : "font-medium")}>{count}</span>
          </li>
        );
      })}
    </ul>
  );
}

function VoteCount({ count, className }: { count: number; className?: string }) {
  const t = useTranslations("App.Domain.concept");
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-caption text-fg-secondary", className)}>
      <ThumbsUp aria-hidden className="size-3.5 shrink-0" />
      <span className="tabular font-semibold text-fg">{count}</span>
      <span>{count === 1 ? t("voteOne") : t("voteOther")}</span>
    </span>
  );
}

interface BodyProps {
  concept: Concept;
  projectId: ID;
  variant: "default" | "compact";
  evidence?: ConceptEvidenceCounts;
  reviewedBy?: string;
  /** Selectable mode renders TraceId as plain text (no nested link inside a button). */
  selectable: boolean;
  selected: boolean;
  /** Link mode renders a stretched CardLink over the title. */
  linked: boolean;
  linkScroll: boolean;
  titleAs: "h3" | "h4" | "p";
  href?: string;
  footer?: ReactNode;
}

function ConceptCardBody({
  concept,
  projectId,
  variant,
  evidence,
  reviewedBy,
  selectable,
  selected,
  linked,
  linkScroll,
  titleAs,
  href,
  footer,
}: BodyProps) {
  const t = useTranslations("App.Domain.concept");
  const mt = useMetaText();
  const compact = variant === "compact";
  const status = CONCEPT_STATUS[concept.status];
  const provenance = provenanceOf(concept.origin, concept.review);
  const attributes = concept.attributes.slice(0, 2);
  const TitleTag = titleAs;
  const titleText = concept.title || t("untitled");

  const titleNode = selectable ? (
    <span className="block text-h4 text-fg">{titleText}</span>
  ) : linked && href ? (
    <TitleTag className="text-h4 text-fg">
      <CardLink href={href} scroll={linkScroll} className="transition-colors duration-150 hover:text-brand">
        {titleText}
      </CardLink>
    </TitleTag>
  ) : (
    <TitleTag className="text-h4 text-fg">{titleText}</TitleTag>
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <TraceId
          id={concept.traceId}
          projectId={selectable ? undefined : projectId}
          className={cn(!selectable && "relative z-10")}
        />
        <Badge tone={status.tone} size="sm" icon={status.icon}>
          {mt.label("conceptStatus", concept.status, status.label)}
        </Badge>
        {selectable ? (
          <span
            aria-hidden
            className={cn(
              "ml-auto grid size-5 shrink-0 place-items-center rounded-full border transition-colors duration-150",
              selected
                ? "border-brand-solid bg-brand-solid text-on-brand"
                : "border-border-control bg-surface text-transparent",
            )}
          >
            <Check className="size-3.5" />
          </span>
        ) : null}
      </div>

      <div className={cn("space-y-1.5", compact ? "mt-2" : "mt-3")}>
        {titleNode}
        {concept.summary ? (
          <p className={cn("text-small text-fg-secondary", compact ? "line-clamp-2" : "line-clamp-3")}>{concept.summary}</p>
        ) : (
          <p className="text-small text-fg-secondary">{t("noSummary")}</p>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <ProvenanceBadge kind={provenance} by={reviewedBy} size="sm" />
        <span className="inline-flex items-center gap-1 text-caption text-fg-secondary">
          <GitBranch aria-hidden className="size-3.5 shrink-0" />
          <span className="font-medium text-fg">{concept.branch === "main" ? t("mainBranch") : concept.branch}</span>
          <span aria-hidden>·</span>
          <span className="tabular">v{concept.version}</span>
        </span>
      </div>

      {attributes.length ? (
        compact ? (
          <dl className="mt-3 space-y-1">
            {attributes.map((attr, i) => (
              <div key={`${attr.label}-${i}`} className="flex min-w-0 gap-1.5 text-caption">
                <dt className="shrink-0 font-medium text-fg-secondary">{attr.label}:</dt>
                <dd className="min-w-0 truncate font-medium text-fg">{attr.value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2">
            {attributes.map((attr, i) => (
              <div key={`${attr.label}-${i}`} className="min-w-0">
                <dt className="text-caption font-medium text-fg-secondary">{attr.label}</dt>
                <dd className="mt-0.5 line-clamp-2 text-small text-fg">{attr.value}</dd>
              </div>
            ))}
          </dl>
        )
      ) : (
        <p className="mt-3 text-caption text-fg-secondary">{t("noAttributes")}</p>
      )}

      <div className={cn("mt-auto", compact ? "pt-3" : "pt-4")}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-border pt-3">
          {evidence ? <EvidenceRow evidence={evidence} /> : <span />}
          <VoteCount count={concept.votes.length} className="ml-auto" />
        </div>
      </div>

      {footer && !selectable ? (
        <div className="relative z-10 mt-3 flex flex-wrap items-center gap-2">{footer}</div>
      ) : null}
    </>
  );
}

/**
 * Domain card for a concept (Innovation Studio · Concept Comparison).
 *
 * Shows the trace id, status, title, summary, provenance (dashed while it is an
 * unconfirmed AI suggestion), branch/version, two attributes, linked evidence
 * counted per basis and votes.
 *
 * - **Link mode** — pass `href` to make the whole card open that URL (title gets a stretched link).
 * - **Selectable mode** — pass `selectable` + `selected` + `onSelectChange` for a toggle card
 *   with `aria-pressed` (used by the comparison picker). Renders as a `<button>`.
 * - **Plain mode** — neither prop: a static card.
 */
export function ConceptCard({
  concept,
  projectId,
  variant = "default",
  evidence,
  reviewedBy,
  selectable = false,
  selected = false,
  onSelectChange,
  disabled = false,
  href,
  linkScroll = false,
  titleAs = "h4",
  as = "article",
  footer,
  className,
}: ConceptCardProps) {
  const compact = variant === "compact";
  const provenance = provenanceOf(concept.origin, concept.review);
  const proposed = provenance === "ai-proposal";
  const linked = !selectable && Boolean(href);

  const body = (
    <ConceptCardBody
      concept={concept}
      projectId={projectId}
      variant={variant}
      evidence={evidence}
      reviewedBy={reviewedBy}
      selectable={selectable}
      selected={selected}
      linked={linked}
      linkScroll={linkScroll}
      titleAs={titleAs}
      href={href}
      footer={footer}
    />
  );

  if (selectable) {
    const selectedTone = proposed
      ? "border-dashed border-brand bg-brand-subtle shadow-sm"
      : "border-brand bg-brand-subtle shadow-sm";
    return (
      <button
        type="button"
        aria-pressed={selected}
        disabled={disabled}
        onClick={() => onSelectChange?.(!selected)}
        className={cn(
          "relative flex w-full flex-col rounded-lg border text-left text-fg",
          "transition-[border-color,background-color,box-shadow] duration-150 ease-out",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          compact ? "p-4" : "p-5",
          selected
            ? selectedTone
            : proposed
              ? "border-dashed border-border-ai bg-brand-subtle shadow-xs hover:border-brand"
              : "border-border bg-surface shadow-xs hover:border-border-strong hover:shadow-sm",
          disabled &&
            "cursor-not-allowed border-border bg-sunken shadow-none hover:border-border hover:shadow-none [&_p]:text-fg-secondary",
          className,
        )}
      >
        {body}
      </button>
    );
  }

  return (
    <Card
      as={as}
      interactive={linked}
      padding={compact ? "sm" : "md"}
      tone={proposed ? "ai" : "default"}
      className={cn(selected && "border-brand bg-brand-subtle", className)}
    >
      {body}
    </Card>
  );
}
