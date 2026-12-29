import type {
  Concept,
  EntityType,
  Evidence,
  ID,
  Project,
  ReviewStatus,
  UserProfile,
} from "./types";

/* ==================================================================== */
/* Evolution Track — stage progress derived from stored data            */
/* ==================================================================== */

export type StageKey =
  | "raw-idea"
  | "analysis"
  | "references"
  | "extraction"
  | "transformation"
  | "alternatives"
  | "decisions"
  | "testing"
  | "iteration"
  | "blueprint";

export interface StageInfo {
  key: StageKey;
  label: string;
  /** What has to exist in the project for this stage to count as done. */
  criterion: string;
  /** Key for the localized criterion in Domain.stageTrackExtra.criteria */
  criterionKey: StageKey;
  done: boolean;
  /** First stage that is not done. */
  current: boolean;
  /** Plain-language evidence for the status, e.g. "6 references". */
  detail: string;
  /** Key for the localized detail in Domain.stageTrackExtra.details */
  detailKey: "version" | "notWritten" | "insightsReviewed" | "noAnalysis" | "kept" | "elements" | "recorded" | "concepts" | "decisions" | "testsEvidence" | "evidenceDecisions" | "sections";
  /** Values for the detail message */
  detailParams: Record<string, string | number>;
  /** Workspace path segment where this stage happens. */
  segment: string;
}

export const STAGE_DEFINITIONS: { key: StageKey; label: string; criterion: string; segment: string }[] = [
  { key: "raw-idea", label: "Raw idea", criterion: "The idea is written down", segment: "idea" },
  { key: "analysis", label: "Idea analysis", criterion: "An analysis exists and at least one insight was reviewed", segment: "idea" },
  { key: "references", label: "Reference discovery", criterion: "At least one reference is kept", segment: "references" },
  { key: "extraction", label: "Element extraction", criterion: "At least one element is extracted and accepted", segment: "references" },
  { key: "transformation", label: "Creative transformation", criterion: "At least one transformation is recorded", segment: "studio" },
  { key: "alternatives", label: "Alternative exploration", criterion: "Two or more concepts are being explored", segment: "studio" },
  { key: "decisions", label: "Human decisions", criterion: "At least one decision is recorded with a rationale", segment: "lineage" },
  { key: "testing", label: "Real-world testing", criterion: "A test is running or measured/user evidence exists", segment: "testing" },
  { key: "iteration", label: "Evidence-based iteration", criterion: "A decision cites evidence", segment: "evaluation" },
  { key: "blueprint", label: "Innovation blueprint", criterion: "At least half of the blueprint sections have content", segment: "blueprint" },
];

const accepted = (status: ReviewStatus) => status === "accepted";

export function deriveStages(project: Project): StageInfo[] {
  const keptRefs = project.references.filter((r) => accepted(r.review.status)).length;
  const acceptedElements = project.elements.filter((e) => accepted(e.review.status)).length;
  const reviewedInsights = project.analyses.flatMap((a) => a.insights).filter((i) => i.review.status !== "proposed").length;
  const liveConcepts = project.concepts.filter((c) => c.status !== "rejected" && c.review.status !== "dismissed").length;
  const realEvidence = project.evidence.filter((e) => e.basis === "measured" || e.basis === "user-feedback").length;
  const activeTests = project.tests.filter((t) => t.status === "running" || t.status === "completed").length;
  const evidenceDecisions = project.decisions.filter((d) => d.evidenceIds.length > 0).length;
  const filledSections = project.blueprint.sections.filter((s) => s.content.trim()).length;

  type Status = Pick<StageInfo, "done" | "detail" | "detailKey" | "detailParams">;
  const status: Record<StageKey, Status> = {
    "raw-idea": {
      done: project.idea.rawIdea.trim().length > 0,
      detail: project.ideaVersions.length ? `Version ${project.ideaVersions.at(-1)?.version}` : "Not written yet",
      detailKey: project.ideaVersions.length ? "version" : "notWritten",
      detailParams: project.ideaVersions.length ? { n: project.ideaVersions.at(-1)?.version ?? 1 } : {},
    },
    analysis: {
      done: project.analyses.length > 0 && reviewedInsights > 0,
      detail: project.analyses.length ? `${reviewedInsights} insights reviewed` : "No analysis yet",
      detailKey: project.analyses.length ? "insightsReviewed" : "noAnalysis",
      detailParams: project.analyses.length ? { n: reviewedInsights } : {},
    },
    references: { done: keptRefs > 0, detail: `${keptRefs} kept`, detailKey: "kept", detailParams: { n: keptRefs } },
    extraction: { done: acceptedElements > 0, detail: `${acceptedElements} elements`, detailKey: "elements", detailParams: { n: acceptedElements } },
    transformation: { done: project.transformations.length > 0, detail: `${project.transformations.length} recorded`, detailKey: "recorded", detailParams: { n: project.transformations.length } },
    alternatives: { done: liveConcepts >= 2, detail: `${liveConcepts} concepts`, detailKey: "concepts", detailParams: { n: liveConcepts } },
    decisions: { done: project.decisions.length > 0, detail: `${project.decisions.length} decisions`, detailKey: "decisions", detailParams: { n: project.decisions.length } },
    testing: { done: activeTests > 0 || realEvidence > 0, detail: `${project.tests.length} tests · ${realEvidence} evidence`, detailKey: "testsEvidence", detailParams: { tests: project.tests.length, evidence: realEvidence } },
    iteration: { done: evidenceDecisions > 0, detail: `${evidenceDecisions} evidence-based decisions`, detailKey: "evidenceDecisions", detailParams: { n: evidenceDecisions } },
    blueprint: {
      done: filledSections >= Math.ceil(project.blueprint.sections.length / 2),
      detail: `${filledSections} of ${project.blueprint.sections.length} sections`,
      detailKey: "sections",
      detailParams: { filled: filledSections, total: project.blueprint.sections.length },
    },
  };

  let currentAssigned = false;
  return STAGE_DEFINITIONS.map((def) => {
    const s = status[def.key];
    const current = !s.done && !currentAssigned;
    if (current) currentAssigned = true;
    return { ...def, criterionKey: def.key, done: s.done, current, detail: s.detail, detailKey: s.detailKey, detailParams: s.detailParams };
  });
}

export function stageSummary(project: Project) {
  const stages = deriveStages(project);
  const done = stages.filter((s) => s.done).length;
  const current = stages.find((s) => s.current) ?? null;
  return { stages, done, total: stages.length, current };
}

/* ==================================================================== */
/* Review queue & gap detection — real checks over stored data          */
/* ==================================================================== */

export interface PendingReview {
  type: EntityType;
  id: ID;
  traceId?: string;
  /** English label (fallback). For evaluation and blueprint items the visible label is built from labelKey. */
  label: string;
  /** Key for generated labels that are not user content: "aiAssumptionOn" | "aiDraftFor". Absent = label is user content. */
  labelKey?: "aiAssumptionOn" | "aiDraftFor";
  /** Values for labelKey: { category } for aiAssumptionOn, { title } for aiDraftFor. */
  labelParams?: Record<string, string>;
  segment: string;
}

/** Every AI proposal still waiting for a person to accept or dismiss it. */
export function pendingReviews(project: Project): PendingReview[] {
  const out: PendingReview[] = [];
  for (const a of project.analyses)
    for (const i of a.insights)
      if (i.review.status === "proposed") out.push({ type: "insight", id: i.id, traceId: i.traceId, label: i.title, segment: "idea" });
  for (const r of project.references)
    if (r.review.status === "proposed") out.push({ type: "reference", id: r.id, traceId: r.traceId, label: r.title, segment: "references" });
  for (const e of project.elements)
    if (e.review.status === "proposed") out.push({ type: "element", id: e.id, traceId: e.traceId, label: e.name, segment: "references" });
  for (const c of project.concepts)
    if (c.review.status === "proposed") out.push({ type: "concept", id: c.id, traceId: c.traceId, label: c.title, segment: "studio" });
  for (const ev of project.evaluations)
    if (ev.review.status === "proposed")
      out.push({ type: "evaluation", id: ev.id, label: `AI assumption on ${ev.category}`, labelKey: "aiAssumptionOn", labelParams: { category: ev.category }, segment: "evaluation" });
  for (const r of project.risks)
    if (r.review.status === "proposed") out.push({ type: "risk", id: r.id, traceId: r.traceId, label: r.title, segment: "evaluation" });
  for (const s of project.blueprint.sections)
    if (s.aiDraft) out.push({ type: "blueprint", id: s.key, label: `AI draft for “${s.title}”`, labelKey: "aiDraftFor", labelParams: { title: s.title }, segment: "blueprint" });
  return out;
}

export type GapSeverity = "important" | "suggested";

export interface ProjectGap {
  id: string;
  severity: GapSeverity;
  title: string;
  detail: string;
  segment: string;
  /** i18n keys under Domain.gap; title/detail above are the English fallbacks. */
  titleKey: string;
  titleParams?: Record<string, string | number>;
  detailKey: string;
  detailParams?: Record<string, string | number>;
}

/** "Find missing information": deterministic checks, not AI guesses. */
export function findGaps(project: Project): ProjectGap[] {
  const gaps: ProjectGap[] = [];
  const idea = project.idea;
  const fieldLabels: [keyof typeof idea, string][] = [
    ["rawIdea", "initial idea"],
    ["problem", "problem"],
    ["targetUsers", "target users"],
    ["expectedOutcome", "expected outcome"],
    ["limitations", "limitations"],
  ];
  for (const [key, label] of fieldLabels) {
    if (!idea[key].trim()) {
      gaps.push({
        id: `idea-${key}`,
        severity: key === "rawIdea" || key === "problem" ? "important" : "suggested",
        title: `Describe the ${label}`,
        detail: `The ${label} field of the idea is empty.`,
        segment: "idea",
        titleKey: `field.${key}.title`,
        detailKey: `field.${key}.detail`,
      });
    }
  }
  const kept = project.references.filter((r) => r.review.status === "accepted");
  const noSource = kept.filter((r) => !r.source.url && !r.source.name && !r.source.author);
  if (noSource.length)
    gaps.push({
      id: "ref-source",
      severity: "important",
      title: `${noSource.length} reference${noSource.length === 1 ? " has" : "s have"} no source`,
      detail: `Add where ${noSource.map((r) => r.traceId).join(", ")} came from before relying on ${noSource.length === 1 ? "it" : "them"}.`,
      segment: "references",
      titleKey: noSource.length === 1 ? "refSource.titleOne" : "refSource.titleMany",
      titleParams: { count: noSource.length },
      detailKey: noSource.length === 1 ? "refSource.detailOne" : "refSource.detailMany",
      detailParams: { ids: noSource.map((r) => r.traceId).join(", ") },
    });
  const unknownReuse = kept.filter((r) => r.license.reuse === "unknown");
  if (unknownReuse.length)
    gaps.push({
      id: "ref-license",
      severity: "suggested",
      title: `Reuse permission unknown for ${unknownReuse.length} reference${unknownReuse.length === 1 ? "" : "s"}`,
      detail: "Check the license before reusing material — viewing a reference is not the same as permission to reuse it.",
      segment: "references",
      titleKey: unknownReuse.length === 1 ? "refLicense.titleOne" : "refLicense.titleMany",
      titleParams: { count: unknownReuse.length },
      detailKey: "refLicense.detail",
    });
  const selected = project.concepts.filter((c) => c.status === "selected");
  for (const c of selected) {
    const hasEvidence = project.evidence.some((e) => e.conceptIds.includes(c.id) && (e.basis === "measured" || e.basis === "user-feedback"));
    if (!hasEvidence)
      gaps.push({
        id: `concept-evidence-${c.id}`,
        severity: "important",
        title: `${c.traceId} is selected without real-world evidence`,
        detail: "Plan a test or add user feedback for the selected concept.",
        segment: "testing",
        titleKey: "conceptEvidence.title",
        titleParams: { traceId: c.traceId },
        detailKey: "conceptEvidence.detail",
      });
  }
  const completedNoEvidence = project.tests.filter((t) => t.status === "completed" && !project.evidence.some((e) => e.testId === t.id));
  for (const t of completedNoEvidence)
    gaps.push({
      id: `test-evidence-${t.id}`,
      severity: "important",
      title: `${t.traceId} is completed but has no evidence`,
      detail: "Record what the test showed — including results that did not support the hypothesis.",
      segment: "testing",
      titleKey: "testEvidence.title",
      titleParams: { traceId: t.traceId },
      detailKey: "testEvidence.detail",
    });
  const assumptionsOnly = project.evidence.filter((e) => e.basis === "ai-assumption" && e.stance === "challenges");
  if (assumptionsOnly.length)
    gaps.push({
      id: "ai-assumptions",
      severity: "suggested",
      title: `${assumptionsOnly.length} AI assumption${assumptionsOnly.length === 1 ? "" : "s"} not yet tested`,
      detail: "AI assumptions are not evidence. Test them or mark them as accepted risks.",
      segment: "evaluation",
      titleKey: assumptionsOnly.length === 1 ? "aiAssumptions.titleOne" : "aiAssumptions.titleMany",
      titleParams: { count: assumptionsOnly.length },
      detailKey: "aiAssumptions.detail",
    });
  const empty = project.blueprint.sections.filter((s) => !s.content.trim());
  if (empty.length)
    gaps.push({
      id: "blueprint-empty",
      severity: "suggested",
      title: `${empty.length} blueprint section${empty.length === 1 ? " is" : "s are"} empty`,
      detail: empty.map((s) => s.title).slice(0, 4).join(", ") + (empty.length > 4 ? "…" : ""),
      segment: "blueprint",
      titleKey: empty.length === 1 ? "blueprintEmpty.titleOne" : "blueprintEmpty.titleMany",
      titleParams: { count: empty.length },
      detailKey: "blueprintEmpty.detail",
      detailParams: { list: empty.map((s) => s.title).slice(0, 4).join(", ") + (empty.length > 4 ? "…" : "") },
    });
  return gaps;
}

export function projectCounts(project: Project) {
  return {
    references: project.references.filter((r) => r.review.status !== "dismissed").length,
    elements: project.elements.filter((e) => e.review.status !== "dismissed").length,
    transformations: project.transformations.length,
    concepts: project.concepts.filter((c) => c.status !== "rejected").length,
    decisions: project.decisions.length,
    tests: project.tests.length,
    evidence: project.evidence.length,
    risks: project.risks.filter((r) => r.review.status !== "dismissed").length,
    members: project.members.length,
    pending: pendingReviews(project).length,
  };
}

export function evidenceByBasis(evidence: Evidence[]) {
  return {
    measured: evidence.filter((e) => e.basis === "measured"),
    "user-feedback": evidence.filter((e) => e.basis === "user-feedback"),
    "ai-assumption": evidence.filter((e) => e.basis === "ai-assumption"),
    estimate: evidence.filter((e) => e.basis === "estimate"),
  };
}

/* ==================================================================== */
/* Creative Lineage graph — derived ONLY from stored relationships       */
/* ==================================================================== */

/**
 * The seven node types required by the brief, plus `concept`: concepts are
 * what transformations produce and what decisions act on, so alternative
 * branches cannot be shown without them.
 */
export type LineageNodeKind =
  | "source"
  | "element"
  | "transformation"
  | "concept"
  | "decision"
  | "evidence"
  | "outcome"
  | "contributor"
  | "evaluation"
  | "analysis";

export interface LineageNode {
  /** Stable node id = trace id when available (REF-01), else `user:<id>`. */
  id: string;
  kind: LineageNodeKind;
  entityId: ID;
  traceId?: string;
  label: string;
  subtitle?: string;
  origin: "human" | "ai";
  /** e.g. concept status, review status, evidence basis, decision outcome. */
  status?: string;
  /** Rejected/parked/dismissed items form the alternative paths. */
  alternative: boolean;
  createdAt?: string;
  /** User who created/decided it (for the contribution map). */
  by?: ID;
  isSample?: boolean;
}

export type LineageEdgeKind =
  | "extracted-from"
  | "input-to"
  | "remixed-from"
  | "produced"
  | "branched-from"
  | "decided"
  | "considered"
  | "informed"
  | "about"
  | "resulted-in"
  | "contributed";

export interface LineageEdge {
  id: string;
  source: string;
  target: string;
  kind: LineageEdgeKind;
  label: string;
  /** Evidence stance on "about" edges. */
  stance?: "supports" | "challenges" | "neutral";
}

export const EDGE_LABELS: Record<LineageEdgeKind, string> = {
  "extracted-from": "extracted into",
  "input-to": "input to",
  "remixed-from": "remixed in",
  produced: "produced",
  "branched-from": "branched into",
  decided: "decided by",
  considered: "considered in",
  informed: "informed",
  about: "evidence for",
  "resulted-in": "resulted in",
  contributed: "contributed",
};

export function buildLineage(
  project: Project,
  users: Record<ID, UserProfile>,
  options: { includeContributors?: boolean; includeAlternatives?: boolean } = {},
): { nodes: LineageNode[]; edges: LineageEdge[] } {
  const { includeContributors = false, includeAlternatives = true } = options;
  const nodes: LineageNode[] = [];
  const edges: LineageEdge[] = [];
  const nodeIdFor = new Map<ID, string>();

  const add = (node: LineageNode) => {
    if (!includeAlternatives && node.alternative) return;
    nodes.push(node);
    nodeIdFor.set(node.entityId, node.id);
  };
  const edge = (fromEntity: ID, toEntity: ID, kind: LineageEdgeKind, stance?: LineageEdge["stance"]) => {
    const source = nodeIdFor.get(fromEntity);
    const target = nodeIdFor.get(toEntity);
    if (!source || !target || source === target) return;
    const id = `${source}->${target}:${kind}`;
    if (edges.some((e) => e.id === id)) return;
    edges.push({ id, source, target, kind, label: EDGE_LABELS[kind], stance });
  };

  for (const r of project.references)
    add({
      id: r.traceId,
      kind: "source",
      entityId: r.id,
      traceId: r.traceId,
      label: r.title,
      subtitle: r.domain,
      origin: r.origin,
      status: r.review.status,
      alternative: r.review.status === "dismissed",
      createdAt: r.addedAt,
      by: r.addedBy,
      isSample: project.isSample,
    });
  for (const e of project.elements)
    add({
      id: e.traceId,
      kind: "element",
      entityId: e.id,
      traceId: e.traceId,
      label: e.name,
      subtitle: e.kind,
      origin: e.origin,
      status: e.review.status,
      alternative: e.review.status === "dismissed",
      createdAt: e.createdAt,
      by: e.createdBy,
      isSample: project.isSample,
    });
  for (const t of project.transformations)
    add({
      id: t.traceId,
      kind: "transformation",
      entityId: t.id,
      traceId: t.traceId,
      label: t.title,
      subtitle: t.type,
      origin: t.origin,
      alternative: false,
      createdAt: t.createdAt,
      by: t.createdBy,
      isSample: project.isSample,
    });
  for (const c of project.concepts)
    add({
      id: c.traceId,
      kind: "concept",
      entityId: c.id,
      traceId: c.traceId,
      label: c.title,
      subtitle: c.branch === "main" ? `v${c.version}` : `${c.branch} · v${c.version}`,
      origin: c.origin,
      status: c.status,
      alternative: isAlternative(c),
      createdAt: c.createdAt,
      by: c.createdBy,
      isSample: project.isSample,
    });
  for (const d of project.decisions)
    add({
      id: d.traceId,
      kind: "decision",
      entityId: d.id,
      traceId: d.traceId,
      label: d.title,
      subtitle: d.outcome,
      origin: "human",
      status: d.outcome,
      alternative: false,
      createdAt: d.decidedAt,
      by: d.decidedBy,
      isSample: project.isSample,
    });
  for (const ev of project.evidence)
    add({
      id: ev.traceId,
      kind: "evidence",
      entityId: ev.id,
      traceId: ev.traceId,
      label: ev.title,
      subtitle: ev.basis,
      origin: ev.origin,
      status: ev.basis,
      alternative: false,
      createdAt: ev.collectedAt,
      by: ev.collectedBy,
      isSample: project.isSample,
    });
  for (const o of project.outcomes)
    add({
      id: o.traceId,
      kind: "outcome",
      entityId: o.id,
      traceId: o.traceId,
      label: o.title,
      origin: "human",
      alternative: false,
      createdAt: o.createdAt,
      by: o.createdBy,
      isSample: project.isSample,
    });

  // Relationships — each comes from a stored field.
  for (const e of project.elements) edge(e.referenceId, e.id, "extracted-from");
  for (const t of project.transformations) {
    for (const el of t.inputElementIds) edge(el, t.id, "input-to");
    if (t.inputConceptId) edge(t.inputConceptId, t.id, "remixed-from");
    for (const out of t.outputConceptIds) edge(t.id, out, "produced");
  }
  for (const c of project.concepts) {
    if (!c.parentId) continue;
    const viaTransformation = project.transformations.some(
      (t) => t.inputConceptId === c.parentId && t.outputConceptIds.includes(c.id),
    );
    if (!viaTransformation) edge(c.parentId, c.id, "branched-from");
  }
  for (const d of project.decisions) {
    edge(d.subject.id, d.id, "decided");
    for (const alt of d.alternativeIds) edge(alt, d.id, "considered");
    for (const evId of d.evidenceIds) edge(evId, d.id, "informed");
  }
  for (const ev of project.evidence) for (const cId of ev.conceptIds) edge(ev.id, cId, "about", ev.stance);
  for (const o of project.outcomes) {
    if (o.decisionId) edge(o.decisionId, o.id, "resulted-in");
    else if (o.conceptId) edge(o.conceptId, o.id, "resulted-in");
  }

  if (includeContributors) {
    const contributorIds = new Set(nodes.map((n) => n.by).filter(Boolean) as ID[]);
    for (const uid of contributorIds) {
      const user = users[uid];
      const nodeId = `user:${uid}`;
      nodes.push({
        id: nodeId,
        kind: "contributor",
        entityId: uid,
        label: user?.name ?? "Unknown member",
        subtitle: user?.isSample ? "Sample persona" : undefined,
        origin: "human",
        alternative: false,
        isSample: user?.isSample,
      });
      nodeIdFor.set(uid, nodeId);
    }
    for (const n of [...nodes]) {
      if (n.kind === "contributor" || !n.by || n.origin === "ai") continue;
      if (n.kind === "decision" || n.kind === "transformation" || n.kind === "evidence" || n.kind === "source") {
        edges.push({ id: `user:${n.by}->${n.id}:contributed`, source: `user:${n.by}`, target: n.id, kind: "contributed", label: EDGE_LABELS.contributed });
      }
    }
  }

  return { nodes, edges };
}

function isAlternative(c: Concept) {
  return c.status === "rejected" || c.status === "parked" || c.review.status === "dismissed";
}

/** Contribution counts per person — the "Human Contribution Map". */
export function contributionMap(project: Project) {
  const map = new Map<ID, { references: number; elements: number; transformations: number; concepts: number; decisions: number; evidence: number; comments: number }>();
  const bump = (uid: ID | undefined, key: keyof NonNullable<ReturnType<typeof map.get>>) => {
    if (!uid) return;
    const row = map.get(uid) ?? { references: 0, elements: 0, transformations: 0, concepts: 0, decisions: 0, evidence: 0, comments: 0 };
    row[key] += 1;
    map.set(uid, row);
  };
  for (const r of project.references) if (r.origin === "human") bump(r.addedBy, "references");
  for (const e of project.elements) if (e.origin === "human") bump(e.createdBy, "elements");
  for (const t of project.transformations) if (t.origin === "human") bump(t.createdBy, "transformations");
  for (const c of project.concepts) if (c.origin === "human") bump(c.createdBy, "concepts");
  for (const d of project.decisions) bump(d.decidedBy, "decisions");
  for (const ev of project.evidence) if (ev.origin === "human") bump(ev.collectedBy, "evidence");
  for (const c of project.comments) bump(c.authorId, "comments");
  const ai = {
    insights: project.analyses.flatMap((a) => a.insights).length,
    references: project.references.filter((r) => r.origin === "ai").length,
    elements: project.elements.filter((e) => e.origin === "ai").length,
    transformations: project.transformations.filter((t) => t.origin === "ai").length,
    concepts: project.concepts.filter((c) => c.origin === "ai").length,
    evidence: project.evidence.filter((e) => e.origin === "ai").length,
  };
  return { people: map, ai };
}

/** Find any project entity by its trace id (e.g. "DEC-03"). */
export function findByTraceId(project: Project, traceId: string): { type: EntityType; id: ID } | null {
  const lists: [EntityType, { id: ID; traceId: string }[]][] = [
    ["reference", project.references],
    ["element", project.elements],
    ["transformation", project.transformations],
    ["concept", project.concepts],
    ["decision", project.decisions],
    ["test", project.tests],
    ["evidence", project.evidence],
    ["risk", project.risks],
    ["outcome", project.outcomes],
    ["insight", project.analyses.flatMap((a) => a.insights)],
  ];
  for (const [type, list] of lists) {
    const hit = list.find((x) => x.traceId === traceId);
    if (hit) return { type, id: hit.id };
  }
  return null;
}
