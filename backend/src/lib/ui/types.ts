/**
 * Shared UI-side view types for API payloads (mirroring the domain types).
 * Kept structural and minimal so each component can narrow what it needs.
 */

export interface ProjectView {
  id: string;
  ownerId: string;
  name: string;
  description: string | null;
  status: string;
  role: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemberView {
  id: string;
  userId: string;
  role: string;
  createdAt: string;
  profile: { displayName: string; avatarUrl: string | null } | null;
}

export interface IdeaView {
  id: string;
  projectId: string;
  title: string;
  rawIdea: string;
  problemDescription: string | null;
  targetUsers: string | null;
  status: string;
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface IdeaVersionView {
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

export interface AnalysisRunView {
  id: string;
  ideaId: string;
  ideaVersionId: string;
  ideaVersionNumber: number | null;
  createdBy: string | null;
  analysisType: string;
  origin: string;
  promptId: string;
  promptVersion: string;
  modelId: string;
  corrected: boolean;
  reviewStatus: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  output: Record<string, unknown>;
}

export interface ReviewView {
  id: string;
  analysisId: string;
  reviewerId: string | null;
  decision: string;
  rationale: string;
  createdAt: string;
}

export interface ConceptView {
  id: string;
  projectId: string;
  ideaId: string | null;
  parentConceptId: string | null;
  title: string;
  description: string;
  differences: string | null;
  benefits: string | null;
  limitations: string | null;
  nextSteps: string | null;
  status: string;
  origin: string;
  generationModel: string | null;
  generationPromptVersion: string | null;
  generationRunId: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DecisionView {
  id: string;
  conceptId: string | null;
  decidedBy: string | null;
  title: string;
  rationale: string;
  outcome: string | null;
  decidedAt: string;
}

export interface ReferenceView {
  id: string;
  projectId: string;
  ideaId: string | null;
  title: string;
  sourceType: string;
  sourceUrl: string | null;
  author: string | null;
  publication: string | null;
  publishedAt: string | null;
  summary: string | null;
  relevanceExplanation: string | null;
  status: string;
  origin: string;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ElementView {
  id: string;
  referenceId: string;
  projectId: string;
  label: string;
  elementType: string;
  content: string;
  rationale: string | null;
  sourceExcerpt: string | null;
  extractionRunId: string | null;
  origin: string;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
}

export interface EvaluationView {
  id: string;
  projectId: string;
  conceptId: string | null;
  ideaId: string | null;
  ideaVersionId: string | null;
  criterionId: string | null;
  evaluationType: string;
  dataClassification: string;
  validationOutcome: string | null;
  title: string;
  content: string;
  score: number | null;
  sourceModel: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface EvaluationCriterionView {
  id: string;
  name: string;
  description: string | null;
  evaluationType: string | null;
}

export interface EvidenceView {
  id: string;
  projectId: string;
  evaluationId: string | null;
  conceptId: string | null;
  ideaId: string | null;
  evidenceType: string;
  stance: string;
  title: string;
  description: string;
  provenance: string;
  sourceUrl: string | null;
  collectedBy: string | null;
  collectedAt: string;
  verificationStatus: string;
  verifiedBy: string | null;
  verifiedAt: string | null;
}

export interface AssumptionView {
  id: string;
  projectId: string;
  ideaId: string | null;
  conceptId: string | null;
  statement: string;
  status: string;
  validationRationale: string | null;
  validatedBy: string | null;
  validatedAt: string | null;
  evidenceId: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface LineageNodeView {
  id: string;
  nodeType: string;
  label: string;
  description: string | null;
  refTable: string | null;
  refId: string | null;
  origin: string;
  approvalStatus: string;
  actorId: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface LineageEdgeView {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  edgeType: string;
  label: string | null;
  origin: string;
  approvalStatus: string;
  createdAt: string;
}

export interface BlueprintView {
  id: string;
  projectId: string;
  ideaId: string | null;
  conceptId: string | null;
  sourceBlueprintId: string | null;
  title: string;
  version: number;
  generationType: string;
  generationModel: string | null;
  generationPromptVersion: string | null;
  snapshotHash: string | null;
  sourceGeneratedAt: string;
  createdBy: string | null;
  createdAt: string;
  content: {
    snapshot: {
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
      } | null;
      selectedConcept: { id: string; title: string; description: string } | null;
      alternativeConcepts: Array<{ id: string; title: string; status: string; origin: string }>;
      problemDefinition: { analysisId: string; ideaVersionId: string; reviewStatus: string; coreProblem: string; problemStatement: string; problemContext: string; severity: string | null; confidence: string | null } | null;
      ideaDna: { analysisId: string; ideaVersionId: string; reviewStatus: string; corePurpose: string; fundamentalMechanism: string; differentiatingElements: string[]; transformationDirections: string[] } | null;
      referenceSources: Array<{ id: string; title: string; status: string; origin: string }>;
      extractedElements: Array<{ id: string; label: string; elementType: string }>;
      keyDecisions: Array<{ id: string; title: string; rationale: string; outcome: string | null }>;
      evaluationResults: Array<{ id: string; title: string; dataClassification: string; score: number | null }>;
      supportingEvidence: Array<{ id: string; title: string; stance: string; verificationStatus: string }>;
      assumptions: Array<{ id: string; statement: string; status: string }>;
      unresolvedQuestions: Array<{ question: string; source: string }>;
      creativeLineageSummary: { nodeCount: number; edgeCount: number; nodeTypes: Record<string, number> };
      missing: string[];
      sourceRefs: Array<{ table: string; id: string }>;
    };
    narrative: {
      output: {
        executiveSummary: string;
        valueProposition: string;
        functionalOverview: string;
        technicalConsiderations: string;
        risksAndLimitations: string[];
        assumptions: string[];
        unresolvedQuestions: string[];
        recommendedNextSteps: string[];
        provenance: {
          providedByUser: string[];
          aiInferences: string[];
          unknowns: string[];
          needsValidation: string[];
        };
      };
      modelId: string;
      promptVersion: string;
    } | null;
  };
}

export interface AssistantQueryView {
  id: string;
  ideaId: string | null;
  createdBy: string | null;
  modelId: string;
  question: string;
  rejectedCitations: number;
  contextTruncated: boolean;
  createdAt: string;
  output: {
    answer: string;
    citations: Array<{ sourceType: string; sourceId: string; note: string }>;
    limitations: string[];
    confidence: { level: string; rationale: string };
  };
}

export interface ActivityView {
  id: string;
  actorId: string | null;
  actor: { displayName: string } | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ContributorView {
  userId: string;
  displayName: string | null;
  role: string;
  activityCount: number;
  commentCount: number;
  decisionCount: number;
  lastActiveAt: string | null;
}

export interface CommentView {
  id: string;
  targetType: string;
  targetId: string;
  parentCommentId: string | null;
  authorId: string;
  author: { displayName: string } | null;
  body: string;
  createdAt: string;
}

export interface ReferenceSuggestionView {
  id: string;
  ideaId: string | null;
  title: string;
  sourceType: string;
  relevanceExplanation: string;
  searchKeywords: string[];
  whatToLookFor: string;
  verificationSteps: string[];
  createdAt: string;
}

export interface ExtractionView {
  id: string;
  referenceId: string;
  inputSource: string;
  extractedCount: number;
  rejectedCount: number;
  createdAt: string;
  output: { elements: Array<{ label: string; elementType: string; content: string; rationale: string; sourceExcerpt: string }> };
}

export interface TransformationRunView {
  id: string;
  elementId: string;
  createdAt: string;
  output: {
    originalCharacteristic: string;
    proposedTransformation: string;
    opportunities: Array<{ title: string; description: string; rationale: string; exampleApplication: string; risks: string[]; constraints: string }>;
    risksAndLimitations: string[];
    constraints: string;
    couldInspireConcept: string;
    provenance: { providedByUser: string[]; aiInferences: string[]; unknowns: string[]; needsValidation: string[] };
  };
}
