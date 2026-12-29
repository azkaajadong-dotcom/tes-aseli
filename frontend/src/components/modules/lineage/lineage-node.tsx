"use client";

import { memo } from "react";
import { useTranslations } from "next-intl";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Sparkles } from "lucide-react";
import { CONCEPT_STATUS, DECISION_OUTCOME, EVIDENCE_BASIS, LINEAGE_NODE, TRANSFORMATION_TYPE, type Tone } from "@/lib/meta";
import { useMetaText } from "@/i18n/meta";
import type { LineageNode } from "@/lib/store/derive";
import { cn } from "@/lib/utils";
import type { LineageFlowNode } from "./layout";

/** Fixed tint classes per kind (kept literal so Tailwind sees them). */
const KIND_TINT: Record<LineageNode["kind"], string> = {
  source: "bg-tint-sky text-tint-sky-fg",
  element: "bg-tint-mint text-tint-mint-fg",
  transformation: "bg-tint-lavender text-tint-lavender-fg",
  concept: "bg-brand-soft text-brand-soft-fg",
  decision: "bg-tint-peach text-tint-peach-fg",
  evidence: "bg-tint-pink text-tint-pink-fg",
  outcome: "bg-tint-sky text-tint-sky-fg",
  contributor: "bg-sunken text-fg-secondary",
  evaluation: "bg-tint-peach text-tint-peach-fg",
  analysis: "bg-tint-lavender text-tint-lavender-fg",
};

/** Shape treatment differs by kind in addition to icon, label and tint. */
const KIND_RADIUS: Record<LineageNode["kind"], string> = {
  source: "rounded-sm",
  element: "rounded-xl",
  transformation: "rounded-md",
  concept: "rounded-lg",
  decision: "rounded-md",
  evidence: "rounded-lg",
  outcome: "rounded-full",
  contributor: "rounded-full",
  evaluation: "rounded-md",
  analysis: "rounded-md",
};

type StatusLine = { ns: "conceptStatus" | "decisionOutcome" | "provenance" | "transformationType"; key: string; label: string; tone: Tone };

function statusLine(node: LineageNode): StatusLine | null {
  if (node.kind === "concept" && node.status) {
    const s = CONCEPT_STATUS[node.status as keyof typeof CONCEPT_STATUS];
    return s ? { ns: "conceptStatus", key: node.status, label: s.label, tone: s.tone } : null;
  }
  if (node.kind === "decision" && node.status) {
    const s = DECISION_OUTCOME[node.status as keyof typeof DECISION_OUTCOME];
    return s ? { ns: "decisionOutcome", key: node.status, label: s.label, tone: s.tone } : null;
  }
  if (node.kind === "evidence" && node.status) {
    const s = EVIDENCE_BASIS[node.status as keyof typeof EVIDENCE_BASIS];
    return s ? { ns: "provenance", key: node.status, label: s.label, tone: s.tone } : null;
  }
  if (node.kind === "transformation" && node.subtitle) {
    const s = TRANSFORMATION_TYPE[node.subtitle as keyof typeof TRANSFORMATION_TYPE];
    return s ? { ns: "transformationType", key: node.subtitle, label: s.label, tone: s.tone } : null;
  }
  return null;
}

const STATUS_DOT: Record<Tone, string> = {
  neutral: "bg-fg-secondary",
  brand: "bg-brand",
  outline: "bg-border-control",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  info: "bg-info",
  sky: "bg-tint-sky-fg",
  lavender: "bg-tint-lavender-fg",
  mint: "bg-tint-mint-fg",
  peach: "bg-tint-peach-fg",
  pink: "bg-tint-pink-fg",
};

function LineageNodeCard({ data, selected }: NodeProps<LineageFlowNode>) {
  const t = useTranslations("App.Lineage");
  const mt = useMetaText();
  const node = data.node;
  const meta = LINEAGE_NODE[node.kind];
  const Icon = meta.icon;
  const status = statusLine(node);
  const statusLabel = status ? mt.label(status.ns, status.key, status.label) : null;
  const metaLabel = mt.label("lineageNode", node.kind, meta.label);
  const isAI = node.origin === "ai";
  const isContributor = node.kind === "contributor";

  if (isContributor) {
    return (
      <div
        className={cn(
          "flex items-center gap-2 border border-border bg-surface px-3 shadow-xs",
          "rounded-full",
          selected && "border-brand ring-2 ring-brand",
        )}
        style={{ width: 140, height: 44 }}
      >
        <Handle type="source" position={Position.Bottom} className="!size-1.5 !border-0 !bg-border-control !opacity-100" />
        <span className={cn("grid size-7 shrink-0 place-items-center rounded-full", KIND_TINT.contributor)}>
          <Icon className="size-3.5" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-caption font-semibold text-fg">{node.label}</span>
          <span className="block truncate text-[0.625rem] leading-none text-fg-secondary">{node.isSample ? t("node.sample") : metaLabel}</span>
        </span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex h-full w-full flex-col border bg-surface px-3 py-2 text-left shadow-xs transition-shadow",
        KIND_RADIUS[node.kind],
        isAI ? "border-dashed border-border-ai bg-brand-subtle" : "border-border",
        node.alternative && "border-dashed",
        selected && "border-brand ring-2 ring-brand",
      )}
      style={{ width: 228, minHeight: 84 }}
    >
      <Handle type="target" position={Position.Left} className="!size-1.5 !border-0 !bg-border-control !opacity-0" />
      <Handle type="source" position={Position.Right} className="!size-1.5 !border-0 !bg-border-control !opacity-0" />
      <div className="flex items-center gap-1.5">
        <span className={cn("grid size-5 shrink-0 place-items-center", KIND_RADIUS[node.kind], KIND_TINT[node.kind])}>
          <Icon className="size-3" aria-hidden />
        </span>
        <span className="text-[0.625rem] leading-none font-semibold tracking-wide text-fg-secondary uppercase">{metaLabel}</span>
        {isAI ? <Sparkles className="ml-auto size-3 shrink-0 text-brand" aria-hidden /> : null}
      </div>
      <p className="mt-1 line-clamp-2 text-small leading-tight font-semibold text-fg">{node.label}</p>
      <div className="mt-auto flex items-center gap-1.5 pt-1.5">
        {node.traceId ? <span className="font-mono text-[0.625rem] leading-none font-medium text-fg-secondary tabular">{node.traceId}</span> : null}
        {status ? (
          <span className="inline-flex min-w-0 items-center gap-1 text-[0.625rem] leading-none font-medium text-fg-secondary">
            <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", STATUS_DOT[status.tone])} />
            <span className="truncate">{statusLabel}</span>
          </span>
        ) : null}
        {node.alternative ? <span className="ml-auto shrink-0 rounded-xs bg-sunken px-1 text-[0.625rem] leading-4 font-medium text-fg-secondary">{t("alternative")}</span> : null}
      </div>
    </div>
  );
}

export const LineageNodeView = memo(LineageNodeCard);
