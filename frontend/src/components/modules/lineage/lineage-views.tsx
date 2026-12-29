"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  History,
  Sparkles,
  UsersRound,
} from "lucide-react";
import { ProvenanceBadge, provenanceOf } from "@/components/domain/provenance-badge";
import { RelativeTime } from "@/components/domain/relative-time";
import { TraceId } from "@/components/domain/trace-id";
import { UserChip } from "@/components/domain/user-chip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useMetaText } from "@/i18n/meta";
import { CONCEPT_STATUS, DECISION_OUTCOME, EVIDENCE_BASIS, LINEAGE_NODE, TRANSFORMATION_TYPE } from "@/lib/meta";
import { contributionMap, type LineageEdge, type LineageEdgeKind, type LineageNode, type LineageNodeKind } from "@/lib/store/derive";
import { useSession, useUsers } from "@/lib/store/hooks";
import type { DecisionOutcome, Project, TransformationType } from "@/lib/store/types";
import { cn } from "@/lib/utils";

const KIND_ORDER: LineageNodeKind[] = ["source", "element", "transformation", "concept", "decision", "evidence", "outcome", "contributor"];

const EDGE_KEY: Record<LineageEdgeKind, string> = {
  "extracted-from": "extractedFrom",
  "input-to": "inputTo",
  "remixed-from": "remixedFrom",
  produced: "produced",
  "branched-from": "branchedFrom",
  decided: "decided",
  considered: "considered",
  informed: "informed",
  about: "about",
  "resulted-in": "resultedIn",
  contributed: "contributed",
};

/* ------------------------------------------------------------------ */
/* List view — the accessible text equivalent of the graph             */
/* ------------------------------------------------------------------ */

export function LineageListView({
  nodes,
  edges,
  selectedId,
  onSelect,
  projectId,
}: {
  nodes: LineageNode[];
  edges: LineageEdge[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  projectId: string;
}) {
  const t = useTranslations("App.Lineage");
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const grouped = useMemo(() => {
    const m = new Map<LineageNodeKind, LineageNode[]>();
    for (const k of KIND_ORDER) {
      const list = nodes.filter((n) => n.kind === k);
      if (list.length) m.set(k, list);
    }
    return m;
  }, [nodes]);

  if (!nodes.length) return null;

  const edgeText = (e: LineageEdge) => `${t(`edgeLabels.${EDGE_KEY[e.kind]}`)}${e.stance ? ` (${t(`stances.${e.stance}`)})` : ""}`;

  return (
    <div className="space-y-6">
      <p className="text-small text-fg-secondary">
        {t("list.description")}
      </p>
      {[...grouped.entries()].map(([kind, list]) => {
        const meta = LINEAGE_NODE[kind];
        return (
          <section key={kind} aria-labelledby={`list-${kind}`} className="space-y-2">
            <h3 id={`list-${kind}`} className="flex items-center gap-2 text-h4 text-fg">
              <meta.icon className="size-4 text-brand" aria-hidden />
              {t(`list.groups.${kind}`)} <span className="text-caption font-normal text-fg-secondary tabular">({list.length})</span>
            </h3>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
              {list.map((n) => {
                const incoming = edges.filter((e) => e.target === n.id);
                const outgoing = edges.filter((e) => e.source === n.id);
                const rel = (e: LineageEdge, otherId: string) => {
                  const o = byId.get(otherId);
                  return o ? `${edgeText(e)} ${o.traceId ?? o.label}` : "";
                };
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(n.id)}
                      aria-pressed={selectedId === n.id}
                      className={cn(
                        "flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:flex-row sm:items-start sm:gap-4",
                        selectedId === n.id && "bg-selected",
                      )}
                    >
                      <span className="flex w-56 shrink-0 flex-wrap items-center gap-1.5">
                        {n.traceId ? <TraceId id={n.traceId} /> : null}
                        {n.origin === "ai" ? <Sparkles className="size-3.5 text-brand" aria-label="AI" /> : null}
                        {n.alternative ? <Badge tone="warning" size="sm">{t("alternative")}</Badge> : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-small font-semibold text-fg">{n.label}</span>
                        {n.subtitle ? <span className="block text-caption text-fg-secondary">{n.subtitle}</span> : null}
                        {incoming.length || outgoing.length ? (
                          <span className="mt-1 block text-caption text-fg-secondary">
                            {incoming.map((e) => rel(e, e.source)).filter(Boolean).map((t, i) => (
                              <span key={`in-${i}`} className="mr-2 inline-block">← {t}</span>
                            ))}
                            {outgoing.map((e) => rel(e, e.target)).filter(Boolean).map((t, i) => (
                              <span key={`out-${i}`} className="mr-2 inline-block">→ {t}</span>
                            ))}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <p className="text-caption text-fg-secondary">{t("list.footer")}</p>
      <span className="sr-only">{projectId}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Decision replay                                                     */
/* ------------------------------------------------------------------ */

interface ReplayStep {
  id: string;
  at: string;
  kind: "transformation" | "decision" | "outcome";
  traceId: string;
  title: string;
  summary: string;
  why: string;
  by: string;
  actor: "human" | "ai";
  inputs: { label: string; traceId?: string }[];
  outputs: { label: string; traceId?: string }[];
  outcome?: string;
  evidence: { traceId: string; title: string; basis: keyof typeof EVIDENCE_BASIS }[];
  nodeId: string;
  conceptId?: string;
}

export interface ReplayLabels {
  transformationSummary: (type: TransformationType, prompt?: string) => string;
  decisionSummary: (outcome: DecisionOutcome, subjectTitle?: string) => string;
  decisionOutcome: (outcome: DecisionOutcome, fallback: string) => string;
  outcomeRecorded: string;
}

export function buildReplay(project: Project, labels?: ReplayLabels): ReplayStep[] {
  const steps: ReplayStep[] = [];
  const cById = new Map(project.concepts.map((c) => [c.id, c]));
  for (const t of project.transformations) {
    const type = TRANSFORMATION_TYPE[t.type];
    steps.push({
      id: `tr-${t.id}`,
      at: t.createdAt,
      kind: "transformation",
      traceId: t.traceId,
      title: t.title,
      summary: labels ? labels.transformationSummary(t.type, t.prompt) : `${type.label} transformation${t.prompt ? ` — “${t.prompt}”` : ""}`,
      why: t.rationale,
      by: t.createdBy,
      actor: t.origin,
      inputs: [
        ...(t.inputConceptId ? [cById.get(t.inputConceptId)].filter(Boolean).map((c) => ({ label: c!.title, traceId: c!.traceId })) : []),
        ...t.inputElementIds.map((id) => project.elements.find((e) => e.id === id)).filter(Boolean).map((e) => ({ label: e!.name, traceId: e!.traceId })),
      ],
      outputs: t.outputConceptIds.map((id) => cById.get(id)).filter(Boolean).map((c) => ({ label: c!.title, traceId: c!.traceId })),
      evidence: [],
      nodeId: t.traceId,
    });
  }
  for (const d of project.decisions) {
    const outcome = DECISION_OUTCOME[d.outcome];
    const subject = d.subject.type === "concept" ? cById.get(d.subject.id) : undefined;
    steps.push({
      id: `dec-${d.id}`,
      at: d.decidedAt,
      kind: "decision",
      traceId: d.traceId,
      title: d.title,
      summary: labels ? labels.decisionSummary(d.outcome, subject?.title) : `${outcome.label}${subject ? `: ${subject.title}` : ""}`,
      why: d.rationale,
      by: d.decidedBy,
      actor: "human",
      inputs: d.alternativeIds.map((id) => cById.get(id)).filter(Boolean).map((c) => ({ label: c!.title, traceId: c!.traceId })),
      outputs: subject ? [{ label: subject.title, traceId: subject.traceId }] : [],
      outcome: labels ? labels.decisionOutcome(d.outcome, outcome.label) : outcome.label,
      evidence: d.evidenceIds
        .map((id) => project.evidence.find((e) => e.id === id))
        .filter(Boolean)
        .map((e) => ({ traceId: e!.traceId, title: e!.title, basis: e!.basis })),
      nodeId: d.traceId,
      conceptId: subject?.id,
    });
  }
  for (const o of project.outcomes) {
    const c = o.conceptId ? cById.get(o.conceptId) : undefined;
    steps.push({
      id: `out-${o.id}`,
      at: o.createdAt,
      kind: "outcome",
      traceId: o.traceId,
      title: o.title,
      summary: labels ? labels.outcomeRecorded : "Outcome recorded",
      why: o.description,
      by: o.createdBy,
      actor: "human",
      inputs: c ? [{ label: c.title, traceId: c.traceId }] : [],
      outputs: [],
      evidence: o.evidenceIds
        .map((id) => project.evidence.find((e) => e.id === id))
        .filter(Boolean)
        .map((e) => ({ traceId: e!.traceId, title: e!.title, basis: e!.basis })),
      nodeId: o.traceId,
      conceptId: c?.id,
    });
  }
  return steps.sort((a, b) => a.at.localeCompare(b.at) || a.traceId.localeCompare(b.traceId));
}

function TraceRef({ item, onSelect }: { item: { label: string; traceId?: string }; onSelect: (id: string) => void }) {
  if (!item.traceId) return <span className="text-small text-fg">{item.label}</span>;
  return (
    <button type="button" onClick={() => onSelect(item.traceId!)} className="inline-flex items-center gap-1.5 rounded-xs text-left text-small hover:underline focus-visible:outline-2 focus-visible:outline-ring">
      <TraceId id={item.traceId} />
      <span className="font-medium text-brand">{item.label}</span>
    </button>
  );
}

export function DecisionReplay({ project, onSelectNode }: { project: Project; onSelectNode: (nodeId: string) => void }) {
  const t = useTranslations("App.Lineage");
  const tPeople = useTranslations("App.Domain.people");
  const mt = useMetaText();
  const users = useUsers();
  const me = useSession();
  const steps = useMemo(
    () =>
      buildReplay(project, {
        transformationSummary: (type, prompt) => {
          const label = mt.label("transformationType", type, TRANSFORMATION_TYPE[type].label);
          return prompt ? t("replay.transformationSummaryPrompt", { type: label, prompt }) : t("replay.transformationSummary", { type: label });
        },
        decisionSummary: (outcome, subjectTitle) => {
          const label = mt.label("decisionOutcome", outcome, DECISION_OUTCOME[outcome].label);
          return subjectTitle ? `${label}: ${subjectTitle}` : label;
        },
        decisionOutcome: (outcome, fallback) => mt.label("decisionOutcome", outcome, fallback),
        outcomeRecorded: t("replay.outcomeRecorded"),
      }),
    // mt comes from the locale-scoped MetaLabels — t changes identity when the locale changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project, t],
  );
  // A replay starts at the beginning of the story; people step forward through it.
  const [index, setIndex] = useState(0);

  const alternatives = project.concepts.filter((c) => c.status === "parked" || c.status === "rejected" || c.review.status === "dismissed");
  const decisionFor = (conceptId: string) =>
    [...project.decisions].reverse().find((d) => d.subject.type === "concept" && (d.subject.id === conceptId || d.alternativeIds.includes(conceptId)));

  if (!steps.length) {
    return (
      <EmptyState
        icon={History}
        title={t("replay.emptyTitle")}
        description={t("replay.emptyDescription")}
      />
    );
  }

  const step = steps[Math.min(index, steps.length - 1)];
  const typeMeta =
    step.kind === "transformation"
      ? { label: t("replay.kinds.transformation"), tone: "lavender" as const, icon: TRANSFORMATION_TYPE[project.transformations.find((t) => t.traceId === step.traceId)?.type ?? "combine"].icon }
      : step.kind === "decision"
        ? { label: t("replay.kinds.decision"), tone: "peach" as const, icon: DECISION_OUTCOME[project.decisions.find((d) => d.traceId === step.traceId)?.outcome ?? "selected"].icon }
        : { label: t("replay.kinds.outcome"), tone: "success" as const, icon: LINEAGE_NODE.outcome.icon };
  const person = users[step.by];
  const whoName = step.by === me?.userId ? tPeople("you") : (person?.name ?? t("replay.teamMember"));

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-small text-fg-secondary tabular" aria-live="polite">
            {t("replay.stepBefore")}<span className="font-semibold text-fg">{Math.min(index + 1, steps.length)}</span>{t("replay.stepAfter", { total: steps.length })}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" leadingIcon={ChevronLeft} disabled={index === 0} onClick={() => setIndex((i) => Math.max(0, i - 1))}>
              {t("replay.previous")}
            </Button>
            <Button variant="secondary" size="sm" trailingIcon={ChevronRight} disabled={index >= steps.length - 1} onClick={() => setIndex((i) => Math.min(steps.length - 1, i + 1))}>
              {t("replay.next")}
            </Button>
          </div>
        </div>

        <div
          role="group"
          aria-label={t("replay.stepAria", { current: index + 1, total: steps.length })}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") { e.preventDefault(); setIndex((i) => Math.max(0, i - 1)); }
            if (e.key === "ArrowRight") { e.preventDefault(); setIndex((i) => Math.min(steps.length - 1, i + 1)); }
          }}
          className="rounded-lg border border-border bg-surface p-5 shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={typeMeta.tone} icon={typeMeta.icon}>{typeMeta.label}</Badge>
            <TraceId id={step.traceId} projectId={project.id} />
            <span className="text-caption text-fg-secondary">
              <RelativeTime date={step.at} />
            </span>
            {step.actor === "ai" ? (
              <ProvenanceBadge kind="ai-proposal" />
            ) : (
              <ProvenanceBadge kind="human" by={whoName} />
            )}
          </div>
          <h3 className="mt-3 text-h3 text-fg">{step.title}</h3>
          <p className="mt-1 text-small text-fg-secondary">{step.summary}</p>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-border bg-sunken p-3">
              <p className="mb-1.5 text-caption font-semibold text-fg-secondary">{step.kind === "decision" ? t("replay.optionsOnTable") : t("replay.builtFrom")}</p>
              {step.inputs.length ? (
                <ul className="space-y-1.5">
                  {step.inputs.map((i, n) => (
                    <li key={n}><TraceRef item={i} onSelect={onSelectNode} /></li>
                  ))}
                </ul>
              ) : (
                <p className="text-small text-fg-secondary">{t("replay.nothingRecorded")}</p>
              )}
            </div>
            <div className="rounded-md border border-border bg-sunken p-3">
              <p className="mb-1.5 text-caption font-semibold text-fg-secondary">{step.kind === "decision" ? t("replay.decidedOn") : t("replay.resultedIn")}</p>
              {step.outputs.length ? (
                <ul className="space-y-1.5">
                  {step.outputs.map((o, n) => (
                    <li key={n}><TraceRef item={o} onSelect={onSelectNode} /></li>
                  ))}
                </ul>
              ) : step.outcome ? (
                <p className="text-small font-semibold text-fg">{step.outcome}</p>
              ) : (
                <p className="text-small text-fg-secondary">{t("replay.nothingRecorded")}</p>
              )}
            </div>
          </div>

          <div className="mt-4">
            <p className="mb-1 text-caption font-semibold text-fg-secondary">{t("shared.why")}</p>
            <p className="max-w-[68ch] whitespace-pre-line text-body text-fg">{step.why}</p>
          </div>

          {step.evidence.length ? (
            <div className="mt-4">
              <p className="mb-1.5 text-caption font-semibold text-fg-secondary">{t("shared.evidenceCited")}</p>
              <ul className="space-y-1.5">
                {step.evidence.map((e) => {
                  const b = EVIDENCE_BASIS[e.basis];
                  return (
                    <li key={e.traceId} className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={() => onSelectNode(e.traceId)} className="text-left text-small text-brand hover:underline">
                        <TraceId id={e.traceId} /> <span className="text-fg">{e.title}</span>
                      </button>
                      <Badge tone={b.tone} size="sm" icon={b.icon}>{mt.label("provenance", e.basis, b.label)}</Badge>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {step.actor === "ai" ? (
            <p className="mt-4 text-caption text-fg-secondary">
              {t("replay.aiNote")}
            </p>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
            <Button size="sm" variant="secondary" onClick={() => onSelectNode(step.nodeId)}>
              {t("replay.showInGraph")}
            </Button>
            {step.conceptId ? (
              <Button asChild size="sm" variant="ghost">
                <Link href={`/projects/${project.id}/studio?concept=${step.conceptId}`}>{t("replay.openInStudio")}</Link>
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      <aside aria-label={t("replay.stepsAria")} className="min-w-0">
        <h3 className="mb-2 text-h4 text-fg">{t("replay.timeline")}</h3>
        <ol className="relative space-y-1 border-l border-border pl-4">
          {steps.map((s, i) => (
            <li key={s.id} className="relative">
              <span aria-hidden className={cn("absolute top-3 -left-[21px] size-2.5 rounded-full border-2 border-surface", i === index ? "bg-brand-solid" : "bg-border-control")} />
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-current={i === index ? "step" : undefined}
                className={cn(
                  "w-full rounded-sm px-2 py-1.5 text-left text-small hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring",
                  i === index && "bg-selected",
                )}
              >
                <span className="flex items-center gap-1.5">
                  <span className="font-mono text-caption text-fg-secondary">{s.traceId}</span>
                  <span className="truncate font-medium text-fg">{s.title}</span>
                </span>
                <span className="block text-caption text-fg-secondary">
                  {t(`replay.kindLower.${s.kind}`)} · <RelativeTime date={s.at} />
                </span>
              </button>
            </li>
          ))}
        </ol>

        <div className="mt-6 rounded-lg border border-border bg-sunken p-4">
          <h3 className="flex items-center gap-2 text-h4 text-fg">
            <GitBranch className="size-4 text-fg-secondary" aria-hidden />
            {t("replay.altHistoryTitle")}
          </h3>
          <p className="mt-1 text-caption text-fg-secondary">{t("replay.altHistoryDescription")}</p>
          {alternatives.length ? (
            <ul className="mt-3 space-y-3">
              {alternatives.map((c) => {
                const s = CONCEPT_STATUS[c.status];
                const d = decisionFor(c.id);
                const reviewer = c.review.reviewedBy ? users[c.review.reviewedBy] : undefined;
                return (
                  <li key={c.id} className="rounded-md border border-border bg-surface p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <TraceId id={c.traceId} projectId={project.id} />
                      <Badge tone={s.tone} size="sm" icon={s.icon}>{mt.label("conceptStatus", c.status, s.label)}</Badge>
                    </div>
                    <p className="mt-1 text-small font-semibold text-fg">{c.title}</p>
                    <p className="mt-1 text-caption text-fg-secondary">
                      {d ? (
                        <>{t("replay.setAsideBy")}<TraceId id={d.traceId} projectId={project.id} /> ({mt.label("decisionOutcome", d.outcome, DECISION_OUTCOME[d.outcome].label)})</>
                      ) : c.review.status === "dismissed" ? (
                        <>{t("replay.dismissedAi")}{reviewer ? t("replay.dismissedBy", { name: reviewer.id === me?.userId ? tPeople("youLower") : reviewer.name }) : ""}</>
                      ) : (
                        <>{t("replay.parkedWithoutDecision")}</>
                      )}
                    </p>
                    <Button asChild size="sm" variant="ghost" className="mt-1 -ml-2">
                      <Link href={`/projects/${project.id}/studio?concept=${c.id}`}>
                        {t("replay.revisitInStudio")} <ArrowRight aria-hidden />
                      </Link>
                    </Button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-2 text-small text-fg-secondary">{t("replay.noAlternatives")}</p>
          )}
        </div>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Human contribution map                                              */
/* ------------------------------------------------------------------ */

export function ContributionMap({ project }: { project: Project }) {
  const t = useTranslations("App.Lineage");
  const users = useUsers();
  const map = useMemo(() => contributionMap(project), [project]);
  const people = [...map.people.entries()].map(([id, row]) => ({ id, row, user: users[id] })).sort((a, b) => {
    const total = (r: typeof a.row) => r.references + r.elements + r.transformations + r.concepts + r.decisions + r.evidence + r.comments;
    return total(b.row) - total(a.row);
  });
  const ai = map.ai;
  const aiTotal = ai.insights + ai.references + ai.elements + ai.transformations + ai.concepts + ai.evidence;

  const cols: { key: keyof (typeof people)[number]["row"]; label: string }[] = [
    { key: "references", label: t("contributions.cols.references") },
    { key: "elements", label: t("contributions.cols.elements") },
    { key: "transformations", label: t("contributions.cols.transformations") },
    { key: "concepts", label: t("contributions.cols.concepts") },
    { key: "decisions", label: t("contributions.cols.decisions") },
    { key: "evidence", label: t("contributions.cols.evidence") },
    { key: "comments", label: t("contributions.cols.comments") },
  ];

  return (
    <div className="space-y-4">
      <p className="max-w-[68ch] text-small text-fg-secondary">
        {t("contributions.description")}
      </p>
      {people.length ? (
        <>
          <div className="hidden md:block">
            <TableContainer>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("contributions.person")}</TableHead>
                    {cols.map((c) => (
                      <TableHead key={c.key} className="text-right">{c.label}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {people.map(({ id, row, user }) => (
                    <TableRow key={id}>
                      <TableCell>
                        <UserChip userId={id} size="sm" />
                      </TableCell>
                      {cols.map((c) => (
                        <TableCell key={c.key} className="text-right tabular">
                          {row[c.key] ? row[c.key] : <span className="text-fg-secondary">—</span>}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 md:hidden">
            {people.map(({ id, row }) => (
              <li key={id} className="rounded-lg border border-border bg-surface p-3">
                <UserChip userId={id} size="sm" />
                <DescriptionList
                  className="mt-2"
                  layout="inline"
                  items={cols.filter((c) => row[c.key] > 0).map((c) => ({ term: c.label, description: <span className="tabular">{row[c.key]}</span> }))}
                />
                {cols.every((c) => row[c.key] === 0) ? <p className="mt-1 text-small text-fg-secondary">{t("contributions.noContributionsForPerson")}</p> : null}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyState icon={UsersRound} title={t("contributions.emptyTitle")} size="sm" description={t("contributions.emptyDescription")} />
      )}

      <section aria-labelledby="ai-contrib" className="rounded-lg border border-dashed border-border-ai bg-brand-subtle p-4">
        <h3 id="ai-contrib" className="flex items-center gap-2 text-h4 text-fg">
          <Sparkles className="size-4 text-brand" aria-hidden />
          {t("contributions.aiTitle")}
        </h3>
        <p className="mt-1 text-small text-fg-secondary">
          {aiTotal ? t("contributions.aiUsed") : t("contributions.aiUnused")}
        </p>
        {aiTotal ? (
          <ul className="mt-3 flex flex-wrap gap-2 text-small">
            {[
              { key: "insights", label: t("contributions.ai.insights"), n: ai.insights },
              { key: "references", label: t("contributions.ai.references"), n: ai.references },
              { key: "elements", label: t("contributions.ai.elements"), n: ai.elements },
              { key: "transformations", label: t("contributions.ai.transformations"), n: ai.transformations },
              { key: "concepts", label: t("contributions.ai.concepts"), n: ai.concepts },
              { key: "assumptions", label: t("contributions.ai.assumptions"), n: ai.evidence },
            ]
              .filter((row) => row.n > 0)
              .map(({ key, label, n }) => (
                <li key={key} className="rounded-sm border border-border bg-surface px-2.5 py-1">
                  <span className="font-semibold tabular text-fg">{n}</span> <span className="text-fg-secondary">{label}</span>
                </li>
              ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
