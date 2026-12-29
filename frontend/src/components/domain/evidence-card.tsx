"use client";

import { useTranslations } from "next-intl";
import { MessageSquareQuote, Pencil, Trash2 } from "lucide-react";
import { useMetaText } from "@/i18n/meta";
import { EVIDENCE_BASIS } from "@/lib/meta";
import { useCan, useSession, useUsers } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { Evidence, ID } from "@/lib/store/types";
import { cn } from "@/lib/utils";
import { ProvenanceBadge, provenanceOf } from "./provenance-badge";
import { RelativeTime } from "./relative-time";
import { TraceId } from "./trace-id";
import { UserChip } from "./user-chip";
import { Badge } from "@/components/ui/badge";
import { IconButton } from "@/components/ui/icon-button";

export interface EvidenceCardProps {
  evidence: Evidence;
  projectId: ID;
  /** Highlight when opened from a deep link (?evidence=). */
  highlighted?: boolean;
  onEdit?: () => void;
  onRemove?: () => void;
  onSelect?: () => void;
  variant?: "default" | "compact";
  className?: string;
}

function formatMetric(e: Evidence) {
  const m = e.metric;
  if (!m) return null;
  if (m.unit === "IDR") return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(m.value);
  return `${m.value}${m.unit ? ` ${m.unit}` : ""}`;
}

const STANCE = {
  supports: { key: "stanceSupports", tone: "success" as const },
  challenges: { key: "stanceChallenges", tone: "danger" as const },
  neutral: { key: "stanceNeutral", tone: "neutral" as const },
};

/**
 * Evidence card. The basis (measured / user feedback / AI assumption / estimate) is the
 * most prominent label and the four bases are never combined into a score.
 */
export function EvidenceCard({ evidence: e, projectId, highlighted, onEdit, onRemove, onSelect, variant = "default", className }: EvidenceCardProps) {
  const t = useTranslations("App.Domain.evidence");
  const tPeople = useTranslations("App.Domain.people");
  const mt = useMetaText();
  const project = useAppStore((s) => s.projects.find((p) => p.id === projectId));
  const users = useUsers();
  const me = useSession();
  const canManage = useCan(projectId, "add-evidence");
  const basis = EVIDENCE_BASIS[e.basis];
  const basisLabel = mt.label("provenance", e.basis, basis.label);
  const dashed = e.basis === "ai-assumption" || e.basis === "estimate";
  const stance = STANCE[e.stance];
  const test = e.testId ? project?.tests.find((t) => t.id === e.testId) : undefined;
  const concepts = e.conceptIds.map((id) => project?.concepts.find((c) => c.id === id)).filter(Boolean);
  const collector = e.collectedBy ? users[e.collectedBy] : undefined;
  const reviewer = e.origin === "ai" && collector ? (collector.id === me?.userId ? tPeople("youLower") : collector.name) : undefined;
  const metric = formatMetric(e);

  const body = (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={basis.tone} icon={basis.icon} className={dashed ? "border border-dashed border-border-ai" : undefined}>
          {basisLabel}
        </Badge>
        <Badge tone={stance.tone}>{t(stance.key)}</Badge>
        <TraceId id={e.traceId} projectId={projectId} className="ml-auto" />
      </div>
      <p className="mt-2 text-body font-semibold text-fg">{e.title}</p>
      {variant === "default" ? <p className="mt-1 whitespace-pre-line text-small text-fg-secondary">{e.summary}</p> : null}
      {e.quote ? (
        <blockquote className="mt-2 rounded-md border border-border bg-sunken p-3">
          <MessageSquareQuote className="mb-1 size-4 text-fg-secondary" aria-hidden />
          <p className="text-small text-fg">“{e.quote}”</p>
        </blockquote>
      ) : null}
      {metric ? (
        <p className="mt-2 text-body">
          <span className="font-semibold text-fg tabular">{metric}</span>{" "}
          <span className="text-small text-fg-secondary">
            — {e.metric!.name}
            {e.metric!.sampleSize ? ` · n = ${e.metric!.sampleSize}` : ""}
          </span>
        </p>
      ) : null}
      {e.basis === "ai-assumption" ? <p className="mt-2 text-caption text-fg-secondary">{t("aiReasoning")}</p> : null}
      {e.basis === "estimate" ? <p className="mt-2 text-caption text-fg-secondary">{t("unverifiedEstimate")}</p> : null}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-2 text-caption text-fg-secondary">
        {e.origin === "ai" ? (
          <ProvenanceBadge kind={provenanceOf(e.origin, { status: "accepted" })} by={reviewer} />
        ) : e.collectedBy ? (
          <UserChip userId={e.collectedBy} size="xs" />
        ) : null}
        <RelativeTime date={e.collectedAt} />
        {test ? (
          <span>
            {t("test")} <TraceId id={test.traceId} projectId={projectId} />
          </span>
        ) : null}
        {e.sourceNote ? <span>{t("source", { note: e.sourceNote })}</span> : null}
        {concepts.length ? (
          <span className="flex flex-wrap items-center gap-1">
            {t("about")}
            {concepts.map((c) => (
              <TraceId key={c!.id} id={c!.traceId} projectId={projectId} />
            ))}
          </span>
        ) : null}
      </div>
    </>
  );

  const actions =
    canManage && (onEdit || onRemove) ? (
      <div className="flex shrink-0 gap-0.5">
        {onEdit ? <IconButton label={t("edit", { id: e.traceId })} icon={Pencil} size="sm" onClick={onEdit} /> : null}
        {onRemove ? <IconButton label={t("remove", { id: e.traceId })} icon={Trash2} size="sm" onClick={onRemove} /> : null}
      </div>
    ) : null;

  const shell = cn(
    "rounded-lg border bg-surface p-4 shadow-xs",
    dashed && "border-dashed border-border-ai bg-brand-subtle",
    !dashed && "border-border",
    highlighted && "ring-2 ring-brand",
    className,
  );

  if (onSelect) {
    return (
      <article className={cn(shell, "flex items-start gap-2")}>
        <button type="button" onClick={onSelect} className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" aria-pressed={highlighted}>
          {body}
        </button>
        {actions}
      </article>
    );
  }
  return (
    <article className={cn(shell, "flex items-start gap-2")}>
      <div className="min-w-0 flex-1">{body}</div>
      {actions}
    </article>
  );
}
