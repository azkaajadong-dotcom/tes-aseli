import type { BlueprintNarrativeOutput } from "@/prompts/blueprint/blueprint-generation.prompt";

/**
 * Domain types for Phase 7 — innovation blueprints.
 *
 * A blueprint is an immutable, versioned snapshot assembled from actual stored
 * project records. Every section carries its source record ids; sections with
 * no recorded data are listed in `missing` instead of being filled with
 * speculation. An optional AI narrative (`narrative`, generation_type = 'ai')
 * is grounded strictly in the snapshot.
 */

export interface BlueprintSourceRef {
  table: string;
  id: string;
  note?: string;
}

export interface BlueprintSnapshot {
  schemaVersion: "1.0";
  generatedAt: string;
  project: {
    id: string;
    name: string;
    description: string | null;
    status: string;
  };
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
  ideaVersions: Array<{
    id: string;
    versionNumber: number;
    title: string;
    changeSummary: string | null;
    createdAt: string;
  }>;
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
  analyses: Array<{
    id: string;
    analysisType: string;
    ideaVersionId: string;
    reviewStatus: string;
    promptId: string;
    promptVersion: string;
    createdAt: string;
  }>;
  referenceSources: Array<{
    id: string;
    title: string;
    sourceType: string;
    sourceUrl: string | null;
    author: string | null;
    publication: string | null;
    status: string;
    origin: string;
  }>;
  extractedElements: Array<{
    id: string;
    referenceId: string;
    label: string;
    elementType: string;
    content: string;
    origin: string;
    extractionRunId: string | null;
  }>;
  selectedConcept: {
    id: string;
    title: string;
    description: string;
    selectionId: string | null;
    selectedBy: string | null;
    selectedAt: string | null;
    reason: string | null;
  } | null;
  alternativeConcepts: Array<{
    id: string;
    title: string;
    description: string;
    status: string;
    origin: string;
    generationRunId: string | null;
  }>;
  keyDecisions: Array<{
    id: string;
    conceptId: string | null;
    title: string;
    rationale: string;
    outcome: string | null;
    decidedBy: string | null;
    decidedAt: string;
  }>;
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
  assumptions: Array<{
    id: string;
    statement: string;
    status: string;
    validationRationale: string | null;
    origin: string;
  }>;
  unresolvedQuestions: Array<{
    source: "problem_identification" | "idea_dna";
    analysisId: string;
    question: string;
  }>;
  creativeLineageSummary: {
    nodeCount: number;
    edgeCount: number;
    nodeTypes: Record<string, number>;
    nodes: Array<{
      id: string;
      nodeType: string;
      label: string;
      origin: string;
      approvalStatus: string;
      refTable: string | null;
      refId: string | null;
    }>;
    edges: Array<{
      id: string;
      sourceNodeId: string;
      targetNodeId: string;
      edgeType: string;
      origin: string;
      approvalStatus: string;
    }>;
  };
  /** Sections with no recorded data; the narrative must not fill these as fact. */
  missing: string[];
  /** Source ids/versions used to build this snapshot. */
  sourceRefs: BlueprintSourceRef[];
}

export interface BlueprintNarrative {
  output: BlueprintNarrativeOutput;
  modelId: string;
  promptId: string;
  promptVersion: string;
  corrected: boolean;
  requestGroupId: string | null;
}

export interface BlueprintContent {
  snapshot: BlueprintSnapshot;
  narrative: BlueprintNarrative | null;
}

export interface Blueprint {
  id: string;
  projectId: string;
  ideaId: string | null;
  conceptId: string | null;
  sourceBlueprintId: string | null;
  title: string;
  version: number;
  generationType: "ai" | "manual";
  content: BlueprintContent;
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

export interface BlueprintListResult {
  blueprints: Blueprint[];
  total: number;
}

export interface GenerateBlueprintResult {
  blueprint: Blueprint;
  replay: boolean;
}
