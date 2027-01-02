/**
 * Typed backend endpoint definitions.
 *
 * One function per backend API endpoint. Callers use these functions (or the
 * domain services in `src/lib/api/services.ts`), never raw fetch.
 */
import { apiFetch, postWithIdempotency, queryString, type ApiResult, type QueryValue } from "./client";
import type {
  ActivityEntryDto,
  ActivitySummaryDto,
  AnalysisReviewDto,
  AnalysisReviewResultDto,
  AnalysisRunResultDto,
  AnyAnalysisRunDto,
  AssumptionDto,
  AssistantAnswerResultDto,
  AccountDeletionImpactDto,
  AgeGroupDto,
  AssistantQueryDto,
  BlueprintDto,
  ConfirmAuthResultDto,
  BranchCreationResultDto,
  CommentDto,
  CompareEvaluationsResultDto,
  ConceptBranchDto,
  ConceptCompareResultDto,
  ConceptDto,
  ConceptGenerationResultDto,
  ContentApprovalDto,
  ContentApprovalResultDto,
  ContributorSummaryDto,
  DecisionDto,
  DiscoverReferencesResultDto,
  ElementTransformationRunDto,
  EvaluationCriterionDto,
  EvaluationDto,
  EvaluationSuggestionRunDto,
  EvidenceDecisionResultDto,
  EvidenceRecordDto,
  ExtractedElementDto,
  ExtractElementsResultDto,
  GenerateBlueprintResultDto,
  IdeaAnalysisRunDto,
  IdeaDnaRunDto,
  IdeaDto,
  IdeaVersionDto,
  LineageGraphDto,
  LineagePathResultDto,
  LoginResultDto,
  MeDto,
  ProblemIdentificationRunDto,
  ProfileDto,
  ProjectDto,
  ProjectMemberDto,
  ProjectRole,
  ProjectWithRoleDto,
  ProposeTransformationResultDto,
  ReferenceDiscoveryRunListDto,
  ReferenceDto,
  ReferenceExtractionDto,
  ReferenceSuggestionDto,
  RegisterResultDto,
  SelectionResultDto,
  SuggestEvaluationsResultDto,
} from "./types";

type ListParams = Record<string, QueryValue>;

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

export interface RegisterBody {
  email: string;
  password: string;
  displayName?: string;
  ageGroup?: AgeGroupDto;
  guardianConsent?: { guardianName: string; guardianEmail: string; consent: true };
}

export const authApi = {
  me: () => apiFetch<MeDto>("/auth/me", { notifyUnauthenticated: false }),
  login: (body: { email: string; password: string }) =>
    apiFetch<LoginResultDto>("/auth/login", { method: "POST", body, notifyUnauthenticated: false }),
  register: (body: RegisterBody) =>
    apiFetch<RegisterResultDto>("/auth/register", { method: "POST", body, notifyUnauthenticated: false }),
  logout: () => apiFetch<void>("/auth/logout", { method: "POST", body: {}, notifyUnauthenticated: false }),
  updateProfile: (body: { displayName?: string; avatarUrl?: string | null; ageGroup?: AgeGroupDto }) =>
    apiFetch<ProfileDto>("/auth/profile", { method: "PATCH", body }),
  /** Complete an emailed confirmation / recovery link (sets the session cookies). */
  confirm: (body: { code?: string; token_hash?: string; type?: string }) =>
    apiFetch<ConfirmAuthResultDto>("/auth/confirm", { method: "POST", body, notifyUnauthenticated: false }),
  /** Re-send the sign-up confirmation email (uniform answer, anti-enumeration). */
  resendConfirmation: (body: { email: string }) =>
    apiFetch<{ ok: boolean }>("/auth/resend", { method: "POST", body, notifyUnauthenticated: false }),
  /** Request a password-reset email (uniform answer, anti-enumeration). */
  requestPasswordReset: (body: { email: string }) =>
    apiFetch<{ ok: boolean }>("/auth/forgot-password", { method: "POST", body, notifyUnauthenticated: false }),
  /** Set a new password for the verified recovery / signed-in session. */
  updatePassword: (body: { password: string }) =>
    apiFetch<void>("/auth/update-password", { method: "POST", body }),
  /** What deleting the signed-in account will remove or leave behind. */
  deletionImpact: () => apiFetch<AccountDeletionImpactDto>("/auth/deletion-impact"),
  /** Delete the signed-in account after re-authenticating with the password. */
  deleteAccount: (body: { password: string; confirmOwnedProjects?: boolean }) =>
    apiFetch<void>("/auth/delete-account", { method: "POST", body, notifyUnauthenticated: false }),
};

/* ------------------------------------------------------------------ */
/* Projects & members                                                  */
/* ------------------------------------------------------------------ */

export const projectsApi = {
  list: (params: ListParams = {}) => apiFetch<ProjectWithRoleDto[]>(`/projects${queryString(params)}`),
  get: (id: string) => apiFetch<ProjectWithRoleDto>(`/projects/${id}`),
  create: (body: { name: string; description?: string | null; status?: "draft" | "active" }) =>
    apiFetch<ProjectWithRoleDto>("/projects", { method: "POST", body }),
  update: (id: string, body: { name?: string; description?: string | null; status?: "draft" | "active" | "archived" }) =>
    apiFetch<ProjectWithRoleDto>(`/projects/${id}`, { method: "PATCH", body }),
  remove: (id: string) => apiFetch<void>(`/projects/${id}`, { method: "DELETE" }),
  members: (projectId: string) => apiFetch<ProjectMemberDto[]>(`/projects/${projectId}/members`),
  addMember: (projectId: string, body: { userId: string; role: Exclude<ProjectRole, "owner"> }) =>
    apiFetch<ProjectMemberDto>(`/projects/${projectId}/members`, { method: "POST", body }),
  updateMemberRole: (projectId: string, userId: string, role: Exclude<ProjectRole, "owner">) =>
    apiFetch<ProjectMemberDto>(`/projects/${projectId}/members/${userId}`, { method: "PATCH", body: { role } }),
  removeMember: (projectId: string, userId: string) =>
    apiFetch<void>(`/projects/${projectId}/members/${userId}`, { method: "DELETE" }),
};

/* ------------------------------------------------------------------ */
/* Ideas & analyses                                                    */
/* ------------------------------------------------------------------ */

export const ideasApi = {
  list: (projectId: string, params: ListParams = {}) =>
    apiFetch<IdeaDto[]>(`/projects/${projectId}/ideas${queryString(params)}`),
  create: (
    projectId: string,
    body: { title: string; rawIdea: string; problemDescription?: string | null; targetUsers?: string | null; status?: "draft" | "active" },
  ) => apiFetch<IdeaDto>(`/projects/${projectId}/ideas`, { method: "POST", body }),
  get: (id: string) => apiFetch<IdeaDto>(`/ideas/${id}`),
  update: (
    id: string,
    body: { title?: string; rawIdea?: string; problemDescription?: string | null; targetUsers?: string | null; status?: "draft" | "active" | "archived" },
  ) => apiFetch<IdeaDto>(`/ideas/${id}`, { method: "PATCH", body }),
  remove: (id: string) => apiFetch<void>(`/ideas/${id}`, { method: "DELETE" }),
  versions: (id: string) => apiFetch<IdeaVersionDto[]>(`/ideas/${id}/versions`),
  version: (id: string, versionId: string) => apiFetch<IdeaVersionDto>(`/ideas/${id}/versions/${versionId}`),
};

export const analysesApi = {
  run: (ideaId: string, body: { ideaVersionId?: string } = {}, key?: string) =>
    postWithIdempotency<AnalysisRunResultDto<IdeaAnalysisRunDto>>(`/ideas/${ideaId}/analysis`, body, key),
  history: (ideaId: string, params: ListParams = {}) =>
    apiFetch<IdeaAnalysisRunDto[]>(`/ideas/${ideaId}/analysis${queryString(params)}`),
  problemIdentification: (ideaId: string, body: { ideaVersionId?: string } = {}, key?: string) =>
    postWithIdempotency<AnalysisRunResultDto<ProblemIdentificationRunDto>>(`/ideas/${ideaId}/problem-identification`, body, key),
  problemIdentificationHistory: (ideaId: string, params: ListParams = {}) =>
    apiFetch<ProblemIdentificationRunDto[]>(`/ideas/${ideaId}/problem-identification${queryString(params)}`),
  dna: (ideaId: string, body: { ideaVersionId?: string } = {}, key?: string) =>
    postWithIdempotency<AnalysisRunResultDto<IdeaDnaRunDto>>(`/ideas/${ideaId}/dna`, body, key),
  dnaHistory: (ideaId: string, params: ListParams = {}) =>
    apiFetch<IdeaDnaRunDto[]>(`/ideas/${ideaId}/dna${queryString(params)}`),
  review: (analysisId: string, body: { decision: "accepted" | "rejected" | "revision_requested"; rationale: string }) =>
    apiFetch<AnalysisReviewResultDto>(`/analyses/${analysisId}/reviews`, { method: "POST", body }),
  reviews: (analysisId: string, params: ListParams = {}) =>
    apiFetch<AnalysisReviewDto[]>(`/analyses/${analysisId}/reviews${queryString(params)}`),
};

/* ------------------------------------------------------------------ */
/* References & elements                                               */
/* ------------------------------------------------------------------ */

export interface ReferenceWriteBody {
  title?: string;
  sourceType?: string;
  sourceUrl?: string | null;
  author?: string | null;
  publication?: string | null;
  publishedAt?: string | null;
  summary?: string | null;
  relevanceExplanation?: string | null;
  ideaId?: string | null;
  sourceSuggestionId?: string | null;
}

export const referencesApi = {
  list: (projectId: string, params: ListParams = {}) =>
    apiFetch<ReferenceDto[]>(`/projects/${projectId}/references${queryString(params)}`),
  create: (projectId: string, body: ReferenceWriteBody & { title: string; sourceType: string }) =>
    apiFetch<ReferenceDto>(`/projects/${projectId}/references`, { method: "POST", body }),
  get: (id: string) => apiFetch<ReferenceDto>(`/references/${id}`),
  update: (id: string, body: ReferenceWriteBody) => apiFetch<ReferenceDto>(`/references/${id}`, { method: "PATCH", body }),
  remove: (id: string) => apiFetch<void>(`/references/${id}`, { method: "DELETE" }),
  decide: (id: string, decision: "approve" | "reject") =>
    apiFetch<ReferenceDto>(`/references/${id}/decision`, { method: "POST", body: { decision } }),
  discover: (
    projectId: string,
    body: { ideaId?: string; searchKeywords?: string[]; industry?: string; desiredReferenceType?: string; instructions?: string; count?: number },
    key?: string,
  ) => postWithIdempotency<DiscoverReferencesResultDto>(`/projects/${projectId}/references/discover`, body, key),
  discoveryHistory: (projectId: string, params: ListParams = {}) =>
    apiFetch<ReferenceSuggestionDto[]>(`/projects/${projectId}/references/discover${queryString(params)}`),
  discoveryRuns: (projectId: string, params: ListParams = {}) =>
    apiFetch<ReferenceDiscoveryRunListDto>(`/projects/${projectId}/references/discover/runs${queryString(params)}`),
  extractions: (referenceId: string, params: ListParams = {}) =>
    apiFetch<ReferenceExtractionDto[]>(`/references/${referenceId}/extractions${queryString(params)}`),
  extract: (referenceId: string, body: { referenceText?: string; ideaId?: string }, key?: string) =>
    postWithIdempotency<ExtractElementsResultDto>(`/references/${referenceId}/extractions`, body, key),
};

export const elementsApi = {
  listForProject: (projectId: string, params: ListParams = {}) =>
    apiFetch<ExtractedElementDto[]>(`/projects/${projectId}/elements${queryString(params)}`),
  listForReference: (referenceId: string, params: ListParams = {}) =>
    apiFetch<ExtractedElementDto[]>(`/references/${referenceId}/elements${queryString(params)}`),
  create: (referenceId: string, body: { label: string; elementType?: string; content: string; rationale?: string | null }) =>
    apiFetch<ExtractedElementDto>(`/references/${referenceId}/elements`, { method: "POST", body }),
  get: (id: string) => apiFetch<ExtractedElementDto>(`/elements/${id}`),
  update: (id: string, body: { label?: string; elementType?: string; content?: string; rationale?: string | null }) =>
    apiFetch<ExtractedElementDto>(`/elements/${id}`, { method: "PATCH", body }),
  remove: (id: string) => apiFetch<void>(`/elements/${id}`, { method: "DELETE" }),
  review: (id: string, body: { decision: "approved" | "rejected"; rationale: string }) =>
    apiFetch<ContentApprovalResultDto>(`/elements/${id}/reviews`, { method: "POST", body }),
  reviews: (id: string, params: ListParams = {}) =>
    apiFetch<ContentApprovalDto[]>(`/elements/${id}/reviews${queryString(params)}`),
  transformations: (id: string, params: ListParams = {}) =>
    apiFetch<ElementTransformationRunDto[]>(`/elements/${id}/transformations${queryString(params)}`),
  proposeTransformation: (id: string, body: { ideaId?: string; instructions?: string }, key?: string) =>
    postWithIdempotency<ProposeTransformationResultDto>(`/elements/${id}/transformations`, body, key),
};

/* ------------------------------------------------------------------ */
/* Concepts, branches, decisions                                       */
/* ------------------------------------------------------------------ */

export interface ConceptWriteBody {
  title?: string;
  description?: string;
  differences?: string | null;
  benefits?: string | null;
  limitations?: string | null;
  nextSteps?: string | null;
  status?: "draft" | "active" | "archived";
  parentConceptId?: string | null;
}

export const conceptsApi = {
  listForIdea: (ideaId: string, params: ListParams = {}) =>
    apiFetch<ConceptDto[]>(`/ideas/${ideaId}/concepts${queryString(params)}`),
  create: (ideaId: string, body: ConceptWriteBody & { title: string; description: string }) =>
    apiFetch<ConceptDto>(`/ideas/${ideaId}/concepts`, { method: "POST", body }),
  get: (id: string) => apiFetch<ConceptDto>(`/concepts/${id}`),
  update: (id: string, body: ConceptWriteBody) => apiFetch<ConceptDto>(`/concepts/${id}`, { method: "PATCH", body }),
  remove: (id: string) => apiFetch<void>(`/concepts/${id}`, { method: "DELETE" }),
  generate: (
    ideaId: string,
    body: {
      ideaVersionId?: string;
      problemAnalysisId?: string;
      dnaAnalysisId?: string;
      elementIds?: string[];
      instructions?: string;
      count?: number;
    },
    key?: string,
  ) => postWithIdempotency<ConceptGenerationResultDto>(`/ideas/${ideaId}/concepts/generate`, body, key),
  branches: (id: string) => apiFetch<{ outgoing: ConceptBranchDto[]; incoming: ConceptBranchDto[] }>(`/concepts/${id}/branches`),
  createBranch: (
    id: string,
    body: { targetConceptId?: string; newConcept?: { title: string; description: string; differences?: string | null; benefits?: string | null; limitations?: string | null; nextSteps?: string | null }; branchReason?: string | null },
  ) => apiFetch<BranchCreationResultDto>(`/concepts/${id}/branches`, { method: "POST", body }),
  deleteBranch: (id: string, branchId: string) => apiFetch<void>(`/concepts/${id}/branches/${branchId}`, { method: "DELETE" }),
  compare: (projectId: string, conceptIds: string[]) =>
    apiFetch<ConceptCompareResultDto>(`/projects/${projectId}/concepts/compare`, { method: "POST", body: { conceptIds } }),
  decisions: (id: string) => apiFetch<DecisionDto[]>(`/concepts/${id}/decisions`),
  createDecision: (id: string, body: { title: string; rationale: string; outcome?: "selected" | "rejected" | "needs_revision" | "alternative_chosen" | null }) =>
    apiFetch<DecisionDto>(`/concepts/${id}/decisions`, { method: "POST", body }),
  select: (id: string, reason: string) =>
    apiFetch<SelectionResultDto>(`/concepts/${id}/selection`, { method: "POST", body: { reason } }),
  review: (id: string, body: { decision: "approved" | "rejected"; rationale: string }) =>
    apiFetch<ContentApprovalResultDto>(`/concepts/${id}/reviews`, { method: "POST", body }),
  reviews: (id: string, params: ListParams = {}) =>
    apiFetch<ContentApprovalDto[]>(`/concepts/${id}/reviews${queryString(params)}`),
  suggestEvaluations: (id: string, body: { instructions?: string }, key?: string) =>
    postWithIdempotency<SuggestEvaluationsResultDto>(`/concepts/${id}/evaluations/suggest`, body, key),
  evaluationSuggestionRuns: (id: string, params: ListParams = {}) =>
    apiFetch<EvaluationSuggestionRunDto[]>(`/concepts/${id}/evaluations/suggest${queryString(params)}`),
  listProjectDecisions: (projectId: string, params: ListParams = {}) =>
    apiFetch<DecisionDto[]>(`/projects/${projectId}/decisions${queryString(params)}`),
};

/* ------------------------------------------------------------------ */
/* Lineage                                                             */
/* ------------------------------------------------------------------ */

export const lineageApi = {
  graph: (projectId: string, params: { nodeType?: string; limit?: number } = {}) =>
    apiFetch<LineageGraphDto>(`/projects/${projectId}/lineage${queryString(params)}`),
  path: (projectId: string, from: string, to: string) =>
    apiFetch<LineagePathResultDto>(`/projects/${projectId}/lineage/path${queryString({ from, to })}`),
};

/* ------------------------------------------------------------------ */
/* Evaluation, evidence, assumptions, criteria                         */
/* ------------------------------------------------------------------ */

export const criteriaApi = {
  list: (projectId: string, params: ListParams = {}) =>
    apiFetch<EvaluationCriterionDto[]>(`/projects/${projectId}/evaluation-criteria${queryString(params)}`),
  create: (projectId: string, body: { name: string; description?: string | null; evaluationType?: EvaluationCriterionDto["evaluationType"] }) =>
    apiFetch<EvaluationCriterionDto>(`/projects/${projectId}/evaluation-criteria`, { method: "POST", body }),
  update: (id: string, body: { name?: string; description?: string | null; evaluationType?: EvaluationCriterionDto["evaluationType"] }) =>
    apiFetch<EvaluationCriterionDto>(`/evaluation-criteria/${id}`, { method: "PATCH", body }),
  remove: (id: string) => apiFetch<void>(`/evaluation-criteria/${id}`, { method: "DELETE" }),
};

export interface EvaluationWriteBody {
  title?: string;
  content?: string;
  evaluationType?: EvaluationDto["evaluationType"];
  dataClassification?: "user_provided" | "assumption" | "verified_fact";
  score?: number | null;
  criterionId?: string | null;
  ideaId?: string | null;
  ideaVersionId?: string | null;
  conceptId?: string | null;
  validationOutcome?: EvaluationDto["validationOutcome"];
  sourceUrl?: string | null;
}

export const evaluationsApi = {
  list: (projectId: string, params: ListParams = {}) =>
    apiFetch<EvaluationDto[]>(`/projects/${projectId}/evaluations${queryString(params)}`),
  create: (projectId: string, body: EvaluationWriteBody & { title: string; content: string; evaluationType: EvaluationDto["evaluationType"]; dataClassification: "user_provided" | "assumption" | "verified_fact" }) =>
    apiFetch<EvaluationDto>(`/projects/${projectId}/evaluations`, { method: "POST", body }),
  get: (id: string) => apiFetch<EvaluationDto>(`/evaluations/${id}`),
  update: (id: string, body: EvaluationWriteBody) => apiFetch<EvaluationDto>(`/evaluations/${id}`, { method: "PATCH", body }),
  remove: (id: string) => apiFetch<void>(`/evaluations/${id}`, { method: "DELETE" }),
  compare: (projectId: string, conceptIds: string[]) =>
    apiFetch<CompareEvaluationsResultDto>(`/projects/${projectId}/evaluations/compare${queryString({ conceptIds: conceptIds.join(",") })}`),
};

export interface EvidenceWriteBody {
  title?: string;
  description?: string;
  provenance?: string;
  evidenceType?: EvidenceRecordDto["evidenceType"];
  sourceUrl?: string | null;
  stance?: EvidenceRecordDto["stance"];
  evaluationId?: string | null;
  conceptId?: string | null;
  ideaId?: string | null;
  collectedAt?: string;
}

export const evidenceApi = {
  list: (projectId: string, params: ListParams = {}) =>
    apiFetch<EvidenceRecordDto[]>(`/projects/${projectId}/evidence${queryString(params)}`),
  create: (projectId: string, body: EvidenceWriteBody & { title: string; description: string; provenance: string }) =>
    apiFetch<EvidenceRecordDto>(`/projects/${projectId}/evidence`, { method: "POST", body }),
  get: (id: string) => apiFetch<EvidenceRecordDto>(`/evidence/${id}`),
  update: (id: string, body: EvidenceWriteBody) => apiFetch<EvidenceRecordDto>(`/evidence/${id}`, { method: "PATCH", body }),
  remove: (id: string) => apiFetch<void>(`/evidence/${id}`, { method: "DELETE" }),
  decide: (id: string, body: { decision: "verify" | "dispute" | "reset"; note?: string }) =>
    apiFetch<EvidenceDecisionResultDto>(`/evidence/${id}/decision`, { method: "POST", body }),
};

export const assumptionsApi = {
  list: (projectId: string, params: ListParams = {}) =>
    apiFetch<AssumptionDto[]>(`/projects/${projectId}/assumptions${queryString(params)}`),
  create: (projectId: string, body: { statement: string; ideaId?: string | null; conceptId?: string | null }) =>
    apiFetch<AssumptionDto>(`/projects/${projectId}/assumptions`, { method: "POST", body }),
  update: (id: string, body: { statement: string }) => apiFetch<AssumptionDto>(`/assumptions/${id}`, { method: "PATCH", body }),
  remove: (id: string) => apiFetch<void>(`/assumptions/${id}`, { method: "DELETE" }),
  validate: (id: string, body: { status: AssumptionDto["status"]; rationale?: string; evidenceId?: string | null }) =>
    apiFetch<AssumptionDto>(`/assumptions/${id}/validation`, { method: "POST", body }),
};

/* ------------------------------------------------------------------ */
/* Blueprints                                                          */
/* ------------------------------------------------------------------ */

export const blueprintsApi = {
  list: (projectId: string, params: ListParams = {}) =>
    apiFetch<BlueprintDto[]>(`/projects/${projectId}/blueprints${queryString(params)}`),
  generate: (
    projectId: string,
    body: { title?: string; ideaId?: string; conceptId?: string; includeNarrative?: boolean; sourceBlueprintId?: string },
    key?: string,
  ) => postWithIdempotency<GenerateBlueprintResultDto>(`/projects/${projectId}/blueprints`, body, key),
  get: (id: string) => apiFetch<BlueprintDto>(`/blueprints/${id}`),
};

/* ------------------------------------------------------------------ */
/* Collaboration                                                       */
/* ------------------------------------------------------------------ */

export const commentsApi = {
  list: (projectId: string, params: ListParams = {}) =>
    apiFetch<CommentDto[]>(`/projects/${projectId}/comments${queryString(params)}`),
  create: (
    projectId: string,
    body: { targetType: CommentDto["targetType"]; targetId: string; body: string; parentCommentId?: string | null },
  ) => apiFetch<CommentDto>(`/projects/${projectId}/comments`, { method: "POST", body }),
  update: (id: string, body: { body: string }) => apiFetch<CommentDto>(`/comments/${id}`, { method: "PATCH", body }),
  remove: (id: string) => apiFetch<void>(`/comments/${id}`, { method: "DELETE" }),
};

export const activityApi = {
  list: (projectId: string, params: ListParams = {}) =>
    apiFetch<ActivityEntryDto[]>(`/projects/${projectId}/activity${queryString(params)}`),
  summary: (projectId: string, days = 7) =>
    apiFetch<ActivitySummaryDto>(`/projects/${projectId}/activity/summary${queryString({ days })}`),
  contributors: (projectId: string) =>
    apiFetch<ContributorSummaryDto[]>(`/projects/${projectId}/contributors`),
};

/* ------------------------------------------------------------------ */
/* Assistant                                                           */
/* ------------------------------------------------------------------ */

export const assistantApi = {
  ask: (projectId: string, body: { question: string; ideaId?: string }, key?: string) =>
    postWithIdempotency<AssistantAnswerResultDto>(`/projects/${projectId}/assistant`, body, key),
  history: (projectId: string, params: ListParams = {}) =>
    apiFetch<AssistantQueryDto[]>(`/projects/${projectId}/assistant${queryString(params)}`),
};

/* Re-export shared result type for services. */
export type { ApiResult };
