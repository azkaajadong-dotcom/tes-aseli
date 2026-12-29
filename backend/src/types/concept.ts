import type { ConceptStatus } from "@/schemas/concept.schema";
import type { LineageOrigin } from "@/types/common";

/** Domain types for concepts, branches, decisions and selections. */

export interface Concept {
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
  origin: LineageOrigin;
  generationModel: string | null;
  generationPromptVersion: string | null;
  generationInstructions: string | null;
  /** Set for AI-generated concepts (Phase 4D); links to concept_generation_runs. */
  generationRunId: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConceptListResult {
  concepts: Concept[];
  total: number;
}

/** A single AI-generated alternative persisted by a generation run. */
export interface ConceptGenerationRun {
  id: string;
  projectId: string;
  ideaId: string;
  ideaVersionId: string;
  createdBy: string | null;
  promptId: string;
  promptVersion: string;
  modelId: string;
  requestGroupId: string | null;
  corrected: boolean;
  validationStatus: "schema_validated";
  inputSources: Record<string, unknown>;
  output: unknown;
  createdAt: string;
}

export interface ConceptGenerationResult {
  runId: string;
  concepts: Concept[];
  /** True when the response was served from a completed idempotency record. */
  replay: boolean;
  corrected: boolean;
}
