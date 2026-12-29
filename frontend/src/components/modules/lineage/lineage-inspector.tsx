"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { ArrowRight, ExternalLink, MessageSquarePlus, Send } from "lucide-react";
import { ProvenanceBadge, provenanceOf } from "@/components/domain/provenance-badge";
import { RelativeTime } from "@/components/domain/relative-time";
import { TraceId } from "@/components/domain/trace-id";
import { UserChip } from "@/components/domain/user-chip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DescriptionList } from "@/components/ui/description-list";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useMetaText } from "@/i18n/meta";
import { CONCEPT_STATUS, DECISION_OUTCOME, ELEMENT_KIND, EVIDENCE_BASIS, LINEAGE_NODE, PERMISSION_STATUS, REFERENCE_CATEGORY, TEST_METHOD, TRANSFORMATION_TYPE } from "@/lib/meta";
import { useCan, useSession, useUsers } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { Concept, Project, UserProfile } from "@/lib/store/types";
import type { LineageEdge, LineageEdgeKind, LineageNode } from "@/lib/store/derive";
import { cn } from "@/lib/utils";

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

/** Where each node kind lives in the workspace. */
export function moduleLink(projectId: string, node: LineageNode, label?: (kind: LineageNode["kind"]) => string): { href: string; label: string } | null {
  const text = (kind: LineageNode["kind"], fallback: string) => label?.(kind) ?? fallback;
  switch (node.kind) {
    case "source":
      return { href: `/projects/${projectId}/references?ref=${node.entityId}`, label: text("source", "Open in References") };
    case "element":
      return { href: `/projects/${projectId}/references?ref=${node.entityId}`, label: text("element", "Open in References") };
    case "transformation":
    case "concept":
      return { href: `/projects/${projectId}/studio?concept=${node.entityId}`, label: text(node.kind, "Open in Studio") };
    case "decision":
      return { href: `/projects/${projectId}/evaluation`, label: text("decision", "Open Evaluation") };
    case "evidence":
      return { href: `/projects/${projectId}/testing?evidence=${node.entityId}`, label: text("evidence", "Open in Testing & Evidence") };
    case "outcome":
      return { href: `/projects/${projectId}/blueprint`, label: text("outcome", "Open Blueprint") };
    case "contributor":
      return { href: `/projects/${projectId}/team`, label: text("contributor", "Open Team") };
    default:
      return null;
  }
}

function EvidenceDetails({ project, node }: { project: Project; node: LineageNode }) {
  const t = useTranslations("App.Lineage");
  const mt = useMetaText();
  const ev = project.evidence.find((e) => e.id === node.entityId);
  if (!ev) return null;
  const basis = EVIDENCE_BASIS[ev.basis];
  const test = ev.testId ? project.tests.find((t) => t.id === ev.testId) : undefined;
  const stanceTone = ev.stance === "supports" ? "success" : ev.stance === "challenges" ? "danger" : "neutral";
  const stanceLabel = ev.stance === "supports" ? t("evidence.stanceSupports") : ev.stance === "challenges" ? t("evidence.stanceChallenges") : t("evidence.stanceNeutral");
  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={basis.tone} icon={basis.icon} className={ev.basis === "ai-assumption" || ev.basis === "estimate" ? "border border-dashed border-border-ai" : undefined}>
          {mt.label("provenance", ev.basis, basis.label)}
        </Badge>
        <Badge tone={stanceTone}>{stanceLabel}</Badge>
      </div>
      {ev.basis === "ai-assumption" ? (
        <p className="text-caption text-fg-secondary">{t("evidence.aiAssumptionNote")}</p>
      ) : null}
      {ev.basis === "estimate" ? <p className="text-caption text-fg-secondary">{t("evidence.estimateNote")}</p> : null}
      <p className="whitespace-pre-line text-small text-fg">{ev.summary}</p>
      {ev.quote ? (
        <blockquote className="rounded-md border border-border bg-sunken p-3 text-small text-fg">
          <span className="mb-1 block text-caption font-semibold text-fg-secondary">{t("evidence.inTheirWords")}</span>“{ev.quote}”
        </blockquote>
      ) : null}
      {ev.metric ? (
        <p className="text-small text-fg">
          <span className="font-semibold tabular">
            {ev.metric.unit === "IDR" ? new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(ev.metric.value) : `${ev.metric.value}${ev.metric.unit ? ` ${ev.metric.unit}` : ""}`}
          </span>{" "}
          <span className="text-fg-secondary">
            {ev.metric.name}
            {ev.metric.sampleSize ? ` · n = ${ev.metric.sampleSize}` : ""}
          </span>
        </p>
      ) : null}
      {ev.sourceNote ? <p className="text-small text-fg-secondary">{t("source.label")}{ev.sourceNote}</p> : null}
      {test ? (
        <p className="text-small text-fg-secondary">
          {t("evidence.testPrefix")}<TraceId id={test.traceId} projectId={project.id} /> {test.title}
        </p>
      ) : null}
    </>
  );
}

function ConceptDetails({ project, concept, onSelectNode }: { project: Project; concept: Concept; onSelectNode: (id: string) => void }) {
  const t = useTranslations("App.Lineage");
  const mt = useMetaText();
  const status = CONCEPT_STATUS[concept.status];
  const ev = project.evidence.filter((e) => e.conceptIds.includes(concept.id));
  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={status.tone} icon={status.icon}>{mt.label("conceptStatus", concept.status, status.label)}</Badge>
        <span className="text-caption text-fg-secondary">{t("concept.branchVersion", { branch: concept.branch, version: concept.version })}</span>
      </div>
      <p className="text-small text-fg">{concept.summary}</p>
      {concept.attributes.length ? <DescriptionList layout="stacked" items={concept.attributes.map((a) => ({ term: a.label, description: a.value }))} /> : null}
      {ev.length ? (
        <div>
          <p className="mb-1 text-caption font-semibold text-fg-secondary">{t("concept.linkedEvidence", { count: ev.length })}</p>
          <ul className="space-y-1">
            {ev.map((e) => {
              const b = EVIDENCE_BASIS[e.basis];
              return (
                <li key={e.id}>
                  <button type="button" onClick={() => onSelectNode(e.traceId)} className="flex flex-wrap items-center gap-1.5 rounded-xs text-left text-small text-brand hover:underline">
                    <TraceId id={e.traceId} />
                    <span className="text-fg">{e.title}</span>
                    <Badge tone={b.tone} size="sm" icon={b.icon}>{mt.label("provenance", e.basis, b.label)}</Badge>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {concept.history.length ? (
        <div>
          <p className="mb-1 text-caption font-semibold text-fg-secondary">{t("concept.previousVersions")}</p>
          <ul className="space-y-1 text-small text-fg">
            {concept.history.map((h) => (
              <li key={h.version}>
                <span className="font-semibold tabular">v{h.version}</span> — {h.title}
                {h.note ? <span className="text-fg-secondary"> · {h.note}</span> : null}
                <span className="text-fg-secondary"> · <RelativeTime date={h.savedAt} /></span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}

function DecisionDetails({ project, node, onSelectNode }: { project: Project; node: LineageNode; onSelectNode: (id: string) => void }) {
  const t = useTranslations("App.Lineage");
  const mt = useMetaText();
  const d = project.decisions.find((x) => x.id === node.entityId);
  if (!d) return null;
  const outcome = DECISION_OUTCOME[d.outcome];
  const subject = d.subject.type === "concept" ? project.concepts.find((c) => c.id === d.subject.id) : undefined;
  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={outcome.tone} icon={outcome.icon}>{mt.label("decisionOutcome", d.outcome, outcome.label)}</Badge>
        {subject ? (
          <button type="button" onClick={() => onSelectNode(subject.traceId)} className="text-small text-brand hover:underline">
            {subject.traceId} {subject.title}
          </button>
        ) : null}
      </div>
      <div>
        <p className="mb-1 text-caption font-semibold text-fg-secondary">{t("shared.why")}</p>
        <p className="whitespace-pre-line text-small text-fg">{d.rationale}</p>
      </div>
      {d.alternativeIds.length ? (
        <div>
          <p className="mb-1 text-caption font-semibold text-fg-secondary">{t("decision.alternatives")}</p>
          <ul className="space-y-1">
            {d.alternativeIds.map((id) => {
              const c = project.concepts.find((x) => x.id === id);
              return c ? (
                <li key={id}>
                  <button type="button" onClick={() => onSelectNode(c.traceId)} className="text-small text-brand hover:underline">
                    {c.traceId} {c.title}
                  </button>
                </li>
              ) : null;
            })}
          </ul>
        </div>
      ) : null}
      {d.evidenceIds.length ? (
        <div>
          <p className="mb-1 text-caption font-semibold text-fg-secondary">{t("shared.evidenceCited")}</p>
          <ul className="space-y-1">
            {d.evidenceIds.map((id) => {
              const e = project.evidence.find((x) => x.id === id);
              return e ? (
                <li key={id}>
                  <button type="button" onClick={() => onSelectNode(e.traceId)} className="flex flex-wrap items-center gap-1.5 text-left text-small text-brand hover:underline">
                    <TraceId id={e.traceId} />
                    <span className="text-fg">{e.title}</span>
                    <Badge tone={EVIDENCE_BASIS[e.basis].tone} size="sm" icon={EVIDENCE_BASIS[e.basis].icon}>{mt.label("provenance", e.basis, EVIDENCE_BASIS[e.basis].label)}</Badge>
                  </button>
                </li>
              ) : null;
            })}
          </ul>
        </div>
      ) : null}
    </>
  );
}

function TransformationDetails({ project, node, onSelectNode }: { project: Project; node: LineageNode; onSelectNode: (id: string) => void }) {
  const t = useTranslations("App.Lineage");
  const mt = useMetaText();
  const tr = project.transformations.find((x) => x.id === node.entityId);
  if (!tr) return null;
  const type = TRANSFORMATION_TYPE[tr.type];
  return (
    <>
      <Badge tone={type.tone} icon={type.icon}>{mt.label("transformationType", tr.type, type.label)}</Badge>
      {tr.prompt ? (
        <div>
          <p className="mb-1 text-caption font-semibold text-fg-secondary">{t("transformation.question")}</p>
          <p className="text-small text-fg italic">“{tr.prompt}”</p>
        </div>
      ) : null}
      <div>
        <p className="mb-1 text-caption font-semibold text-fg-secondary">{t("transformation.why")}</p>
        <p className="whitespace-pre-line text-small text-fg">{tr.rationale}</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <p className="mb-1 text-caption font-semibold text-fg-secondary">{t("transformation.inputs")}</p>
          <ul className="space-y-1">
            {tr.inputElementIds.map((id) => {
              const e = project.elements.find((x) => x.id === id);
              return e ? (
                <li key={id}>
                  <button type="button" onClick={() => onSelectNode(e.traceId)} className="text-left text-small text-brand hover:underline">
                    <TraceId id={e.traceId} /> <span className="text-fg">{e.name}</span>
                  </button>
                </li>
              ) : null;
            })}
            {tr.inputConceptId
              ? (() => {
                  const c = project.concepts.find((x) => x.id === tr.inputConceptId);
                  return c ? (
                    <li>
                      <button type="button" onClick={() => onSelectNode(c.traceId)} className="text-left text-small text-brand hover:underline">
                        <TraceId id={c.traceId} /> <span className="text-fg">{c.title}</span>
                      </button>
                    </li>
                  ) : null;
                })()
              : null}
            {!tr.inputElementIds.length && !tr.inputConceptId ? <li className="text-small text-fg-secondary">{t("transformation.noneRecorded")}</li> : null}
          </ul>
        </div>
        <div>
          <p className="mb-1 text-caption font-semibold text-fg-secondary">{t("transformation.outputs")}</p>
          <ul className="space-y-1">
            {tr.outputConceptIds.map((id) => {
              const c = project.concepts.find((x) => x.id === id);
              return c ? (
                <li key={id}>
                  <button type="button" onClick={() => onSelectNode(c.traceId)} className="text-left text-small text-brand hover:underline">
                    <TraceId id={c.traceId} /> <span className="text-fg">{c.title}</span>
                  </button>
                </li>
              ) : null;
            })}
          </ul>
        </div>
      </div>
    </>
  );
}

export interface LineageInspectorProps {
  project: Project;
  node: LineageNode | null;
  edges: LineageEdge[];
  nodes: LineageNode[];
  users: Record<string, UserProfile>;
  onSelectNode: (nodeId: string) => void;
  onClose?: () => void;
}

/** Details for the selected node, built only from stored entity data and stored relationships. */
export function LineageInspector({ project, node, edges, nodes, users, onSelectNode, onClose }: LineageInspectorProps) {
  const t = useTranslations("App.Lineage");
  const tCommon = useTranslations("Common");
  const tPermission = useTranslations("App.Domain.permission");
  const tReference = useTranslations("App.Domain.reference");
  const tPeople = useTranslations("App.Domain.people");
  const mt = useMetaText();
  const session = useSession();
  const canComment = useCan(project.id, "comment");
  const addComment = useAppStore((s) => s.addComment);
  const [comment, setComment] = useState("");
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const entityId = node?.entityId;

  if (!node) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="text-h4 text-fg">{t("inspector.selectNodeTitle")}</p>
        <p className="max-w-[36ch] text-small text-fg-secondary">
          {t("inspector.selectNodeDescription")}
        </p>
      </div>
    );
  }

  const meta = LINEAGE_NODE[node.kind];
  const Icon = meta.icon;
  const incoming = edges.filter((e) => e.target === node.id);
  const outgoing = edges.filter((e) => e.source === node.id);
  const reviewer = node.by ? users[node.by] : undefined;
  const reviewerName = node.by === session?.userId ? tPeople("youLower") : reviewer?.name;
  // Only AI nodes carry a review state; human nodes are always accepted.
  const reviewStatus = node.origin === "ai" && (node.status === "proposed" || node.status === "dismissed") ? node.status : "accepted";
  const provenance = provenanceOf(node.origin, { status: reviewStatus });
  const link = moduleLink(project.id, node, (kind) => {
    if (kind === "source" || kind === "element") return t("links.references");
    if (kind === "transformation" || kind === "concept") return t("links.studio");
    if (kind === "decision") return t("links.evaluation");
    if (kind === "evidence") return t("links.testing");
    if (kind === "outcome") return t("links.blueprint");
    return t("links.team");
  });
  const comments = project.comments.filter((c) => c.entity.id === entityId);
  const commentTarget = node.kind === "concept" ? "concept" : node.kind === "decision" ? "decision" : node.kind === "evidence" ? "evidence" : node.kind === "source" ? "reference" : node.kind === "element" ? "element" : node.kind === "outcome" ? "outcome" : null;
  const edgeText = (e: LineageEdge) => {
    const text = t(`edgeLabels.${EDGE_KEY[e.kind]}`);
    return `${text}${e.stance ? ` (${t(`stances.${e.stance}`)})` : ""}`;
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div className="flex items-start gap-3">
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-md", meta.tone === "brand" ? "bg-brand-soft text-brand-soft-fg" : `bg-tint-${meta.tone === "neutral" || meta.tone === "outline" ? "sky" : meta.tone} text-tint-${meta.tone === "neutral" || meta.tone === "outline" ? "sky" : meta.tone}-fg`)}>
            <Icon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-caption font-semibold text-fg-secondary">{mt.label("lineageNode", node.kind, meta.label)}</p>
            <h3 className="text-h4 text-fg">{node.label}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {node.traceId ? <TraceId id={node.traceId} /> : null}
              {node.kind !== "contributor" ? <ProvenanceBadge kind={provenance} by={provenance === "ai-accepted" ? reviewerName : undefined} /> : null}
            </div>
          </div>
          {onClose ? (
            <Button size="sm" variant="ghost" onClick={onClose} className="xl:hidden">
              {tCommon("close")}
            </Button>
          ) : null}
        </div>

        <p className="text-caption text-fg-secondary">{mt.description("lineageNode", node.kind, meta.description)}</p>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-fg-secondary">
          {node.by ? <UserChip userId={node.by} size="xs" /> : null}
          {node.createdAt ? <RelativeTime date={node.createdAt} /> : null}
        </div>

        <div className="space-y-3 rounded-md border border-border bg-surface p-3">
          {node.kind === "source" && (() => {
            const r = project.references.find((x) => x.id === node.entityId);
            if (!r) return null;
            const cat = REFERENCE_CATEGORY[r.category];
            const view = PERMISSION_STATUS[r.license.viewing];
            const reuse = PERMISSION_STATUS[r.license.reuse];
            const src = [r.source.name, r.source.author, r.source.url].filter(Boolean).join(" · ");
            return (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone={cat.tone} icon={cat.icon}>{mt.label("referenceCategory", r.category, cat.label)}</Badge>
                  <span className="text-caption text-fg-secondary">{r.domain}</span>
                </div>
                <p className="text-small text-fg">{r.description}</p>
                <p className="text-small">
                  <span className="text-fg-secondary">{t("source.label")}</span>
                  <span className={src ? "text-fg" : "text-warning"}>{src || tReference("notProvided")}</span>
                </p>
                <p className="flex flex-wrap gap-1.5">
                  <Badge tone={view.tone} size="sm" icon={view.icon}>{tPermission("viewing", { value: mt.label("permissionStatus", r.license.viewing, view.label) })}</Badge>
                  <Badge tone={reuse.tone} size="sm" icon={reuse.icon}>{tPermission("reuse", { value: mt.label("permissionStatus", r.license.reuse, reuse.label) })}</Badge>
                </p>
                {r.review.status === "proposed" ? <p className="text-caption text-fg-secondary">{t("source.aiDirectionNote")}</p> : null}
              </>
            );
          })()}
          {node.kind === "element" && (() => {
            const e = project.elements.find((x) => x.id === node.entityId);
            if (!e) return null;
            const k = ELEMENT_KIND[e.kind];
            const ref = project.references.find((r) => r.id === e.referenceId);
            return (
              <>
                <Badge tone={k.tone} icon={k.icon}>{mt.label("elementKind", e.kind, k.label)}</Badge>
                <p className="text-small text-fg">{e.description}</p>
                {ref ? (
                  <p className="text-small text-fg-secondary">
                    {t("element.extractedFrom")}<TraceId id={ref.traceId} projectId={project.id} /> {ref.title}
                  </p>
                ) : null}
              </>
            );
          })()}
          {node.kind === "transformation" ? <TransformationDetails project={project} node={node} onSelectNode={onSelectNode} /> : null}
          {node.kind === "concept" && (() => {
            const c = project.concepts.find((x) => x.id === node.entityId);
            return c ? <ConceptDetails project={project} concept={c} onSelectNode={onSelectNode} /> : null;
          })()}
          {node.kind === "decision" ? <DecisionDetails project={project} node={node} onSelectNode={onSelectNode} /> : null}
          {node.kind === "evidence" ? <EvidenceDetails project={project} node={node} /> : null}
          {node.kind === "outcome" && (() => {
            const o = project.outcomes.find((x) => x.id === node.entityId);
            return o ? <p className="text-small text-fg">{o.description}</p> : null;
          })()}
          {node.kind === "contributor" && (
            <p className="text-small text-fg-secondary">
              {t("inspector.contributorNote")}
            </p>
          )}
        </div>

        <Separator />
        <section aria-label={t("relationships.title")} className="space-y-3">
          <h4 className="text-h4 text-fg">{t("relationships.title")}</h4>
          {!incoming.length && !outgoing.length ? <p className="text-small text-fg-secondary">{t("relationships.empty")}</p> : null}
          {incoming.length ? (
            <div>
              <p className="mb-1 text-caption font-semibold text-fg-secondary">{t("relationships.incoming")}</p>
              <ul className="space-y-1">
                {incoming.map((e) => {
                  const other = byId.get(e.source);
                  if (!other) return null;
                  return (
                    <li key={e.id}>
                      <button type="button" onClick={() => onSelectNode(other.id)} className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-small hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring">
                        <ArrowRight className="size-3.5 shrink-0 rotate-180 text-fg-secondary" aria-hidden />
                        <span className="shrink-0 text-fg-secondary">{edgeText(e)}:</span>
                        <span className="min-w-0 truncate font-medium text-brand">{other.traceId ?? other.label} {other.traceId ? other.label : ""}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          {outgoing.length ? (
            <div>
              <p className="mb-1 text-caption font-semibold text-fg-secondary">{t("relationships.outgoing")}</p>
              <ul className="space-y-1">
                {outgoing.map((e) => {
                  const other = byId.get(e.target);
                  if (!other) return null;
                  return (
                    <li key={e.id}>
                      <button type="button" onClick={() => onSelectNode(other.id)} className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-small hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring">
                        <ArrowRight className="size-3.5 shrink-0 text-fg-secondary" aria-hidden />
                        <span className="shrink-0 text-fg-secondary">{edgeText(e)}:</span>
                        <span className="min-w-0 truncate font-medium text-brand">{other.traceId ?? other.label} {other.traceId ? other.label : ""}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </section>

        {commentTarget ? (
          <section aria-label={t("comments.title")} className="space-y-2">
            <h4 className="flex items-center gap-2 text-h4 text-fg">
              {t("comments.title")} <span className="text-caption font-normal text-fg-secondary tabular">({comments.length})</span>
            </h4>
            {comments.length ? (
              <ul className="space-y-2">
                {comments.map((c) => (
                  <li key={c.id} className="rounded-md border border-border bg-surface p-2.5 text-small">
                    <div className="flex items-center gap-2 text-caption text-fg-secondary">
                      <UserChip userId={c.authorId} size="xs" />
                      <RelativeTime date={c.createdAt} />
                    </div>
                    <p className="mt-1 text-fg">{c.body}</p>
                  </li>
                ))}
              </ul>
            ) : null}
            {canComment ? (
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!comment.trim()) return;
                  addComment(project.id, { type: commentTarget, id: entityId! }, comment);
                  setComment("");
                  toast.success(t("comments.toastAdded"));
                }}
              >
                <label htmlFor="lineage-comment" className="sr-only">{t("comments.addLabel")}</label>
                <Textarea id="lineage-comment" value={comment} onChange={(e) => setComment(e.target.value)} autoResize minRows={2} maxRows={4} placeholder={t("comments.placeholder")} />
                <Button type="submit" size="sm" variant="secondary" leadingIcon={Send} disabled={!comment.trim()}>
                  {t("comments.add")}
                </Button>
              </form>
            ) : (
              <p className="flex items-center gap-1 text-caption text-fg-secondary"><MessageSquarePlus className="size-3.5" aria-hidden /> {t("comments.unavailable")}</p>
            )}
          </section>
        ) : null}
      </div>
      {link ? (
        <div className="shrink-0 border-t border-border bg-raised p-3">
          <Button asChild variant="secondary" size="sm" fullWidth>
            <Link href={link.href}>
              <ExternalLink aria-hidden />
              {link.label}
            </Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
