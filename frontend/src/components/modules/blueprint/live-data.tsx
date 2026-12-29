"use client";

import { useTranslations } from "next-intl";
import { AIProposal } from "@/components/domain/ai-proposal";
import { TraceId } from "@/components/domain/trace-id";
import { Badge } from "@/components/ui/badge";
import { useMetaText } from "@/i18n/meta";
import { EVIDENCE_BASIS, REFERENCE_CATEGORY, RISK_LEVEL, TEST_METHOD, TEST_STATUS, TRANSFORMATION_TYPE } from "@/lib/meta";
import type { Project, UserProfile } from "@/lib/store/types";
import { cn } from "@/lib/utils";
import { LIVE_SECTIONS, liveDataLines } from "./blueprint-data";

/** The stored project data behind a blueprint section, shown read-only so the document never drifts from facts. */
export function LiveDataBlock({ sectionKey, project, users, meId, className }: { sectionKey: string; project: Project; users: Record<string, UserProfile>; meId: string | undefined; className?: string }) {
  const t = useTranslations("App.Blueprint.live");
  if (!LIVE_SECTIONS.has(sectionKey)) return null;
  const lines = liveDataLines(sectionKey, project, users, meId);
  const empty = lines.length === 0;
  const title: Record<string, string> = {
    references: t("sections.references"),
    transformations: t("sections.transformations"),
    decisions: t("sections.decisions"),
    testing: t("sections.testing"),
    impact: t("sections.impact"),
    risks: t("sections.risks"),
  };

  return (
    <section aria-label={t("liveDataAria", { section: title[sectionKey] ?? sectionKey })} className={cn("rounded-md border border-border bg-sunken p-3", className)}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-caption font-semibold tracking-wide text-fg-secondary uppercase">{t("eyebrow")}</span>
        <span className="text-caption text-fg-secondary">{t("readOnlyNote")}</span>
      </div>
      {empty ? (
        <p className="text-small text-fg-secondary">{t("empty")}</p>
      ) : sectionKey === "references" ? (
        <ReferenceTable project={project} />
      ) : sectionKey === "transformations" ? (
        <TransformationTable project={project} />
      ) : sectionKey === "decisions" ? (
        <DecisionTable project={project} users={users} meId={meId} />
      ) : sectionKey === "testing" ? (
        <TestingTable project={project} />
      ) : sectionKey === "impact" ? (
        <ImpactTable project={project} />
      ) : (
        <RiskTable project={project} />
      )}
    </section>
  );
}

function Ref({ id, projectId }: { id: string; projectId: string }) {
  return <TraceId id={id} projectId={projectId} />;
}

function ReferenceTable({ project }: { project: Project }) {
  const mt = useMetaText();
  const t = useTranslations("App.Blueprint.live");
  const rows = project.references.filter((r) => r.review.status === "accepted");
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-small">
          <Ref id={r.traceId} projectId={project.id} />
          <span className="font-medium text-fg">{r.title}</span>
          <Badge tone={REFERENCE_CATEGORY[r.category].tone} size="sm">{mt.label("referenceCategory", r.category, REFERENCE_CATEGORY[r.category].label)}</Badge>
          <span className="text-fg-secondary">{t("reuse", { value: mt.label("permissionStatus", r.license.reuse, r.license.reuse) })}</span>
        </li>
      ))}
    </ul>
  );
}

function TransformationTable({ project }: { project: Project }) {
  const mt = useMetaText();
  return (
    <ul className="space-y-1.5">
      {project.transformations.map((t) => {
        const meta = TRANSFORMATION_TYPE[t.type];
        return (
          <li key={t.id} className="text-small">
            <span className="flex flex-wrap items-center gap-2">
              <Ref id={t.traceId} projectId={project.id} />
              <Badge tone={meta.tone} size="sm" icon={meta.icon}>{mt.label("transformationType", t.type, meta.label)}</Badge>
              <span className="font-medium text-fg">{t.title}</span>
            </span>
            <span className="mt-0.5 block text-fg-secondary">{t.rationale}</span>
          </li>
        );
      })}
    </ul>
  );
}

function DecisionTable({ project, users, meId }: { project: Project; users: Record<string, UserProfile>; meId: string | undefined }) {
  const t = useTranslations("App.Blueprint.live");
  const mt = useMetaText();
  const name = (id: string) => (id === meId ? t("you") : users[id]?.name ?? t("teamMember"));
  return (
    <ul className="space-y-2">
      {project.decisions.map((d) => (
        <li key={d.id} className="text-small">
          <span className="flex flex-wrap items-center gap-2">
            <Ref id={d.traceId} projectId={project.id} />
            <span className="font-medium text-fg">{d.title}</span>
            <Badge tone="neutral" size="sm">{mt.label("decisionOutcome", d.outcome, d.outcome.replace("-", " "))}</Badge>
            <span className="text-fg-secondary">{t("by", { name: name(d.decidedBy) })}</span>
          </span>
          <span className="mt-0.5 block text-fg-secondary">{d.rationale}</span>
        </li>
      ))}
    </ul>
  );
}

function TestingTable({ project }: { project: Project }) {
  const mt = useMetaText();
  const t = useTranslations("App.Blueprint.live");
  return (
    <ul className="space-y-2.5">
      {project.tests.map((test) => {
        const ev = project.evidence.filter((e) => e.testId === test.id);
        const m = TEST_METHOD[test.method];
        const s = TEST_STATUS[test.status];
        return (
          <li key={test.id} className="text-small">
            <span className="flex flex-wrap items-center gap-2">
              <Ref id={test.traceId} projectId={project.id} />
              <span className="font-medium text-fg">{test.title}</span>
              <Badge tone={m.tone} size="sm" icon={m.icon}>{mt.label("testMethod", test.method, m.label)}</Badge>
              <Badge tone={s.tone} size="sm" icon={s.icon}>{mt.label("testStatus", test.status, s.label)}</Badge>
            </span>
            <span className="mt-0.5 block text-fg-secondary">{t("hypothesis", { hypothesis: test.hypothesis })}</span>
            {ev.length ? (
              <ul className="mt-1 space-y-0.5">
                {ev.map((e) => {
                  const b = EVIDENCE_BASIS[e.basis];
                  return (
                    <li key={e.id} className="flex flex-wrap items-center gap-1.5 text-caption">
                      <Ref id={e.traceId} projectId={project.id} />
                      <span className="text-fg">{e.title}</span>
                      <Badge tone={b.tone} size="sm" icon={b.icon}>{mt.label("provenance", e.basis, b.label)}</Badge>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <span className="mt-0.5 block text-caption text-fg-secondary">{t("noEvidence")}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function EvidenceGroup({ title, list, empty, projectId }: { title: string; list: Project["evidence"]; empty: string; projectId: string }) {
  const mt = useMetaText();
  return (
    <div>
      <p className="mb-1 text-caption font-semibold text-fg-secondary">{title}</p>
      {list.length ? (
        <ul className="space-y-1">
          {list.map((e) => {
            const b = EVIDENCE_BASIS[e.basis];
            return (
              <li key={e.id} className="flex flex-wrap items-center gap-1.5 text-small">
                <Ref id={e.traceId} projectId={projectId} />
                <span className="text-fg">{e.title}</span>
                <Badge tone={b.tone} size="sm" icon={b.icon}>{mt.label("provenance", e.basis, b.label)}</Badge>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-small text-fg-secondary">{empty}</p>
      )}
    </div>
  );
}

function ImpactTable({ project }: { project: Project }) {
  const t = useTranslations("App.Blueprint.live");
  const measured = project.evidence.filter((e) => e.basis === "measured");
  const assumed = project.evidence.filter((e) => e.basis === "ai-assumption" || e.basis === "estimate");
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <EvidenceGroup title={t("measuredSoFar")} list={measured} empty={t("nothingMeasured")} projectId={project.id} />
      <EvidenceGroup title={t("assumedNotVerified")} list={assumed} empty={t("noAssumptions")} projectId={project.id} />
    </div>
  );
}

function RiskTable({ project }: { project: Project }) {
  const mt = useMetaText();
  const t = useTranslations("App.Blueprint.live");
  const risks = project.risks.filter((r) => r.review.status !== "dismissed");
  return (
    <ul className="space-y-1.5">
      {risks.map((r) => (
        <li key={r.id} className="text-small">
          <span className="flex flex-wrap items-center gap-2">
            <Ref id={r.traceId} projectId={project.id} />
            <span className="font-medium text-fg">{r.title}</span>
            <Badge tone={RISK_LEVEL[r.likelihood].tone} size="sm">{t("risk.likelihood", { level: mt.label("riskLevel", r.likelihood, RISK_LEVEL[r.likelihood].label) })}</Badge>
            <Badge tone={RISK_LEVEL[r.impact].tone} size="sm">{t("risk.impact", { level: mt.label("riskLevel", r.impact, RISK_LEVEL[r.impact].label) })}</Badge>
            <Badge tone="neutral" size="sm">{r.status === "mitigated" ? t("risk.status.mitigated") : r.status === "accepted" ? t("risk.status.accepted") : t("risk.status.open")}</Badge>
          </span>
          {r.mitigation ? <span className="mt-0.5 block text-fg-secondary">{t("risk.mitigation", { mitigation: r.mitigation })}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** AI draft waiting for review, rendered with Replace / Append / Dismiss. */
export function BlueprintAiDraft({ sectionTitle, draft, hasContent, readOnly, onAccept, onDismiss }: { sectionTitle: string; draft: { content: string; generatedAt: string }; hasContent: boolean; readOnly: boolean; onAccept: (mode: "replace" | "append") => void; onDismiss: () => void }) {
  const t = useTranslations("App.Blueprint.live");
  return (
    <AIProposal
      basis={t("draftBasis")}
      readOnly={readOnly}
      onDismiss={onDismiss}
      actions={
        <>
          <button
            type="button"
            className="rounded-sm border border-border-strong bg-surface px-3 py-1.5 text-small font-semibold text-fg hover:bg-hover disabled:opacity-50"
            disabled={readOnly}
            onClick={() => onAccept(hasContent ? "append" : "replace")}
          >
            {hasContent ? t("appendToMyText") : t("useAsSectionText")}
          </button>
          {hasContent ? (
            <button
              type="button"
              className="rounded-sm border border-border-strong bg-surface px-3 py-1.5 text-small font-semibold text-fg hover:bg-hover disabled:opacity-50"
              disabled={readOnly}
              onClick={() => onAccept("replace")}
            >
              {t("replaceMyText")}
            </button>
          ) : null}
        </>
      }
      headerExtra={<span className="text-caption text-fg-secondary">{t("forSection", { section: sectionTitle })}</span>}
    >
      <p className="max-h-56 overflow-y-auto whitespace-pre-line text-small text-fg">{draft.content}</p>
      {hasContent ? <p className="mt-2 text-caption text-fg-secondary">{t("applyNote")}</p> : null}
    </AIProposal>
  );
}

