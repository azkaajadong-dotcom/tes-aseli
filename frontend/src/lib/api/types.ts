/**
 * Backend API DTOs (response payloads) — mirrors backend/src/types/* and the
 * prompt output schemas. These are the wire shapes returned by `/api/backend/*`
 * and are converted to the frontend domain model by `./adapters`.
 *
 * Keep this file structural and dependency-free so it can be imported anywhere.
 */

export type Origin = "human" | "ai_suggestion";

/* ------------------------------------------------------------------ */
/* Auth & people                                                       */
/* ------------------------------------------------------------------ */

export interface AuthUserDto {
  id: string;
  email: string | null;
  emailConfirmed: boolean;
  createdAt: string;
}

export type AgeGroupDto = "under-13" | "13-17" | "18-plus";

export interface GuardianConsentDto {
  guardianName: string;
  confirmedAt: string;
}

export interface ProfileDto {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  ageGroup: AgeGroupDto | null;
  guardianConsent: GuardianConsentDto | null;
  createdAt: string;
  updatedAt: string;
}

export interface MeDto {
  user: AuthUserDto;
  profile: ProfileDto | null;
}

export interface RegisterResultDto {
  /**
   * Only present when a session was established immediately (confirmation
   * disabled). Confirmation-required signups return the same uniform shape
   * for new and existing emails — no user id is exposed.
   */
  user: AuthUserDto | null;
  requiresEmailConfirmation: boolean;
  sessionEstablished: boolean;
}

export interface AccountDeletionImpactDto {
  ownedProjects: Array<{ id: string; name: string; memberCount: number }>;
  collaborativeProjects: Array<{ id: string; name: string; role: string }>;
  ownedCount: number;
  collaborativeCount: number;
}

export interface ConfirmAuthResultDto {
  /** Frontend route to continue to: "/reset-password" or "/dashboard". */
  next: string;
  recovery: boolean;
  user: AuthUserDto;
}

export interface LoginResultDto {
  user: AuthUserDto;
}

export type ProjectRole = "owner" | "admin" | "editor" | "viewer";

export interface ProjectMemberDto {
  id: string;
  projectId: string;
  userId: string;
  role: ProjectRole;
  invitedBy: string | null;
  createdAt: string;
  updatedAt: string;
  profile: { displayName: string; avatarUrl: string | null } | null;
}

/* ------------------------------------------------------------------ */
/* Projects                                                            */
/* ------------------------------------------------------------------ */

export type ProjectStatus = "draft" | "active" | "archived";

export interface ProjectDto {
  id: string;
  ownerId: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectWithRoleDto extends ProjectDto {
  role: ProjectRole;
}

/* ------------------------------------------------------------------ */
/* Ideas & analyses                                                    */
/* ------------------------------------------------------------------ */

export type IdeaStatus = "draft" | "active" | "archived";

export interface IdeaDto {
  id: string;
  projectId: string;
  createdBy: string | null;
  title: string;
  rawIdea: string;
  problemDescription: string | null;
  targetUsers: string | null;
  status: IdeaStatus;
  currentVersion: number;
  analysis: unknown | null;
  analysisModel: string | null;
  analysisPromptVersion: string | null;
  analysisGeneratedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IdeaVersionDto {
  id: string;
  ideaId: string;
  versionNumber: number;
  title: string;
  rawIdea: string;
  problemDescription: string | null;
  targetUsers: string | null;
  changeSummary: string | null;
  createdBy: string | null;
  createdAt: string;
}

export type IdeaAnalysisType = "idea_analysis" | "problem_identification" | "idea_dna";
export type IdeaAnalysisReviewStatus = "unreviewed" | "accepted" | "rejected" | "revised";

export interface AnalysisProvenanceDto {
  providedByUser: string[];
  aiInferences: string[];
  unknowns: string[];
  needsValidation: string[];
}

export interface IdeaAnalysisOutputDto {
  summary: string;
  purpose: string;
  problemSpace: string;
  targetAudience: string[];
  keyCharacteristics: string[];
  potentialStrengths: string[];
  assumptionsToValidate: string[];
  uncertainties: string[];
  explorationQuestions: string[];
  provenance: AnalysisProvenanceDto;
}

export interface IdeaDnaAttributeDto {
  attribute: string;
  description: string;
  basis: "user_provided" | "ai_interpretation";
}

export interface IdeaDnaOutputDto {
  corePurpose: string;
  fundamentalMechanism: string;
  keyAttributes: IdeaDnaAttributeDto[];
  functionalCharacteristics: IdeaDnaAttributeDto[];
  experientialCharacteristics: IdeaDnaAttributeDto[];
  underlyingPrinciples: string[];
  differentiatingElements: string[];
  constraints: string[];
  dependencies: string[];
  creativeOpportunities: string[];
  transformationDirections: string[];
  provenance: AnalysisProvenanceDto;
}

export interface ProblemIdentificationOutputDto {
  coreProblem: string;
  problemStatement: string;
  problemContext: string;
  affectedGroups: Array<{ group: string; description: string }>;
  painPoints: Array<{ painPoint: string; affectedGroup: string; description: string }>;
  rootCauseHypotheses: Array<{ hypothesis: string; rationale: string; confidence: "low" | "medium" | "high" }>;
  evidence: Array<{ claim: string; source: string | null; supportStrength: "none" | "weak" | "moderate" | "strong"; notes: string }>;
  assumptions: Array<{ assumption: string; rationale: string }>;
  severity: { level: "unknown" | "low" | "medium" | "high" | "critical"; rationale: string };
  problemGaps: string[];
  validationQuestions: string[];
  confidence: { level: "low" | "medium" | "high"; rationale: string };
  limitations: string[];
  provenance: AnalysisProvenanceDto;
}

interface AnalysisRunBaseDto {
  id: string;
  projectId: string;
  ideaId: string;
  ideaVersionId: string;
  ideaVersionNumber: number | null;
  createdBy: string | null;
  analysisType: IdeaAnalysisType;
  origin: "ai_suggestion";
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string | null;
  corrected: boolean;
  validationStatus: "schema_validated";
  reviewStatus: IdeaAnalysisReviewStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface IdeaAnalysisRunDto extends AnalysisRunBaseDto {
  analysisType: "idea_analysis";
  output: IdeaAnalysisOutputDto;
}

export interface ProblemIdentificationRunDto extends AnalysisRunBaseDto {
  analysisType: "problem_identification";
  output: ProblemIdentificationOutputDto;
}

export interface IdeaDnaRunDto extends AnalysisRunBaseDto {
  analysisType: "idea_dna";
  output: IdeaDnaOutputDto;
}

export type AnyAnalysisRunDto = IdeaAnalysisRunDto | ProblemIdentificationRunDto | IdeaDnaRunDto;

export interface AnalysisRunResultDto<T extends AnyAnalysisRunDto = AnyAnalysisRunDto> {
  analysis: T;
  replay: boolean;
}

export interface AnalysisReviewDto {
  id: string;
  projectId: string;
  ideaId: string;
  analysisId: string;
  analysisType: IdeaAnalysisType;
  reviewerId: string | null;
  decision: "accepted" | "rejected" | "revision_requested";
  rationale: string;
  createdAt: string;
}

export interface AnalysisReviewResultDto {
  review: AnalysisReviewDto;
  reviewStatus: IdeaAnalysisReviewStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

/* ------------------------------------------------------------------ */
/* References & extracted elements                                     */
/* ------------------------------------------------------------------ */

export type ReferenceStatus = "suggested" | "approved" | "rejected";

export interface ReferenceDto {
  id: string;
  projectId: string;
  ideaId: string | null;
  createdBy: string | null;
  title: string;
  sourceType: string;
  sourceUrl: string | null;
  author: string | null;
  publication: string | null;
  publishedAt: string | null;
  summary: string | null;
  relevanceExplanation: string | null;
  status: ReferenceStatus;
  origin: Origin;
  sourceSuggestionId: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExtractedElementDto {
  id: string;
  referenceId: string;
  projectId: string;
  label: string;
  elementType: string;
  content: string;
  rationale: string | null;
  sourceExcerpt: string | null;
  extractionRunId: string | null;
  origin: Origin;
  approvedBy: string | null;
  approvedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContentApprovalDto {
  id: string;
  projectId: string;
  entityType: "concept" | "extracted_element";
  entityId: string;
  reviewerId: string | null;
  decision: "approved" | "rejected" | "invalidated";
  rationale: string;
  createdAt: string;
}

export interface ContentApprovalResultDto {
  approval: ContentApprovalDto;
  approvedBy: string | null;
  approvedAt: string | null;
}

export interface ReferenceSuggestionDto {
  id: string;
  projectId: string;
  ideaId: string | null;
  createdBy: string | null;
  discoveryRunId: string;
  title: string;
  sourceType: string;
  relevanceExplanation: string;
  searchKeywords: string[];
  whatToLookFor: string;
  verificationSteps: string[];
  createdAt: string;
}

export interface DiscoverReferencesResultDto {
  runId: string;
  searchKeywords: string[];
  suggestions: ReferenceSuggestionDto[];
  replay: boolean;
  corrected: boolean;
}

/** One stored discovery run (GET /projects/:id/references/discover/runs). */
export interface ReferenceDiscoveryRunDto {
  id: string;
  discoveryRunId: string;
  ideaId: string | null;
  createdAt: string;
  searchKeywords: string[];
  instructions: string | null;
  requestedCount: number | null;
  suggestionCount: number;
}

export interface ReferenceDiscoveryRunListDto {
  runs: ReferenceDiscoveryRunDto[];
  hasMore: boolean;
}

export interface ReferenceExtractionDto {
  id: string;
  projectId: string;
  referenceId: string;
  createdBy: string | null;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string | null;
  corrected: boolean;
  validationStatus: "schema_validated";
  inputSource: "user_text" | "reference_summary";
  inputSnapshot: Record<string, unknown>;
  extractedCount: number;
  rejectedCount: number;
  output: { elements: Array<{ label: string; elementType: string; content: string; rationale: string; sourceExcerpt: string }> };
  createdAt: string;
}

export interface ExtractElementsResultDto {
  extraction: ReferenceExtractionDto;
  elements: ExtractedElementDto[];
  replay: boolean;
  corrected: boolean;
}

export interface ElementTransformationRunDto {
  id: string;
  projectId: string;
  elementId: string;
  createdBy: string | null;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string | null;
  corrected: boolean;
  validationStatus: "schema_validated";
  origin: "ai_suggestion";
  inputSnapshot: Record<string, unknown>;
  output: {
    originalCharacteristic: string;
    proposedTransformation: string;
    opportunities: Array<{
      title: string;
      description: string;
      rationale: string;
      exampleApplication: string;
      risks: string[];
      constraints: string;
    }>;
    risksAndLimitations: string[];
    constraints: string;
    couldInspireConcept: string;
    provenance: AnalysisProvenanceDto;
  };
  createdAt: string;
}

export interface ProposeTransformationResultDto {
  transformation: ElementTransformationRunDto;
  replay: boolean;
  corrected: boolean;
}

/* ------------------------------------------------------------------ */
/* Concepts, branches, decisions                                       */
/* ------------------------------------------------------------------ */

export type ConceptStatus = "draft" | "active" | "archived";

export interface ConceptDto {
  id: string;
  projectId: string;
  ideaId: string | null;
  parentConceptId: string | null;
  createdBy: string | null;
  title: string;
  description: string;
  differences: string | null;
  benefits: string | null;
  limitations: string | null;
  nextSteps: string | null;
  status: ConceptStatus;
  origin: Origin;
  generationModel: string | null;
  generationPromptVersion: string | null;
  generationInstructions: string | null;
  generationRunId: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConceptGenerationResultDto {
  runId: string;
  concepts: ConceptDto[];
  corrected: boolean;
  replay: boolean;
}

export interface ConceptBranchDto {
  id: string;
  projectId: string;
  sourceConceptId: string;
  targetConceptId: string;
  branchReason: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface BranchCreationResultDto {
  branch: ConceptBranchDto;
  targetConceptId: string;
  createdConcept: boolean;
}

export interface ConceptCompareResultDto {
  projectId: string;
  concepts: Array<{
    id: string;
    title: string;
    description: string;
    differences: string | null;
    benefits: string | null;
    limitations: string | null;
    nextSteps: string | null;
    status: ConceptStatus;
    parentConceptId: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
}

export interface DecisionDto {
  id: string;
  projectId: string;
  conceptId: string | null;
  decidedBy: string | null;
  title: string;
  rationale: string;
  outcome: string | null;
  decidedAt: string;
  createdAt: string;
}

export interface ConceptSelectionDto {
  id: string;
  projectId: string;
  ideaId: string;
  conceptId: string;
  selectedBy: string | null;
  reason: string;
  createdAt: string;
}

export interface SelectionResultDto {
  selection: ConceptSelectionDto;
  decision: DecisionDto;
}

export interface EvaluationSuggestionRunDto {
  id: string;
  projectId: string;
  conceptId: string;
  ideaId: string | null;
  createdBy: string | null;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string | null;
  corrected: boolean;
  validationStatus: "schema_validated";
  inputSnapshot: Record<string, unknown>;
  output: {
    suggestions: Array<{
      evaluationType: string;
      title: string;
      content: string;
      assumptions: string[];
      limitations: string[];
      questionsToValidate: string[];
      confidence: { level: "low" | "medium" | "high"; rationale: string };
    }>;
    provenance: AnalysisProvenanceDto;
  };
  createdAt: string;
}

export interface SuggestEvaluationsResultDto {
  run: EvaluationSuggestionRunDto;
  evaluations: EvaluationDto[];
  replay: boolean;
  corrected: boolean;
}

/* ------------------------------------------------------------------ */
/* Evaluations, evidence, assumptions, criteria                        */
/* ------------------------------------------------------------------ */

export type EvaluationType = "feasibility" | "user_feedback" | "testing" | "risk" | "sustainability" | "improvement";
export type DataClassification = "verified_fact" | "user_provided" | "assumption" | "ai_prediction";
export type ValidationOutcome = "validated" | "partially_validated" | "invalidated" | "inconclusive";
export type EvidenceType = "user_test" | "measurement" | "external_source" | "observation" | "other";
export type EvidenceStance = "supports" | "contradicts" | "mixed" | "unclear";
export type EvidenceVerificationStatus = "unverified" | "verified" | "disputed";
export type AssumptionStatus = "unverified" | "supported" | "refuted" | "inconclusive";

export interface EvaluationCriterionDto {
  id: string;
  projectId: string;
  createdBy: string | null;
  name: string;
  description: string | null;
  evaluationType: EvaluationType | null;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluationDto {
  id: string;
  projectId: string;
  conceptId: string | null;
  ideaId: string | null;
  ideaVersionId: string | null;
  criterionId: string | null;
  evaluationType: EvaluationType;
  dataClassification: DataClassification;
  validationOutcome: ValidationOutcome | null;
  title: string;
  content: string;
  score: number | null;
  sourceModel: string | null;
  sourceUrl: string | null;
  suggestionRunId: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceRecordDto {
  id: string;
  projectId: string;
  evaluationId: string | null;
  conceptId: string | null;
  ideaId: string | null;
  evidenceType: EvidenceType;
  stance: EvidenceStance;
  title: string;
  description: string;
  provenance: string;
  sourceUrl: string | null;
  collectedBy: string | null;
  collectedAt: string;
  verificationStatus: EvidenceVerificationStatus;
  verifiedBy: string | null;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceDecisionResultDto {
  evidence: EvidenceRecordDto;
  note: string | null;
}

export interface AssumptionDto {
  id: string;
  projectId: string;
  ideaId: string | null;
  conceptId: string | null;
  createdBy: string | null;
  statement: string;
  origin: Origin;
  status: AssumptionStatus;
  validationRationale: string | null;
  validatedBy: string | null;
  validatedAt: string | null;
  evidenceId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CompareEvaluationsResultDto {
  projectId: string;
  concepts: Array<{
    conceptId: string;
    title: string;
    evaluationCount: number;
    scoreSummary: Array<{
      dataClassification: DataClassification;
      count: number;
      scoredCount: number;
      averageScore: number | null;
    }>;
    evaluations: Array<{
      id: string;
      evaluationType: EvaluationType;
      dataClassification: DataClassification;
      validationOutcome: ValidationOutcome | null;
      title: string;
      content: string;
      score: number | null;
      criterionId: string | null;
      createdAt: string;
    }>;
    evidence: Array<{
      id: string;
      stance: EvidenceStance;
      evidenceType: EvidenceType;
      verificationStatus: EvidenceVerificationStatus;
      title: string;
    }>;
  }>;
}

/* ------------------------------------------------------------------ */
/* Lineage                                                             */
/* ------------------------------------------------------------------ */

export type LineageNodeTypeDto =
  | "RAW_IDEA"
  | "REFERENCE"
  | "EXTRACTED_ELEMENT"
  | "TRANSFORMATION"
  | "CONCEPT"
  | "DECISION"
  | "EVIDENCE"
  | "EVALUATION"
  | "OUTCOME"
  | "ANALYSIS";

export type LineageEdgeTypeDto =
  | "DERIVED_FROM"
  | "INSPIRED_BY"
  | "EXTRACTED_FROM"
  | "TRANSFORMED_INTO"
  | "SELECTED_AS"
  | "VALIDATED_BY"
  | "CONTRIBUTED_TO";

export interface LineageNodeDto {
  id: string;
  projectId: string;
  nodeType: LineageNodeTypeDto;
  label: string;
  description: string | null;
  refTable: string | null;
  refId: string | null;
  origin: Origin;
  approvalStatus: "pending" | "approved" | "rejected";
  actorId: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface LineageEdgeDto {
  id: string;
  projectId: string;
  sourceNodeId: string;
  targetNodeId: string;
  edgeType: LineageEdgeTypeDto;
  label: string | null;
  origin: Origin;
  approvalStatus: "pending" | "approved" | "rejected";
  actorId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface LineageGraphDto {
  projectId: string;
  nodes: LineageNodeDto[];
  edges: LineageEdgeDto[];
  truncated: boolean;
}

export interface LineagePathResultDto {
  projectId: string;
  nodes: LineageNodeDto[];
  edges: LineageEdgeDto[];
  found: boolean;
  truncated: boolean;
}

/* ------------------------------------------------------------------ */
/* Blueprints                                                          */
/* ------------------------------------------------------------------ */

export interface BlueprintSnapshotDto {
  schemaVersion: "1.0";
  generatedAt: string;
  project: { id: string; name: string; description: string | null; status: string };
  originalIdea: {
    id: string;
    ideaVersionId: string | null;
    versionNumber: number | null;
    title: string;
    rawIdea: string;
    problemDescription: string | null;
    targetUsers: string | null;
    status: string;
  } | null;
  ideaVersions: Array<{ id: string; versionNumber: number; title: string; changeSummary: string | null; createdAt: string }>;
  problemDefinition: {
    analysisId: string;
    ideaVersionId: string;
    reviewStatus: string;
    coreProblem: string;
    problemStatement: string;
    problemContext: string;
    severity: string | null;
    confidence: string | null;
  } | null;
  ideaDna: {
    analysisId: string;
    ideaVersionId: string;
    reviewStatus: string;
    corePurpose: string;
    fundamentalMechanism: string;
    differentiatingElements: string[];
    transformationDirections: string[];
  } | null;
  analyses: Array<{ id: string; analysisType: string; ideaVersionId: string; reviewStatus: string; promptId: string; promptVersion: string; createdAt: string }>;
  referenceSources: Array<{ id: string; title: string; sourceType: string; sourceUrl: string | null; author: string | null; publication: string | null; status: string; origin: string }>;
  extractedElements: Array<{ id: string; referenceId: string; label: string; elementType: string; content: string; origin: string; extractionRunId: string | null }>;
  selectedConcept: {
    id: string;
    title: string;
    description: string;
    selectionId: string | null;
    selectedBy: string | null;
    selectedAt: string | null;
    reason: string | null;
  } | null;
  alternativeConcepts: Array<{ id: string; title: string; description: string; status: string; origin: string; generationRunId: string | null }>;
  keyDecisions: Array<{ id: string; conceptId: string | null; title: string; rationale: string; outcome: string | null; decidedBy: string | null; decidedAt: string }>;
  evaluationResults: Array<{
    id: string;
    conceptId: string | null;
    ideaId: string | null;
    evaluationType: string;
    dataClassification: string;
    validationOutcome: string | null;
    title: string;
    score: number | null;
    sourceModel: string | null;
    createdAt: string;
  }>;
  supportingEvidence: Array<{
    id: string;
    evaluationId: string | null;
    conceptId: string | null;
    evidenceType: string;
    stance: string;
    verificationStatus: string;
    title: string;
    provenance: string;
    collectedAt: string;
  }>;
  assumptions: Array<{ id: string; statement: string; status: string; validationRationale: string | null; origin: string }>;
  unresolvedQuestions: Array<{ source: "problem_identification" | "idea_dna"; analysisId: string; question: string }>;
  creativeLineageSummary: {
    nodeCount: number;
    edgeCount: number;
    nodeTypes: Record<string, number>;
    nodes: Array<{ id: string; nodeType: string; label: string; origin: string; approvalStatus: string; refTable: string | null; refId: string | null }>;
    edges: Array<{ id: string; sourceNodeId: string; targetNodeId: string; edgeType: string; origin: string; approvalStatus: string }>;
  };
  missing: string[];
  sourceRefs: Array<{ table: string; id: string; note?: string }>;
}

export interface BlueprintNarrativeDto {
  output: {
    executiveSummary: string;
    valueProposition: string;
    functionalOverview: string;
    technicalConsiderations: string;
    risksAndLimitations: string[];
    assumptions: string[];
    unresolvedQuestions: string[];
    recommendedNextSteps: string[];
    provenance: AnalysisProvenanceDto;
  };
  modelId: string;
  promptId: string;
  promptVersion: string;
  corrected: boolean;
  requestGroupId: string | null;
}

export interface BlueprintDto {
  id: string;
  projectId: string;
  ideaId: string | null;
  conceptId: string | null;
  sourceBlueprintId: string | null;
  title: string;
  version: number;
  generationType: "ai" | "manual";
  content: { snapshot: BlueprintSnapshotDto; narrative: BlueprintNarrativeDto | null };
  generationModel: string | null;
  generationPromptVersion: string | null;
  requestGroupId: string | null;
  corrected: boolean;
  snapshotHash: string | null;
  sourceGeneratedAt: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GenerateBlueprintResultDto {
  blueprint: BlueprintDto;
  replay: boolean;
}

/* ------------------------------------------------------------------ */
/* Collaboration                                                       */
/* ------------------------------------------------------------------ */

export type CommentTargetType =
  | "project"
  | "idea"
  | "reference"
  | "extracted_element"
  | "concept"
  | "evaluation"
  | "evidence"
  | "blueprint";

export interface CommentDto {
  id: string;
  projectId: string;
  targetType: CommentTargetType;
  targetId: string;
  parentCommentId: string | null;
  authorId: string;
  author: { displayName: string; avatarUrl: string | null } | null;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityEntryDto {
  id: string;
  projectId: string;
  actorId: string | null;
  actor: { displayName: string; avatarUrl: string | null } | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ContributorSummaryDto {
  userId: string;
  displayName: string | null;
  role: ProjectRole;
  activityCount: number;
  commentCount: number;
  decisionCount: number;
  lastActiveAt: string | null;
}

export interface ActivitySummaryDto {
  projectId: string;
  since: string;
  total: number;
  latestActivityAt: string | null;
  byAction: Array<{ action: string; count: number }>;
  byActor: Array<{ actorId: string; displayName: string | null; count: number }>;
}

/* ------------------------------------------------------------------ */
/* Assistant                                                           */
/* ------------------------------------------------------------------ */

export interface AssistantQueryDto {
  id: string;
  projectId: string;
  ideaId: string | null;
  createdBy: string | null;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string | null;
  corrected: boolean;
  validationStatus: "schema_validated";
  question: string;
  output: {
    answer: string;
    citations: Array<{ sourceType: string; sourceId: string; note: string }>;
    limitations: string[];
    confidence: { level: "low" | "medium" | "high"; rationale: string };
  };
  rejectedCitations: number;
  contextIncluded: Record<string, number>;
  contextTruncated: boolean;
  createdAt: string;
}

export interface AssistantAnswerResultDto {
  query: AssistantQueryDto;
  replay: boolean;
}
