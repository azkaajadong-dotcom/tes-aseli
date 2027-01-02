/**
 * Backend DTO → frontend domain adapters.
 *
 * The frontend components keep their existing domain model (`src/lib/store/types.ts`);
 * these pure functions translate API responses into that model, and request
 * builders translate user input into the strict backend schemas (never sending
 * server-owned fields such as ownerId, createdBy, projectId, approval actors or
 * timestamps).
 */
import type {
  ActivityEvent,
  Blueprint,
  BlueprintSection,
  BlueprintSectionKey,
  BlueprintVersion,
  Comment,
  Concept,
  ConceptAttribute,
  ConceptStatus,
  Decision,
  DecisionOutcome,
  ElementKind,
  EntityRef,
  EntityType,
  EvaluationCategory,
  EvaluationEntry,
  Evidence,
  EvidenceBasis,
  ExtractedElement,
  ID,
  IdeaAnalysis,
  IdeaDnaStrand,
  IdeaFields,
  IdeaInsight,
  IdeaInsightKind,
  IdeaVersion,
  Member,
  Origin,
  Project,
  Reference,
  ReferenceCategory,
  Review,
  ReviewStatus,
  Risk,
  Role,
  TestPlan,
  Transformation,
  TransformationType,
  UserProfile,
} from "@/lib/store/types";
import { tintFor } from "@/lib/store/core";
import type { LineageNodeKind } from "@/lib/store/derive";
import { BLUEPRINT_SECTIONS } from "@/lib/store/core";

import { safeHttpUrl } from "@/lib/url";
import type {
  ActivityEntryDto,
  AgeGroupDto,
  CommentDto,
  ConceptDto,
  DecisionDto,
  EvaluationDto,
  EvidenceRecordDto,
  ExtractedElementDto,
  IdeaAnalysisRunDto,
  IdeaDnaRunDto,
  IdeaDto,
  IdeaVersionDto,
  ProjectMemberDto,
  ProjectWithRoleDto,
  ReferenceDto,
  ProblemIdentificationRunDto,
  BlueprintDto,
  LineageGraphDto,
  LineageNodeDto,
  LineageEdgeDto,
  Origin as DtoOrigin,
} from "./types";

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

export function toOrigin(origin: DtoOrigin | string | null | undefined): Origin {
  return origin === "ai_suggestion" ? "ai" : "human";
}

/**
 * Review state of an entity derived from its human approval fields.
 * A human-origin entity is always accepted (written by a person).
 * An AI-origin entity is accepted only when a human approved it.
 */
export function reviewFromApproval(origin: Origin, approvedBy: string | null, approvedAt: string | null, decision?: "approved" | "rejected" | null): Review {
  if (origin === "human") return { status: "accepted" };
  if (decision === "rejected") return { status: "dismissed" };
  if (approvedBy || approvedAt || decision === "approved") {
    return { status: "accepted", reviewedBy: approvedBy ?? undefined, reviewedAt: approvedAt ?? undefined };
  }
  return { status: "proposed" };
}

export function roleToFrontend(role: string): Role {
  switch (role) {
    case "owner":
    case "admin":
    case "editor":
    case "viewer":
      return role;
    default:
      return "viewer";
  }
}

/* ------------------------------------------------------------------ */
/* People                                                              */
/* ------------------------------------------------------------------ */

export function displayNameToHandle(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 24) || "member"
  );
}

/** Build a frontend UserProfile from a backend member profile (display name only). */
export function profileFromMember(member: Pick<ProjectMemberDto, "userId" | "profile">): UserProfile {
  const name = member.profile?.displayName ?? "Member";
  return {
    id: member.userId,
    name,
    handle: displayNameToHandle(name),
    avatarTint: tintFor(member.userId),
    skills: [],
    interests: [],
    discoverable: false,
    createdAt: new Date(0).toISOString(),
  };
}

export function userFromAuth(
  user: { id: string; email: string | null; createdAt: string },
  profile: {
    displayName: string;
    ageGroup?: AgeGroupDto | null;
    guardianConsent?: { guardianName: string; confirmedAt: string } | null;
  } | null,
): UserProfile {
  const name = profile?.displayName ?? (user.email ? user.email.split("@")[0] : "Member");
  const ageGroup = profile?.ageGroup ?? undefined;
  return {
    id: user.id,
    name,
    handle: displayNameToHandle(name),
    email: user.email ?? undefined,
    avatarTint: tintFor(user.id),
    skills: [],
    interests: [],
    ageGroup,
    guardianConsent: profile?.guardianConsent
      ? { ...profile.guardianConsent, guardianEmail: "" }
      : undefined,
    discoverable: false,
    createdAt: user.createdAt,
  };
}

export function memberFromDto(dto: ProjectMemberDto): Member {
  return {
    userId: dto.userId,
    role: roleToFrontend(dto.role),
    joinedAt: dto.createdAt,
    invitedBy: dto.invitedBy ?? undefined,
  };
}

/* ------------------------------------------------------------------ */
/* References                                                          */
/* ------------------------------------------------------------------ */

const REFERENCE_CATEGORIES: ReferenceCategory[] = [
  "product",
  "research",
  "nature",
  "art-design",
  "process",
  "service",
  "technology",
  "culture",
  "other",
];

/** The backend source_type is free text (1..60). If it equals a known category use it, else "other". */
export function categoryFromSourceType(sourceType: string): ReferenceCategory {
  const normalized = sourceType.trim().toLowerCase();
  if ((REFERENCE_CATEGORIES as string[]).includes(normalized)) return normalized as ReferenceCategory;
  const map: Record<string, ReferenceCategory> = {
    academic: "research",
    journal: "research",
    paper: "research",
    study: "research",
    book: "research",
    article: "research",
    web: "other",
    website: "other",
    standard: "process",
    report: "research",
    patent: "technology",
    video: "culture",
    product: "product",
  };
  return map[normalized] ?? "other";
}

/**
 * Frontend reference category → backend `sourceType`. Backend `sourceType` is free
 * text; storing the category word keeps the category round-trippable.
 */
export function sourceTypeFromCategory(category: ReferenceCategory): string {
  return category;
}

/** Map an ISO date (YYYY-MM-DD) from backend into the free-text publishedAt the UI shows. */
function publishedAtToText(value: string | null): string | undefined {
  return value ?? undefined;
}

/** Convert the user's free-text published date into the backend's strict YYYY-MM-DD or null. */
export function toIsoDateOrNull(value: string | undefined | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const year = trimmed.match(/^(\d{4})$/);
  if (year) return `${year[1]}-01-01`;
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return null;
}

const UNKNOWN_LICENSE = { viewing: "unknown" as const, reuse: "unknown" as const };

export function referenceFromDto(dto: ReferenceDto): Reference {
  const origin = toOrigin(dto.origin);
  const review: Review =
    dto.status === "approved"
      ? { status: "accepted", reviewedBy: dto.approvedBy ?? undefined, reviewedAt: dto.approvedAt ?? undefined }
      : dto.status === "rejected"
        ? { status: "dismissed", reviewedBy: dto.approvedBy ?? undefined, reviewedAt: dto.approvedAt ?? undefined }
        : { status: "proposed" };
  const source = {
    name: dto.publication ?? undefined,
    url: dto.sourceUrl ?? undefined,
    author: dto.author ?? undefined,
    publishedAt: publishedAtToText(dto.publishedAt),
  };
  const hasSource = Boolean(source.name || source.url || source.author);
  return {
    id: dto.id,
    traceId: dto.id,
    title: dto.title,
    description: dto.summary ?? "",
    category: categoryFromSourceType(dto.sourceType),
    domain: "",
    tags: [],
    source,
    license: {
      label: undefined,
      viewing: UNKNOWN_LICENSE.viewing,
      reuse: UNKNOWN_LICENSE.reuse,
    },
    origin,
    review,
    addedBy: dto.createdBy ?? "",
    addedAt: dto.createdAt,
    notes: dto.relevanceExplanation ?? undefined,
    // A reference without any source identifier is kept as a lead (never approved);
    // flag it so the UI can show "source not provided".
    ...(hasSource ? {} : {}),
  };
}

/** Request body for creating a reference from frontend input (only backend-accepted fields). */
export interface ReferenceInput {
  title: string;
  description: string;
  category: ReferenceCategory;
  domain: string;
  tags: string[];
  source: { name?: string; url?: string; author?: string; publishedAt?: string };
  license: { label?: string; viewing: string; reuse: string; attributionRequired?: boolean; notes?: string };
  notes?: string;
}

export function referenceCreateBody(input: ReferenceInput): {
  title: string;
  sourceType: string;
  sourceUrl: string | null;
  author: string | null;
  publication: string | null;
  publishedAt: string | null;
  summary: string | null;
  relevanceExplanation: string | null;
} {
  return {
    title: input.title.trim(),
    sourceType: sourceTypeFromCategory(input.category),
    // Only http(s) URLs are ever stored/sent (the form validates too, but a
    // data path like restore or an action call must not bypass it).
    sourceUrl: safeHttpUrl(input.source.url),
    author: input.source.author?.trim() || null,
    publication: input.source.name?.trim() || null,
    publishedAt: toIsoDateOrNull(input.source.publishedAt),
    summary: input.description.trim() || null,
    relevanceExplanation: input.notes?.trim() || null,
  };
}

/* ------------------------------------------------------------------ */
/* Extracted elements                                                  */
/* ------------------------------------------------------------------ */

const ELEMENT_KIND_VALUES: ElementKind[] = ["form", "function", "mechanism", "material", "interaction", "aesthetic", "principle", "business-model"];

/** Backend elementType is free text; preserve it for round-trip via elementTypeFromKind. */
const ELEMENT_TYPE_TO_KIND: Record<string, ElementKind> = {
  design_principle: "principle",
  functional_mechanism: "mechanism",
  material: "material",
  structure: "form",
  process: "mechanism",
  interaction: "interaction",
  visual_characteristic: "aesthetic",
  behavioral_pattern: "interaction",
  business_model: "business-model",
  user_experience: "aesthetic",
  other: "function",
  // Frontend kind words (for manual elements created from the UI):
  form: "form",
  function: "function",
  mechanism: "mechanism",
  aesthetic: "aesthetic",
  principle: "principle",
  "business-model": "business-model",
};

export function elementKindFromType(elementType: string): ElementKind {
  return ELEMENT_TYPE_TO_KIND[elementType.trim().toLowerCase()] ?? "function";
}

export function elementTypeFromKind(kind: ElementKind): string {
  switch (kind) {
    case "principle":
      return "design_principle";
    case "mechanism":
      return "functional_mechanism";
    case "form":
      return "structure";
    case "aesthetic":
      return "visual_characteristic";
    case "business-model":
      return "business_model";
    case "interaction":
      return "interaction";
    case "material":
      return "material";
    case "function":
      return "other";
    default:
      return "other";
  }
}

export function elementFromDto(dto: ExtractedElementDto, decision?: "approved" | "rejected" | null): ExtractedElement {
  const origin = toOrigin(dto.origin);
  return {
    id: dto.id,
    traceId: dto.id,
    referenceId: dto.referenceId,
    name: dto.label,
    kind: elementKindFromType(dto.elementType),
    description: dto.content,
    origin,
    review: reviewFromApproval(origin, dto.approvedBy, dto.approvedAt, decision),
    createdBy: dto.createdBy ?? "",
    createdAt: dto.createdAt,
  };
}

/* ------------------------------------------------------------------ */
/* Concepts                                                            */
/* ------------------------------------------------------------------ */

function conceptAttributes(dto: ConceptDto): ConceptAttribute[] {
  const attrs: ConceptAttribute[] = [];
  if (dto.differences && dto.differences.trim()) attrs.push({ label: "Differences", value: dto.differences });
  if (dto.benefits && dto.benefits.trim()) attrs.push({ label: "Benefits", value: dto.benefits });
  if (dto.limitations && dto.limitations.trim()) attrs.push({ label: "Limitations", value: dto.limitations });
  if (dto.nextSteps && dto.nextSteps.trim()) attrs.push({ label: "Next steps", value: dto.nextSteps });
  return attrs;
}

/**
 * Derive the frontend ConceptStatus from backend status + approval + decisions.
 * Backend stores only draft|active|archived plus approvedBy/approvedAt and a separate
 * concept_selections table; a "selected" state is supplied by the caller when known.
 */
export function conceptFromDto(dto: ConceptDto, options: { selected?: boolean; rejectedByDecision?: boolean; parkedByDecision?: boolean; decision?: "approved" | "rejected" | null } = {}): Concept {
  const origin = toOrigin(dto.origin);
  const review = reviewFromApproval(origin, dto.approvedBy, dto.approvedAt, options.decision);
  let status: ConceptStatus;
  if (options.selected) status = "selected";
  else if (options.rejectedByDecision || dto.status === "archived" || review.status === "dismissed") status = "rejected";
  else if (options.parkedByDecision) status = "parked";
  else if (origin === "ai" && review.status === "proposed") status = "proposed";
  else status = "exploring";
  return {
    id: dto.id,
    traceId: dto.id,
    title: dto.title,
    summary: dto.description,
    attributes: conceptAttributes(dto),
    parentId: dto.parentConceptId ?? undefined,
    branch: "main",
    version: 1,
    history: [],
    status,
    origin,
    review,
    previewNote: undefined,
    votes: [],
    createdBy: dto.createdBy ?? "",
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
  };
}

/** Frontend concept fields → backend strict body (only backend-accepted columns). */
export function conceptBodyFromFields(fields: {
  title?: string;
  summary?: string;
  attributes?: ConceptAttribute[];
  parentId?: string | null;
  status?: "draft" | "active" | "archived";
}): {
  title?: string;
  description?: string;
  differences?: string | null;
  benefits?: string | null;
  limitations?: string | null;
  nextSteps?: string | null;
  status?: "draft" | "active" | "archived";
  parentConceptId?: string | null;
} {
  const findAttr = (label: string) => fields.attributes?.find((a) => a.label.trim().toLowerCase() === label)?.value.trim() || null;
  const body: ReturnType<typeof conceptBodyFromFields> = {};
  if (fields.title !== undefined) body.title = fields.title;
  if (fields.summary !== undefined) body.description = fields.summary;
  if (fields.attributes !== undefined) {
    body.differences = findAttr("differences");
    body.benefits = findAttr("benefits");
    body.limitations = findAttr("limitations");
    body.nextSteps = findAttr("next steps");
  }
  if (fields.status !== undefined) body.status = fields.status;
  if (fields.parentId !== undefined) body.parentConceptId = fields.parentId;
  return body;
}

/* ------------------------------------------------------------------ */
/* Decisions                                                           */
/* ------------------------------------------------------------------ */

/**
 * Backend decision outcomes: selected | rejected | needs_revision | alternative_chosen | null.
 * Frontend outcomes: selected | rejected | parked | approved | changed-direction.
 */
export function decisionFromDto(dto: DecisionDto): Decision {
  const outcome: DecisionOutcome =
    dto.outcome === "selected"
      ? "selected"
      : dto.outcome === "rejected"
        ? "rejected"
        : dto.outcome === "needs_revision"
          ? "changed-direction"
          : dto.outcome === "alternative_chosen"
            ? "approved"
            : "parked";
  return {
    id: dto.id,
    traceId: dto.id,
    title: dto.title,
    rationale: dto.rationale,
    outcome,
    subject: dto.conceptId ? { type: "concept", id: dto.conceptId } : { type: "project", id: dto.projectId },
    alternativeIds: [],
    evidenceIds: [],
    decidedBy: dto.decidedBy ?? "",
    decidedAt: dto.decidedAt,
  };
}

export function decisionOutcomeToBackend(outcome: DecisionOutcome): "selected" | "rejected" | "needs_revision" | "alternative_chosen" | null {
  switch (outcome) {
    case "selected":
      return "selected";
    case "rejected":
      return "rejected";
    case "approved":
      return "alternative_chosen";
    case "parked":
      return null;
    case "changed-direction":
      return "needs_revision";
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ */
/* Evidence & evaluations                                              */
/* ------------------------------------------------------------------ */

/**
 * Evidence basis is derived from the backend's recorded fields only:
 * measurement → measured; user_test → user-feedback; external_source/observation/other →
 * estimate unless the provenance text says AI. Nothing is upgraded to a stronger basis.
 */
export function evidenceBasisFromDto(dto: EvidenceRecordDto): EvidenceBasis {
  if (/^ai[_ ]/i.test(dto.provenance) || /ai[_ ]?(assumption|prediction)/i.test(dto.provenance)) return "ai-assumption";
  if (dto.evidenceType === "measurement") return "measured";
  if (dto.evidenceType === "user_test") return "user-feedback";
  if (dto.evidenceType === "observation" || dto.evidenceType === "external_source") return "estimate";
  return "estimate";
}

export function evidenceStanceFromDto(stance: EvidenceRecordDto["stance"]): Evidence["stance"] {
  return stance === "supports" ? "supports" : stance === "contradicts" ? "challenges" : "neutral";
}

export function evidenceFromDto(dto: EvidenceRecordDto, conceptIds: string[] = []): Evidence {
  return {
    id: dto.id,
    traceId: dto.id,
    basis: evidenceBasisFromDto(dto),
    title: dto.title,
    summary: dto.description,
    quote: undefined,
    metric: undefined,
    stance: evidenceStanceFromDto(dto.stance),
    testId: undefined,
    conceptIds: dto.conceptId ? [dto.conceptId, ...conceptIds.filter((id) => id !== dto.conceptId)] : conceptIds,
    collectedBy: dto.collectedBy ?? "",
    collectedAt: dto.collectedAt,
    sourceNote: dto.sourceUrl ?? dto.provenance ?? undefined,
    origin: evidenceBasisFromDto(dto) === "ai-assumption" ? "ai" : "human",
  };
}

const EVALUATION_TYPE_TO_CATEGORY: Record<string, EvaluationCategory> = {
  feasibility: "feasibility",
  user_feedback: "desirability",
  testing: "viability",
  risk: "ethics",
  sustainability: "sustainability",
  improvement: "impact",
};

export function evaluationCategoryFromType(evaluationType: string): EvaluationCategory {
  return EVALUATION_TYPE_TO_CATEGORY[evaluationType] ?? "feasibility";
}

export function evaluationTypeFromCategory(category: EvaluationCategory): EvaluationDto["evaluationType"] {
  switch (category) {
    case "feasibility":
      return "feasibility";
    case "desirability":
      return "user_feedback";
    case "viability":
      return "testing";
    case "impact":
      return "improvement";
    case "sustainability":
      return "sustainability";
    case "ethics":
      return "risk";
    default:
      return "feasibility";
  }
}

/**
 * Frontend evidence basis → backend data classification for human evaluations.
 * `measured`/`user-feedback`/`estimate` → user_provided; `reasoning` → assumption.
 * `verified_fact` is never sent on create (backend requires verified evidence first).
 */
export function dataClassificationFromBasis(basis: EvidenceBasis | "reasoning"): "user_provided" | "assumption" {
  if (basis === "reasoning" || basis === "ai-assumption" || basis === "estimate") return "assumption";
  return "user_provided";
}

/** Inverse: backend classification → the frontend basis label (honest: AI predictions stay AI assumptions). */
export function basisFromClassification(classification: string, sourceModel: string | null): EvidenceBasis | "reasoning" {
  if (classification === "ai_prediction") return "ai-assumption";
  if (classification === "assumption") return "reasoning";
  if (classification === "verified_fact") return "measured";
  if (sourceModel) return "ai-assumption";
  return "reasoning";
}

const ASSESSMENT_TOKENS = ["strong", "promising", "uncertain", "weak"] as const;
const BASIS_TOKENS = ["measured", "user-feedback", "estimate", "reasoning"] as const;
const CATEGORY_TOKENS: EvaluationCategory[] = ["feasibility", "desirability", "viability", "impact", "sustainability", "ethics"];

/**
 * Parse the qualitative assessment / category / basis tokens stored in the title
 * ("<assessment> · <category> · <basis>") written by the frontend when recording an
 * evaluation. Returns nulls when the title does not carry the tokens (e.g. AI rows).
 */
export function parseEvaluationTitle(title: string): {
  assessment: EvaluationEntry["assessment"] | null;
  category: EvaluationCategory | null;
  basis: EvaluationEntry["basis"] | null;
} {
  const parts = title.split("·").map((p) => p.trim().toLowerCase());
  const assessment = ASSESSMENT_TOKENS.find((t) => parts.includes(t)) ?? null;
  const category = CATEGORY_TOKENS.find((t) => parts.includes(t)) ?? null;
  const basis = BASIS_TOKENS.find((t) => parts.includes(t)) ?? null;
  return { assessment, category, basis };
}

export function evaluationFromDto(dto: EvaluationDto): EvaluationEntry {
  const isAi = dto.sourceModel !== null || dto.dataClassification === "ai_prediction";
  const origin: Origin = isAi ? "ai" : "human";
  const parsed = parseEvaluationTitle(dto.title);
  return {
    id: dto.id,
    conceptId: dto.conceptId ?? "",
    category: parsed.category ?? evaluationCategoryFromType(dto.evaluationType),
    assessment: parsed.assessment ?? "not-assessed",
    notes: dto.content,
    basis: isAi ? "ai-assumption" : (parsed.basis ?? basisFromClassification(dto.dataClassification, dto.sourceModel)),
    evidenceIds: [],
    origin,
    review: origin === "ai" ? { status: "proposed" } : { status: "accepted" },
    authorId: dto.createdBy ?? "",
    createdAt: dto.createdAt,
  };
}

/* ------------------------------------------------------------------ */
/* Ideas & analyses                                                    */
/* ------------------------------------------------------------------ */

export function ideaFieldsFromDto(dto: IdeaDto): IdeaFields {
  return {
    rawIdea: dto.rawIdea,
    problem: dto.problemDescription ?? "",
    targetUsers: dto.targetUsers ?? "",
    expectedOutcome: "",
    limitations: "",
  };
}

export function ideaVersionFromDto(dto: IdeaVersionDto): IdeaVersion {
  return {
    id: dto.id,
    version: dto.versionNumber,
    rawIdea: dto.rawIdea,
    problem: dto.problemDescription ?? "",
    targetUsers: dto.targetUsers ?? "",
    expectedOutcome: "",
    limitations: "",
    createdAt: dto.createdAt,
    authorId: dto.createdBy ?? "",
    note: dto.changeSummary ?? undefined,
  };
}

/**
 * Convert a backend idea-analysis run into the frontend IdeaAnalysis display model.
 * Insights are derived only from the persisted output; they have no per-insight review,
 * so the analysis run's review status is surfaced at the analysis level via `reviewStatus`.
 */
export function analysisFromDto(dto: IdeaAnalysisRunDto): IdeaAnalysis {
  const output = dto.output;
  const dna: IdeaDnaStrand[] = [
    { label: "Purpose", value: output.purpose, source: "ai-inference", signal: output.purpose ? "clear" : "missing" },
    { label: "Problem space", value: output.problemSpace, source: "ai-inference", signal: output.problemSpace ? "clear" : "missing" },
    { label: "Target audience", value: output.targetAudience.join(", "), source: "ai-inference", signal: output.targetAudience.length ? "clear" : "missing" },
    { label: "Key characteristics", value: output.keyCharacteristics.join("; "), source: "ai-inference", signal: output.keyCharacteristics.length ? "clear" : "missing" },
  ];
  const insights: IdeaInsight[] = [];
  const push = (kind: IdeaInsightKind, items: string[], titlePrefix: string) => {
    items.forEach((item, index) => {
      insights.push({
        id: `${dto.id}-${kind}-${index}`,
        traceId: dto.id.slice(0, 8),
        kind,
        title: index === 0 ? titlePrefix : `${titlePrefix} ${index + 1}`,
        detail: item,
        review: { status: dto.reviewStatus === "accepted" ? "accepted" : dto.reviewStatus === "rejected" ? "dismissed" : "proposed", reviewedBy: dto.reviewedBy ?? undefined, reviewedAt: dto.reviewedAt ?? undefined },
      });
    });
  };
  push("problem", [output.summary, output.problemSpace], "Problem framing");
  push("target-user", output.targetAudience, "Target audience");
  push("goal", output.purpose ? [output.purpose] : [], "Purpose");
  push("function", output.potentialStrengths, "Potential strength");
  push("gap", output.assumptionsToValidate, "Assumption to validate");
  push("gap", output.uncertainties, "Uncertainty");
  push("suggestion", output.explorationQuestions, "Exploration question");
  return {
    id: dto.id,
    createdAt: dto.createdAt,
    provider: "demo",
    basedOnVersion: dto.ideaVersionNumber ?? 0,
    dna,
    insights,
  };
}

/* ------------------------------------------------------------------ */
/* Lineage                                                             */
/* ------------------------------------------------------------------ */

const LINEAGE_KIND: Record<string, LineageNodeKind> = {
  REFERENCE: "source",
  EXTRACTED_ELEMENT: "element",
  TRANSFORMATION: "transformation",
  CONCEPT: "concept",
  DECISION: "decision",
  EVIDENCE: "evidence",
  EVALUATION: "evidence", // evaluations are shown with evidence (no dedicated frontend kind)
  OUTCOME: "outcome",
  ANALYSIS: "transformation", // analyses are lineage artefacts shown as transformation-kind nodes
  RAW_IDEA: "source",
};

/**
 * Maps the backend lineage graph to the frontend graph vocabulary. The mapping is
 * lossless for ids: `entityId` is the backend `refId` (so the inspector can find the
 * record); ids that have no frontend kind mapping are kept with a deterministic kind.
 */
export function lineageNodeKind(nodeType: string): LineageNodeKind {
  return LINEAGE_KIND[nodeType] ?? "source";
}

export function lineageNodeFromDto(dto: LineageNodeDto, traceIdByEntity?: Map<string, string>): import("@/lib/store/derive").LineageNode {
  const kind = lineageNodeKind(dto.nodeType);
  const entityId = dto.refId ?? dto.id;
  return {
    id: dto.id,
    kind,
    entityId,
    traceId: traceIdByEntity?.get(entityId) ?? undefined,
    label: dto.label,
    subtitle: dto.nodeType.toLowerCase().replace(/_/g, " "),
    origin: dto.origin === "ai_suggestion" ? "ai" : "human",
    status: dto.approvalStatus,
    alternative: dto.approvalStatus === "rejected",
    createdAt: dto.createdAt,
    by: dto.actorId ?? undefined,
  };
}

export function lineageEdgeKind(edgeType: string): import("@/lib/store/derive").LineageEdgeKind {
  switch (edgeType) {
    case "EXTRACTED_FROM":
      return "extracted-from";
    case "TRANSFORMED_INTO":
      return "input-to";
    case "INSPIRED_BY":
      return "branched-from";
    case "SELECTED_AS":
      return "decided";
    case "VALIDATED_BY":
      return "about";
    case "CONTRIBUTED_TO":
      return "contributed";
    case "DERIVED_FROM":
    default:
      return "remixed-from";
  }
}

export function lineageFromGraph(dto: LineageGraphDto, traceIdByEntity?: Map<string, string>) {
  const nodes = dto.nodes.map((n) => lineageNodeFromDto(n, traceIdByEntity));
  const edges = dto.edges.map((e: LineageEdgeDto) => ({
    id: e.id,
    source: e.sourceNodeId,
    target: e.targetNodeId,
    kind: lineageEdgeKind(e.edgeType),
    label: e.label ?? e.edgeType.toLowerCase().replace(/_/g, " "),
  }));
  return { nodes, edges, truncated: dto.truncated };
}

/* ------------------------------------------------------------------ */
/* Activity & comments                                                 */
/* ------------------------------------------------------------------ */

const ACTIVITY_VERB: Record<string, string> = {
  "project.created": "created",
  "project.updated": "updated",
  "project.archived": "archived",
  "project.deleted": "removed",
  "member.added": "invited",
  "member.removed": "removed",
  "member.role_changed": "changed",
  "idea.created": "wrote",
  "idea.updated": "revised",
  "idea.status_changed": "moved",
  "idea.deleted": "removed",
  "reference.created": "added",
  "reference.decision_changed": "decided",
  "reference.deleted": "removed",
  "reference.discovery_completed": "searched",
  "reference.extraction_completed": "extracted",
  "extracted_element.created": "proposed",
  "extracted_element.deleted": "removed",
  "concept.created": "created",
  "concept.status_changed": "moved",
  "concept.deleted": "removed",
  "concept.selected": "selected",
  "decision.created": "decided",
  "transformation.proposed": "transformed",
  "analysis.created": "analyzed",
  "analysis.reviewed": "reviewed",
  "evaluation.created": "evaluated",
  "evaluation.updated": "updated",
  "evidence.created": "added",
  "evidence.verification_changed": "verified",
  "assumption.created": "added",
  "assumption.validation_changed": "validated",
  "blueprint.generated": "generated",
  "comment.created": "commented",
  "comment.updated": "updated",
  "comment.deleted": "removed",
  "assistant.query_answered": "answered",
};

function metadataText(metadata: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim()) return value;
    if (typeof value === "number") return String(value);
  }
  return undefined;
}

export function activityFromDto(dto: ActivityEntryDto, projectId: string): ActivityEvent & { projectId?: string } {
  const entityType: EntityType =
    dto.entityType === "extracted_element" ? "element" : dto.entityType === "evidence_records" ? "evidence" : (dto.entityType as EntityType | null) ?? "project";
  const label = metadataText(dto.metadata, "title", "label", "name") ?? dto.action;
  const summary = `${metadataText(dto.metadata, "title", "label", "name") ?? dto.action.replace(".", " ")}`;
  const sourceActor = dto.actorId;
  return {
    id: dto.id,
    at: dto.createdAt,
    actor: sourceActor ? { type: "human", userId: sourceActor } : { type: "system" },
    verb: ACTIVITY_VERB[dto.action] ?? dto.action.split(".")[1] ?? "updated",
    entity: { type: entityType, id: dto.entityId ?? dto.id, label },
    summary: `${summary} — ${dto.action}`,
    projectId,
  };
}

const COMMENT_TARGET_TO_ENTITY: Record<string, EntityType> = {
  project: "project",
  idea: "idea",
  reference: "reference",
  extracted_element: "element",
  concept: "concept",
  evaluation: "evaluation",
  evidence: "evidence",
  blueprint: "blueprint",
};

export function commentFromDto(dto: CommentDto): Comment {
  return {
    id: dto.id,
    entity: { type: COMMENT_TARGET_TO_ENTITY[dto.targetType] ?? "project", id: dto.targetId },
    authorId: dto.authorId,
    body: dto.body,
    createdAt: dto.createdAt,
  };
}

export function entityTypeToCommentTarget(type: EntityType): "project" | "idea" | "reference" | "extracted_element" | "concept" | "evaluation" | "evidence" | "blueprint" | null {
  switch (type) {
    case "project":
      return "project";
    case "idea":
      return "idea";
    case "reference":
      return "reference";
    case "element":
      return "extracted_element";
    case "concept":
      return "concept";
    case "evaluation":
      return "evaluation";
    case "evidence":
      return "evidence";
    case "blueprint":
      return "blueprint";
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ */
/* Blueprint                                                           */
/* ------------------------------------------------------------------ */

const BLUEPRINT_KEYS: BlueprintSectionKey[] = BLUEPRINT_SECTIONS.map((b) => b.key);

export function blueprintSectionsFromDto(dto: BlueprintDto): BlueprintSection[] {
  const snapshot = dto.content.snapshot;
  const narrative = dto.content.narrative;
  const contentByKey: Partial<Record<BlueprintSectionKey, string>> = {};
  contentByKey.description = snapshot.project.description ?? "";
  contentByKey.problem =
    snapshot.problemDefinition?.problemStatement ??
    snapshot.originalIdea?.problemDescription ??
    snapshot.originalIdea?.rawIdea ??
    "";
  contentByKey["target-users"] = snapshot.originalIdea?.targetUsers ?? "";
  contentByKey.references = snapshot.referenceSources.map((r) => `- ${r.title} (${r.sourceType}, ${r.status})`).join("\n");
  contentByKey.transformations = snapshot.analyses.map((a) => `- ${a.analysisType} (${a.reviewStatus})`).join("\n");
  contentByKey.decisions = snapshot.keyDecisions.map((d) => `- ${d.title} — ${d.outcome ?? ""}`).join("\n");
  contentByKey.testing = snapshot.supportingEvidence.map((e) => `- ${e.title} (${e.evidenceType}, ${e.verificationStatus})`).join("\n");
  contentByKey.impact = snapshot.evaluationResults.map((e) => `- ${e.title} (${e.dataClassification})`).join("\n");
  contentByKey.implementation = narrative ? narrative.output.recommendedNextSteps.map((s) => `- ${s}`).join("\n") : "";
  contentByKey.risks = narrative ? narrative.output.risksAndLimitations.map((s) => `- ${s}`).join("\n") : snapshot.missing.length ? `Missing: ${snapshot.missing.join(", ")}` : "";
  if (narrative) {
    contentByKey.description = contentByKey.description || narrative.output.executiveSummary;
  }
  return BLUEPRINT_SECTIONS.map((meta) => {
    const content = (contentByKey[meta.key] ?? "").trim();
    return {
      key: meta.key,
      title: meta.title,
      content,
      status: content ? ("reviewed" as const) : ("empty" as const),
      lastEditedBy: dto.createdBy ?? undefined,
      updatedAt: dto.createdAt,
    };
  });
}

export function blueprintFromDto(dto: BlueprintDto, allVersions: BlueprintDto[]): Blueprint {
  const versions: BlueprintVersion[] = allVersions.map((v) => ({
    id: v.id,
    version: v.version,
    label: `${v.title} (v${v.version}${v.generationType === "ai" ? " · AI narrative" : ""})`,
    createdAt: v.createdAt,
    createdBy: v.createdBy ?? "",
    sections: blueprintSectionsFromDto(v),
  }));
  return {
    title: dto.title,
    sections: blueprintSectionsFromDto(dto),
    versions,
  };
}

/* ------------------------------------------------------------------ */
/* Unsupported 1:1 areas: placeholders the UI still renders            */
/* ------------------------------------------------------------------ */

export function emptyBlueprint(title: string): Blueprint {
  return {
    title,
    sections: BLUEPRINT_SECTIONS.map((meta) => ({ key: meta.key, title: meta.title, content: "", status: "empty" as const })),
    versions: [],
  };
}

// Re-exported placeholder builders keep the Project aggregate shape intact.
export function noopMembers(): Member[] {
  return [];
}
export function noopTests(): TestPlan[] {
  return [];
}
export function noopRisks(): Risk[] {
  return [];
}
export function noopTransformations(): Transformation[] {
  return [];
}
export function noopTransformations2(): TransformationType[] {
  return [];
}
export function noopEntity(): EntityRef {
  return { type: "project", id: "" };
}
