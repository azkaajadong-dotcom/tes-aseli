/**
 * Domain services: load a project's complete data from the backend and adapt it
 * into the frontend domain model. Mutations go through the store, which calls
 * the typed endpoints and then refreshes the aggregate.
 */
import {
  activityApi,
  analysesApi,
  assistantApi,
  blueprintsApi,
  commentsApi,
  conceptsApi,
  criteriaApi,
  evaluationsApi,
  evidenceApi,
  assumptionsApi,
  ideasApi,
  elementsApi,
  lineageApi,
  projectsApi,
  referencesApi,
} from "./endpoints";
import {
  activityFromDto,
  analysisFromDto,
  blueprintFromDto,
  commentFromDto,
  conceptFromDto,
  decisionFromDto,
  elementFromDto,
  evaluationFromDto,
  evidenceFromDto,
  ideaFieldsFromDto,
  ideaVersionFromDto,
  lineageFromGraph,
  memberFromDto,
  profileFromMember,
  referenceFromDto,
  roleToFrontend,
  userFromAuth,
} from "./adapters";
import type {
  ActivityEntryDto,
  AnalysisReviewDto,
  AnyAnalysisRunDto,
  AssumptionDto,
  AssistantQueryDto,
  BlueprintDto,
  CommentDto,
  ConceptBranchDto,
  ConceptDto,
  ConceptSelectionDto,
  ContentApprovalDto,
  ContributorSummaryDto,
  DecisionDto,
  EvaluationCriterionDto,
  EvaluationDto,
  EvidenceRecordDto,
  ExtractedElementDto,
  IdeaDto,
  IdeaStatus,
  ProjectMemberDto,
  ProjectRole,
  ProjectWithRoleDto,
  ReferenceDiscoveryRunDto,
  ReferenceDto,
  ReferenceSuggestionDto,
  ElementTransformationRunDto,
  ReferenceExtractionDto,
  ActivitySummaryDto,
} from "./types";
import type { Project, UserProfile } from "@/lib/store/types";
import { EMPTY_IDEA, tintFor } from "@/lib/store/core";

/** Rich per-project details that do not map 1:1 onto the legacy Project aggregate. */
export interface ProjectDetails {
  projectId: string;
  role: ProjectRole;
  ideaId: string | null;
  ideaTitle: string | null;
  ideaStatus: IdeaStatus | null;
  ideaCurrentVersion: number;
  ideaDtos: IdeaDto[];
  analysisRuns: AnyAnalysisRunDto[];
  analysisReviews: Record<string, AnalysisReviewDto[]>;
  branches: Record<string, { outgoing: ConceptBranchDto[]; incoming: ConceptBranchDto[] }>;
  /**
   * ALL stored research leads for the project (immutable history, newest first).
   * UI results must be scoped to `latestDiscoveryRunId` / `discoveryRuns`,
   * never rendered wholesale.
   */
  referenceSuggestions: ReferenceSuggestionDto[];
  /** Stored discovery runs, newest first (small keyset page). */
  discoveryRuns: ReferenceDiscoveryRunDto[];
  /** Newest discovery run id (or null when none exists). */
  latestDiscoveryRunId: string | null;
  extractionRuns: Record<string, ReferenceExtractionDto[]>;
  transformationRuns: Record<string, ElementTransformationRunDto[]>;
  conceptApprovals: Record<string, ContentApprovalDto[]>;
  elementApprovals: Record<string, ContentApprovalDto[]>;
  selections: ConceptSelectionDto[];
  decisionDtos: DecisionDto[];
  referenceDtos: ReferenceDto[];
  elementDtos: ExtractedElementDto[];
  conceptDtos: ConceptDto[];
  blueprintDtos: BlueprintDto[];
  commentDtos: CommentDto[];
  activityDtos: ActivityEntryDto[];
  members: ProjectMemberDto[];
  criteria: EvaluationCriterionDto[];
  evaluations: EvaluationDto[];
  evidence: EvidenceRecordDto[];
  assumptions: AssumptionDto[];
  contributors: ContributorSummaryDto[];
  activitySummary: ActivitySummaryDto | null;
  assistantHistory: AssistantQueryDto[];
  lineageTruncated: boolean;
}

export interface ProjectAggregate {
  project: Project;
  details: ProjectDetails;
  users: UserProfile[];
}

const PAGE_ALL = { pageSize: 100 } as const;

function buildProject(
  dto: ProjectWithRoleDto,
  members: ProjectMemberDto[],
  ideas: IdeaDto[],
  versionsById: Record<string, ReturnType<typeof ideaVersionFromDto>[]>,
  analyses: AnyAnalysisRunDto[],
  references: ReferenceDto[],
  elements: ExtractedElementDto[],
  concepts: ConceptDto[],
  decisions: DecisionDto[],
  lineageNodeStatus: Map<string, "pending" | "approved" | "rejected">,
  evaluations: EvaluationDto[],
  evidence: EvidenceRecordDto[],
  blueprintDtos: BlueprintDto[],
  comments: CommentDto[],
  activity: ActivityEntryDto[],
): Project {
  const primaryIdea = ideas[0] ?? null;
  const ideaFields = primaryIdea ? ideaFieldsFromDto(primaryIdea) : { ...EMPTY_IDEA };
  const ideaVersions = primaryIdea ? (versionsById[primaryIdea.id] ?? []) : [];

  // Selection / rejection state is recorded in append-only decisions.
  const orderedDecisions = [...decisions].sort((a, b) => a.decidedAt.localeCompare(b.decidedAt));
  const selectedByConcept = new Map<string, boolean>();
  const rejectedByConcept = new Set<string>();
  const parkedByConcept = new Set<string>();
  for (const d of orderedDecisions) {
    if (!d.conceptId) continue;
    if (d.outcome === "selected") {
      selectedByConcept.clear();
      selectedByConcept.set(d.conceptId, true);
    } else if (d.outcome === "rejected") rejectedByConcept.add(d.conceptId);
    else if (d.outcome === "needs_revision") parkedByConcept.add(d.conceptId);
  }

  const frontendConcepts = concepts.map((c) => {
    const lineageStatus = lineageNodeStatus.get(c.id) ?? null;
    const decision = lineageStatus === "rejected" ? "rejected" : null;
    const concept = conceptFromDto(c, {
      selected: selectedByConcept.has(c.id) && c.status !== "archived",
      rejectedByDecision: rejectedByConcept.has(c.id),
      parkedByDecision: parkedByConcept.has(c.id),
      decision,
    });
    if (c.status === "archived") concept.status = "parked";
    return concept;
  });

  // Synthetic transformation records from concept generation runs (real backend data).
  const runGroups = new Map<string, ConceptDto[]>();
  for (const c of concepts) {
    if (c.generationRunId) {
      const list = runGroups.get(c.generationRunId) ?? [];
      list.push(c);
      runGroups.set(c.generationRunId, list);
    }
  }
  const transformations = [...runGroups.entries()].map(([runId, group]) => {
    const first = group[0];
    const createdAt = group.map((c) => c.createdAt).sort()[0] ?? first.createdAt;
    return {
      id: runId,
      traceId: runId,
      type: "remix" as const,
      title: `AI concept generation (${group.length} ${group.length === 1 ? "alternative" : "alternatives"})`,
      rationale: first.generationInstructions?.trim()
        ? first.generationInstructions
        : "Concepts generated by the project AI from an idea version.",
      prompt: first.generationInstructions ?? undefined,
      inputElementIds: [],
      inputConceptId: undefined,
      outputConceptIds: group.map((c) => c.id),
      origin: "ai" as const,
      createdBy: first.createdBy ?? "",
      createdAt,
    };
  });

  const latestBlueprint = blueprintDtos.at(-1) ?? null;
  // Blueprint versions are immutable snapshots, so a project rename does not
  // rewrite the stored default title. The latest blueprint's DISPLAY title
  // follows the current project name only while it still has the default
  // pattern recorded at generation time ("Innovation blueprint: <old name>").
  // Either way a manually titled blueprint is never overwritten.
  const defaultBlueprintTitlePattern = /^Innovation blueprint: .+$/;
  const followsProjectName =
    latestBlueprint !== null && defaultBlueprintTitlePattern.test(latestBlueprint.title);
  const blueprintTitle = followsProjectName
    ? `Innovation blueprint: ${dto.name}`.slice(0, 200)
    : latestBlueprint?.title ?? dto.name;
  const blueprint = latestBlueprint
    ? { ...blueprintFromDto(latestBlueprint, blueprintDtos), title: blueprintTitle }
    : { title: dto.name, sections: [], versions: [] };

  const elementList = elements.map((e) => elementFromDto(e, lineageNodeStatus.get(e.id) === "rejected" ? "rejected" : null));
  const evidenceList = evidence.map((e) => evidenceFromDto(e));

  const project: Project = {
    id: dto.id,
    title: dto.name,
    summary: dto.description ?? "",
    tint: tintFor(dto.id),
    kind: members.length > 1 ? "team" : "individual",
    visibility: members.length > 1 ? "team" : "private",
    ownerId: dto.ownerId,
    isSample: false,
    archived: dto.status === "archived",
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
    members: members.map(memberFromDto),
    invitations: [],
    idea: ideaFields,
    ideaVersions,
    analyses: analyses.filter((a): a is Extract<AnyAnalysisRunDto, { analysisType: "idea_analysis" }> => a.analysisType === "idea_analysis").map(analysisFromDto),
    references: references.map(referenceFromDto),
    elements: elementList,
    transformations,
    concepts: frontendConcepts,
    decisions: orderedDecisions.map(decisionFromDto),
    tests: [],
    evidence: evidenceList,
    evaluations: evaluations.map(evaluationFromDto),
    risks: [],
    outcomes: [],
    blueprint,
    activity: activity.map((a) => activityFromDto(a, dto.id)),
    comments: comments.map(commentFromDto),
    counters: {
      IS: 0,
      REF: 0,
      EL: 0,
      TR: 0,
      C: 0,
      DEC: 0,
      T: 0,
      EV: 0,
      R: 0,
      O: 0,
    },
  };
  return project;
}

/** Fetch one project's complete data, adapted for the UI. */
export async function fetchProjectAggregate(projectId: string): Promise<ProjectAggregate> {
  const [projectRes, membersRes, ideasRes, referencesRes, elementsRes, decisionsRes, evaluationsRes, criteriaRes, evidenceRes, assumptionsRes, blueprintsRes, commentsRes, activityRes, lineageRes, contributorsRes, summaryRes, assistantRes, suggestionsRes, discoveryRunsRes] =
    await Promise.all([
      projectsApi.get(projectId),
      projectsApi.members(projectId),
      ideasApi.list(projectId, { pageSize: 100, sort: "updated_at", order: "desc" }),
      referencesApi.list(projectId, { pageSize: 100, order: "desc" }),
      elementsApi.listForProject(projectId, { pageSize: 100, order: "desc" }),
      conceptsApi.listProjectDecisions(projectId, { pageSize: 100, order: "asc" }),
      evaluationsApi.list(projectId, { pageSize: 100, order: "desc" }),
      criteriaApi.list(projectId, { pageSize: 100, order: "asc" }).catch(() => ({ data: [] as EvaluationCriterionDto[] })),
      evidenceApi.list(projectId, { pageSize: 100, order: "desc" }),
      assumptionsApi.list(projectId, { pageSize: 100, order: "desc" }),
      blueprintsApi.list(projectId, { pageSize: 100, order: "asc" }).catch(() => ({ data: [] as BlueprintDto[] })),
      commentsApi.list(projectId, { pageSize: 100, order: "asc" }),
      activityApi.list(projectId, { pageSize: 100, order: "desc" }),
      lineageApi.graph(projectId, { limit: 500 }).catch(() => ({ data: { projectId, nodes: [], edges: [], truncated: false } as import("./types").LineageGraphDto })),
      activityApi.contributors(projectId).catch(() => ({ data: [] as ContributorSummaryDto[] })),
      activityApi.summary(projectId, 7).catch(() => ({ data: null as ActivitySummaryDto | null })),
      assistantApi.history(projectId, { pageSize: 50, order: "desc" }).catch(() => ({ data: [] as AssistantQueryDto[] })),
      referencesApi.discoveryHistory(projectId, { pageSize: 100 }).catch(() => ({ data: [] as ReferenceSuggestionDto[] })),
      referencesApi.discoveryRuns(projectId, { limit: 20 }).catch(() => ({ data: { runs: [], hasMore: false } as import("./types").ReferenceDiscoveryRunListDto })),
    ]);

  const ideas = ideasRes.data;
  const members = membersRes.data;

  // Per-idea data: versions, concepts, and all three AI analysis ledgers.
  const perIdea = await Promise.all(
    ideas.map(async (idea) => {
      const [versions, concepts, analysisRuns, problemRuns, dnaRuns] = await Promise.all([
        ideasApi.versions(idea.id).catch(() => ({ data: [] })),
        conceptsApi.listForIdea(idea.id, { pageSize: 100, order: "asc" }).catch(() => ({ data: [] as ConceptDto[] })),
        analysesApi.history(idea.id, { pageSize: 50, order: "desc" }).catch(() => ({ data: [] as AnyAnalysisRunDto[] })),
        analysesApi.problemIdentificationHistory(idea.id, { pageSize: 50, order: "desc" }).catch(() => ({ data: [] as AnyAnalysisRunDto[] })),
        analysesApi.dnaHistory(idea.id, { pageSize: 50, order: "desc" }).catch(() => ({ data: [] as AnyAnalysisRunDto[] })),
      ]);
      return { idea, versions: versions.data, concepts: concepts.data, runs: [...analysisRuns.data, ...problemRuns.data, ...dnaRuns.data] as AnyAnalysisRunDto[] };
    }),
  );

  const versionsById: Record<string, ReturnType<typeof ideaVersionFromDto>[]> = {};
  const conceptDtos: ConceptDto[] = [];
  const analysisRuns: AnyAnalysisRunDto[] = [];
  for (const item of perIdea) {
    versionsById[item.idea.id] = item.versions.map(ideaVersionFromDto).sort((a, b) => a.version - b.version);
    conceptDtos.push(...item.concepts);
    analysisRuns.push(...item.runs);
  }
  analysisRuns.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const lineageGraph = lineageRes.data;
  const lineageNodeStatus = new Map<string, "pending" | "approved" | "rejected">();
  for (const n of lineageGraph.nodes) {
    if (n.refId) lineageNodeStatus.set(n.refId, n.approvalStatus);
  }

  // Branches for every concept (names + branch history).
  const branchEntries = await Promise.all(
    conceptDtos.map(async (c) => {
      try {
        const res = await conceptsApi.branches(c.id);
        return [c.id, res.data] as const;
      } catch {
        return [c.id, { outgoing: [], incoming: [] }] as const;
      }
    }),
  );
  const branches: Record<string, { outgoing: ConceptBranchDto[]; incoming: ConceptBranchDto[] }> = Object.fromEntries(branchEntries);

  // Branch name on the frontend concept comes from the incoming branch reason.
  const project = buildProject(
    projectRes.data,
    members,
    ideas,
    versionsById,
    analysisRuns,
    referencesRes.data,
    elementsRes.data,
    conceptDtos,
    decisionsRes.data,
    lineageNodeStatus,
    evaluationsRes.data,
    evidenceRes.data,
    blueprintsRes.data,
    commentsRes.data,
    activityRes.data,
  );
  for (const c of project.concepts) {
    const incoming = branches[c.id]?.incoming ?? [];
    const reason = incoming[incoming.length - 1]?.branchReason ?? null;
    if (reason) c.branch = reason;
  }

  const details: ProjectDetails = {
    projectId,
    role: projectRes.data.role,
    ideaId: ideas[0]?.id ?? null,
    ideaTitle: ideas[0]?.title ?? null,
    ideaStatus: ideas[0]?.status ?? null,
    ideaCurrentVersion: ideas[0]?.currentVersion ?? 0,
    ideaDtos: ideas,
    analysisRuns,
    analysisReviews: {},
    branches,
    referenceSuggestions: suggestionsRes.data,
    discoveryRuns: discoveryRunsRes.data.runs,
    latestDiscoveryRunId: discoveryRunsRes.data.runs[0]?.discoveryRunId ?? null,
    extractionRuns: {},
    transformationRuns: {},
    conceptApprovals: {},
    elementApprovals: {},
    selections: [],
    decisionDtos: decisionsRes.data,
    referenceDtos: referencesRes.data,
    elementDtos: elementsRes.data,
    conceptDtos,
    blueprintDtos: blueprintsRes.data,
    commentDtos: commentsRes.data,
    activityDtos: activityRes.data,
    members,
    criteria: criteriaRes.data,
    evaluations: evaluationsRes.data,
    evidence: evidenceRes.data,
    assumptions: assumptionsRes.data,
    contributors: contributorsRes.data,
    activitySummary: summaryRes.data,
    assistantHistory: assistantRes.data,
    lineageTruncated: lineageGraph.truncated,
  };

  // Users referenced by members (display names only).
  const users: UserProfile[] = members.map((m) => profileFromMember(m));

  return {
    project,
    details,
    users,
  };
}

/** Lightweight project list (no aggregate) for switchers. */
export async function fetchProjectList(params: Record<string, string | number | undefined> = {}) {
  const res = await projectsApi.list({ pageSize: 100, sort: "updated_at", order: "desc", ...params });
  return res.data;
}

/** Build the frontend profile for the authenticated user. */
export function currentUserFromMe(me: {
  user: { id: string; email: string | null; createdAt: string };
  profile: {
    displayName: string;
    ageGroup?: import("./types").AgeGroupDto | null;
    guardianConsent?: { guardianName: string; confirmedAt: string } | null;
  } | null;
}): UserProfile {
  return userFromAuth(me.user, me.profile);
}

/** Adapt a raw lineage graph to the frontend graph structure (used by the lineage view). */
export function lineageFromDto(graph: import("./types").LineageGraphDto) {
  return lineageFromGraph(graph);
}

export { roleToFrontend };
