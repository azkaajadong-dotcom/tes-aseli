/**
 * Pure helpers for the Innovation Studio and Concept Comparison pages.
 * Everything here derives from stored project data — no invented relationships.
 */

import type {
  Concept,
  ConceptStatus,
  EvaluationCategory,
  EvaluationEntry,
  Evidence,
  EvidenceBasis,
  ExtractedElement,
  ID,
  Project,
  Transformation,
  TransformationType,
  UserProfile,
} from "@/lib/store/types";

/* ------------------------------------------------------------------ */
/* Copy shown verbatim in the UI                                       */
/* ------------------------------------------------------------------ */

/** Caption required on every generated visual. */
export const PREVIEW_NOTE = "Conceptual preview — not a prototype.";

/** Focus options for the Remix engine. Labels mirror what the demo rule engine does. */
export const REMIX_FOCUS_OPTIONS = [
  { value: "cost", label: "Lower cost", description: "Replace costly parts with cheaper, locally available ones" },
  { value: "usability", label: "Easier to use", description: "Remove steps so a first-time user succeeds without help" },
  { value: "sustainability", label: "More sustainable", description: "Use parts that can be repaired, reused or composted" },
  { value: "novelty", label: "More novel", description: "Push the core mechanism into an unusual form" },
] as const;

export type RemixFocusValue = (typeof REMIX_FOCUS_OPTIONS)[number]["value"];

/** Industries offered by the Cross-industry bridge. Keys match the demo provider's practice table. */
export const CROSS_INDUSTRY_OPTIONS = [
  { value: "healthcare", label: "Healthcare" },
  { value: "aviation", label: "Aviation" },
  { value: "gaming", label: "Gaming" },
  { value: "logistics", label: "Logistics" },
  { value: "hospitality", label: "Hospitality" },
  { value: "agriculture", label: "Agriculture" },
  { value: "fashion", label: "Fashion" },
  { value: "automotive", label: "Automotive" },
  { value: "education", label: "Education" },
  { value: "architecture", label: "Architecture" },
  { value: "retail", label: "Retail" },
] as const;

export type CrossIndustryValue = (typeof CROSS_INDUSTRY_OPTIONS)[number]["value"];

/** Transformation types a person can record manually in the Combine tab. */
export const MANUAL_TRANSFORMATION_TYPES: TransformationType[] = ["combine", "adapt", "simplify", "invert", "scale"];

/** Example what-if questions. Each one maps to a different rule in the demo engine. */
export const WHAT_IF_EXAMPLES = [
  "What if it worked without water refills during the day?",
  "What if it had to be cheap enough for a student budget?",
  "What if one vendor had to carry it up three flights of stairs?",
];

/** Evidence bases, always shown separately and never summed into a score. */
export const BASIS_ORDER: EvidenceBasis[] = ["measured", "user-feedback", "ai-assumption", "estimate"];

/** Qualitative evaluation categories in their canonical order. */
export const EVALUATION_ORDER: EvaluationCategory[] = [
  "feasibility",
  "desirability",
  "viability",
  "impact",
  "sustainability",
  "ethics",
];

/* ------------------------------------------------------------------ */
/* Selection & filtering                                               */
/* ------------------------------------------------------------------ */

export type ConceptFilter = "all" | "proposed" | "exploring" | "selected" | "parked" | "rejected";

export const CONCEPT_FILTER_ORDER: ConceptFilter[] = ["proposed", "exploring", "selected", "parked", "rejected"];

/** "proposed" filters by review status ("Awaiting review"); the rest filter by concept status. */
export function matchesConceptFilter(concept: Concept, filter: ConceptFilter) {
  if (filter === "all") return true;
  if (filter === "proposed") return concept.review.status === "proposed";
  return concept.status === filter;
}

/** Rejected, parked or dismissed concepts are kept as alternative paths. */
export function isAlternativeConcept(concept: Concept) {
  return concept.status === "rejected" || concept.status === "parked" || concept.review.status === "dismissed";
}

const STATUS_ORDER: Record<ConceptStatus, number> = {
  selected: 0,
  exploring: 1,
  proposed: 2,
  parked: 3,
  rejected: 4,
};

/** Live concepts first (selected, exploring, proposed), then parked and rejected; newest first inside a group. */
export function sortConceptsForPicker(concepts: Concept[]): Concept[] {
  return [...concepts].sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.updatedAt.localeCompare(a.updatedAt),
  );
}

function latestById(concepts: Concept[]) {
  return [...concepts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.createdAt.localeCompare(a.createdAt));
}

/**
 * Default concept for the studio: the selected concept, else the latest exploring one,
 * else the most recently updated concept. Returns null when the project has none.
 */
export function defaultConceptId(project: Project): ID | null {
  const concepts = project.concepts;
  if (!concepts.length) return null;
  const selected = latestById(concepts.filter((c) => c.status === "selected"));
  if (selected[0]) return selected[0].id;
  const exploring = latestById(
    concepts.filter((c) => c.status === "exploring" && c.review.status !== "dismissed"),
  );
  if (exploring[0]) return exploring[0].id;
  return latestById(concepts)[0]?.id ?? null;
}

/** Walk the parent chain to the topmost ancestor (cycle-safe). */
export function rootConceptId(concept: Concept, byId: Map<ID, Concept>): ID {
  let current = concept;
  const seen = new Set<ID>();
  while (current.parentId && byId.has(current.parentId) && !seen.has(current.id)) {
    seen.add(current.id);
    current = byId.get(current.parentId) as Concept;
  }
  return current.id;
}

/**
 * Concepts related to the selected one, derived only from stored fields:
 * same family (shared root ancestor), same branch, produced by the same transformation,
 * or considered together in a recorded decision. The concept itself is excluded.
 */
export function relatedConcepts(project: Project, conceptId: ID): Concept[] {
  const byId = new Map(project.concepts.map((c) => [c.id, c]));
  const target = byId.get(conceptId);
  if (!target) return [];
  const root = rootConceptId(target, byId);
  const ids = new Set<ID>();

  for (const c of project.concepts) {
    if (c.id === conceptId) continue;
    const sameFamily = rootConceptId(c, byId) === root;
    const sameBranch = c.branch === target.branch;
    const sibling = Boolean(target.transformationId) && c.transformationId === target.transformationId;
    if (sameFamily || sameBranch || sibling) ids.add(c.id);
  }

  for (const decision of project.decisions) {
    if (decision.subject.type !== "concept") continue;
    if (decision.subject.id === conceptId) {
      for (const alt of decision.alternativeIds) if (alt !== conceptId && byId.has(alt)) ids.add(alt);
    } else if (decision.alternativeIds.includes(conceptId)) {
      if (decision.subject.id !== conceptId && byId.has(decision.subject.id)) ids.add(decision.subject.id);
      for (const alt of decision.alternativeIds) if (alt !== conceptId && byId.has(alt)) ids.add(alt);
    }
  }

  return sortConceptsForPicker([...ids].map((id) => byId.get(id)).filter((c): c is Concept => Boolean(c)));
}

/* ------------------------------------------------------------------ */
/* Elements, evidence, lineage                                         */
/* ------------------------------------------------------------------ */

/** Elements a person accepted — the only ones offered to transformations. */
export function acceptedElements(project: Project): ExtractedElement[] {
  return project.elements.filter((e) => e.review.status === "accepted");
}

/** Distinct branch names, "main" first then alphabetical. */
export function branchNames(concepts: Concept[]): string[] {
  const names = [...new Set(concepts.map((c) => c.branch))];
  return names.sort((a, b) => (a === "main" ? -1 : b === "main" ? 1 : a.localeCompare(b)));
}

export function evidenceForConcept(project: Project, conceptId: ID): Evidence[] {
  return project.evidence.filter((e) => e.conceptIds.includes(conceptId));
}

export function evidenceByBasis(evidence: Evidence[]): Record<EvidenceBasis, Evidence[]> {
  return {
    measured: evidence.filter((e) => e.basis === "measured"),
    "user-feedback": evidence.filter((e) => e.basis === "user-feedback"),
    "ai-assumption": evidence.filter((e) => e.basis === "ai-assumption"),
    estimate: evidence.filter((e) => e.basis === "estimate"),
  };
}

/** Count of linked evidence per basis. Bases are never combined into a total. */
export function evidenceCountsByBasis(project: Project, conceptId: ID): Record<EvidenceBasis, number> {
  const grouped = evidenceByBasis(evidenceForConcept(project, conceptId));
  return {
    measured: grouped.measured.length,
    "user-feedback": grouped["user-feedback"].length,
    "ai-assumption": grouped["ai-assumption"].length,
    estimate: grouped.estimate.length,
  };
}

/** Latest evaluation per category (by createdAt; ties keep the later entry in the list). */
export function latestEvaluations(project: Project, conceptId: ID): Record<EvaluationCategory, EvaluationEntry | undefined> {
  const result = {} as Record<EvaluationCategory, EvaluationEntry | undefined>;
  for (const category of EVALUATION_ORDER) {
    const entries = project.evaluations
      .filter((e) => e.conceptId === conceptId && e.category === category)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    result[category] = entries[0];
  }
  return result;
}

export function openRisksForConcept(project: Project, conceptId: ID) {
  return project.risks.filter((r) => r.conceptId === conceptId && r.status === "open");
}

export interface ConceptLineage {
  transformation?: Transformation;
  parent?: Concept;
  elements: ExtractedElement[];
}

/** The stored provenance of a concept: the transformation that produced it, its parent and input elements. */
export function conceptLineage(project: Project, concept: Concept): ConceptLineage {
  const transformation = concept.transformationId
    ? project.transformations.find((t) => t.id === concept.transformationId)
    : undefined;
  const parent = concept.parentId ? project.concepts.find((c) => c.id === concept.parentId) : undefined;
  const elements = (transformation?.inputElementIds ?? [])
    .map((id) => project.elements.find((e) => e.id === id))
    .filter((e): e is ExtractedElement => Boolean(e));
  return { transformation, parent, elements };
}

/* ------------------------------------------------------------------ */
/* People & permissions                                                */
/* ------------------------------------------------------------------ */

/** Display name for a reviewer: "you" for the current user, the person's name otherwise. */
export function reviewerName(
  users: Record<ID, UserProfile>,
  sessionUserId: ID | undefined,
  userId: ID | undefined,
): string | undefined {
  if (!userId) return undefined;
  if (userId === sessionUserId) return "you";
  return users[userId]?.name ?? "a teammate";
}

/** "a", "a and b", "a, b and c". */
export function joinWithAnd(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Plain-language list of what the current role cannot do in the studio. */
export function studioRestrictions(caps: { canCreate: boolean; canVote: boolean; canDecide: boolean }): string[] {
  const missing: string[] = [];
  if (!caps.canCreate) missing.push("edit, branch or transform concepts");
  if (!caps.canVote) missing.push("vote on concepts");
  if (!caps.canDecide) missing.push("record decisions");
  return missing;
}

/* ------------------------------------------------------------------ */
/* Compare                                                             */
/* ------------------------------------------------------------------ */

export const COMPARE_MIN = 2;
export const COMPARE_MAX = 4;

/** Union of attribute labels across the compared concepts, in order of first appearance. */
export function compareAttributeRows(concepts: Concept[]): { key: string; label: string; values: Record<ID, string | undefined> }[] {
  const rows: { key: string; label: string; values: Record<ID, string | undefined> }[] = [];
  const index = new Map<string, number>();
  for (const concept of concepts) {
    for (const attr of concept.attributes) {
      const label = attr.label.trim();
      if (!label) continue;
      const key = label.toLowerCase();
      let position = index.get(key);
      if (position === undefined) {
        position = rows.length;
        index.set(key, position);
        rows.push({ key, label, values: {} });
      }
      rows[position].values[concept.id] = attr.value;
    }
  }
  return rows;
}

/** Default pair for the comparison page when no `ids` parameter is in the URL. */
export function defaultCompareIds(project: Project): ID[] {
  const first = defaultConceptId(project);
  if (!first) return [];
  const ordered = sortConceptsForPicker(project.concepts.filter((c) => c.id !== first));
  const second = ordered[0];
  return second ? [first, second.id] : [first];
}

/* ------------------------------------------------------------------ */
/* Version history items for VersionHistory                            */
/* ------------------------------------------------------------------ */

/** Maps a concept's history + current version to newest-first VersionHistory items. */
export function conceptVersionItems(concept: Concept) {
  const items = concept.history.map((snap) => ({
    id: `snap-${snap.version}`,
    version: snap.version,
    label: snap.note,
    at: snap.savedAt,
    byUserId: snap.savedBy,
    current: false,
  }));
  items.push({
    id: "current",
    version: concept.version,
    label: "Current version",
    at: concept.updatedAt,
    byUserId: concept.createdBy,
    current: true,
  });
  return items.sort((a, b) => b.version - a.version);
}

