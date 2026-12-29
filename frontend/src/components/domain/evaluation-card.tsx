"use client";

import { useTranslations } from "next-intl";
import { useMetaText } from "@/i18n/meta";
import { EVALUATION_CATEGORY, ASSESSMENT, EVIDENCE_BASIS } from "@/lib/meta";
import { useAppStore } from "@/lib/store/store";
import type { EvaluationEntry, ID } from "@/lib/store/types";
import { ProvenanceBadge, provenanceOf } from "./provenance-badge";
import { RelativeTime } from "./relative-time";
import { TraceId } from "./trace-id";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface EvaluationCardProps {
  category: EvaluationEntry["category"];
  /** Latest human (or accepted AI) assessment for this category. */
  entry?: EvaluationEntry;
  projectId: ID;
  /** Rendered under the content (e.g. an "Assess" button). */
  action?: React.ReactNode;
  /** Whether a human assessment already exists (shows "Update" wording via action). */
  className?: string;
  compact?: boolean;
}

const BASIS_KEYS: Record<EvaluationEntry["basis"], "basisMeasured" | "basisUserFeedback" | "basisEstimate" | "basisAiAssumption" | "basisReasoning"> = {
  measured: "basisMeasured",
  "user-feedback": "basisUserFeedback",
  estimate: "basisEstimate",
  "ai-assumption": "basisAiAssumption",
  reasoning: "basisReasoning",
};

/**
 * One evaluation category for a concept. Qualitative only: no numeric score.
 * An AI assumption is shown as a dashed proposal, never as a human assessment.
 */
export function EvaluationCard({ category, entry, projectId, action, className, compact }: EvaluationCardProps) {
  const t = useTranslations("App.Domain.evaluation");
  const mt = useMetaText();
  const cat = EVALUATION_CATEGORY[category];
  const Icon = cat.icon;
  const isAI = entry?.origin === "ai";
  const assessment = entry ? ASSESSMENT[entry.assessment] : null;
  const basis = entry ? EVIDENCE_BASIS[entry.basis as keyof typeof EVIDENCE_BASIS] : null;

  return (
    <article
      className={cn(
        "flex flex-col rounded-lg border bg-surface p-4 shadow-xs",
        isAI ? "border-dashed border-border-ai bg-brand-subtle" : "border-border",
        className,
      )}
      aria-labelledby={`eval-${category}`}
    >
      <div className="flex items-start gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-sm bg-sunken text-fg-secondary">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id={`eval-${category}`} className="text-h4 text-fg">{mt.label("evaluationCategory", category, cat.label)}</h3>
          {!compact ? <p className="text-caption text-fg-secondary">{mt.description("evaluationCategory", category, cat.description)}</p> : null}
        </div>
        {assessment && entry ? (
          <Badge tone={assessment.tone} icon={assessment.icon}>{mt.label("assessment", entry.assessment, assessment.label)}</Badge>
        ) : (
          <Badge tone="neutral" icon={ASSESSMENT["not-assessed"].icon}>{mt.label("assessment", "not-assessed", ASSESSMENT["not-assessed"].label)}</Badge>
        )}
      </div>

      <div className="mt-3 flex-1">
        {entry ? (
          <>
            {isAI ? (
              <div className="mb-2">
                <ProvenanceBadge kind={entry.review.status === "accepted" ? "ai-assumption" : "ai-proposal"} />
                <p className="mt-1 text-caption text-fg-secondary">
                  {entry.review.status === "proposed" ? t("aiWaiting") : t("aiKept")}
                </p>
              </div>
            ) : null}
            <p className="whitespace-pre-line text-small text-fg">{entry.notes}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-caption text-fg-secondary">
              {basis ? (
                <span className="inline-flex items-center gap-1">
                  <basis.icon className="size-3.5" aria-hidden />
                  {t(BASIS_KEYS[entry.basis])}
                </span>
              ) : null}
              {entry.evidenceIds.length ? (
                <span className="flex flex-wrap items-center gap-1">
                  {t("evidence")}
                  {entry.evidenceIds.map((id) => (
                    <EvidenceTrace key={id} projectId={projectId} evidenceId={id} />
                  ))}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-caption text-fg-secondary">
              <RelativeTime date={entry.createdAt} />
            </p>
          </>
        ) : (
          <p className="text-small text-fg-secondary">{t("none")}</p>
        )}
      </div>
      {action ? <div className="mt-3 border-t border-border pt-3">{action}</div> : null}
    </article>
  );
}

function EvidenceTrace({ projectId, evidenceId }: { projectId: ID; evidenceId: ID }) {
  // TraceId needs the trace string; look it up through the store without subscribing to everything.
  const traceId = useEvidenceTrace(evidenceId);
  if (!traceId) return null;
  return <TraceId id={traceId} projectId={projectId} />;
}

function useEvidenceTrace(id: ID) {
  return useAppStore((s) => s.projects.flatMap((p) => p.evidence).find((e) => e.id === id)?.traceId);
}
