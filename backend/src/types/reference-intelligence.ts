import type { ElementExtractionOutput } from "@/prompts/references/element-extraction.prompt";
import type { ReferenceDiscoveryOutput } from "@/prompts/references/reference-discovery.prompt";
import type { TransformationOpportunityOutput } from "@/prompts/references/transformation-opportunity.prompt";
import type { ExtractedElement } from "@/types/reference";

/**
 * Domain types for Phase 4C reference intelligence.
 *
 * - ReferenceExtraction: immutable ledger row of one AI element-extraction
 *   run on a reference.
 * - ReferenceDiscoveryRun / ReferenceSuggestion: immutable AI research leads.
 *   A suggestion is never a reference until a human creates a real reference
 *   with actual source information.
 * - ElementTransformationRun: immutable ledger row of one AI transformation
 *   opportunity run on an extracted element.
 */

export interface ReferenceExtraction {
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
  /** Elements removed because their sourceExcerpt was not grounded in the source. */
  rejectedCount: number;
  output: ElementExtractionOutput;
  createdAt: string;
}

export interface ExtractElementsResult {
  extraction: ReferenceExtraction;
  /** Persisted extracted elements (origin ai_suggestion) created by this run. */
  elements: ExtractedElement[];
  /** True when the response was served from a completed idempotency record. */
  replay: boolean;
  corrected: boolean;
}

export interface ReferenceExtractionListResult {
  extractions: ReferenceExtraction[];
  total: number;
}

export interface ReferenceDiscoveryRun {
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
  inputSnapshot: Record<string, unknown>;
  output: ReferenceDiscoveryOutput;
  createdAt: string;
}

export interface ReferenceSuggestion {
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

export interface DiscoverReferencesResult {
  runId: string;
  searchKeywords: string[];
  suggestions: ReferenceSuggestion[];
  replay: boolean;
  corrected: boolean;
}

/**
 * Summary of one stored reference-discovery run, used to scope the UI to a
 * single search (the latest run) without losing the immutable history.
 */
export interface ReferenceDiscoveryRunSummary {
  /** Same value as discoveryRunId (kept as `id` for list keying). */
  id: string;
  discoveryRunId: string;
  ideaId: string | null;
  createdAt: string;
  /** Keywords chosen by the model for this run (output.searchKeywords). */
  searchKeywords: string[];
  /** The user's search direction recorded in the run's input snapshot. */
  instructions: string | null;
  /** How many leads the user asked for (1..8), when recorded. */
  requestedCount: number | null;
  /** Number of persisted suggestions belonging to this run. */
  suggestionCount: number;
}

export interface ReferenceDiscoveryRunListResult {
  runs: ReferenceDiscoveryRunSummary[];
  hasMore: boolean;
}

export interface ReferenceSuggestionListResult {
  suggestions: ReferenceSuggestion[];
  total: number;
}

export interface ElementTransformationRun {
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
  output: TransformationOpportunityOutput;
  createdAt: string;
}

export interface ProposeTransformationResult {
  transformation: ElementTransformationRun;
  replay: boolean;
  corrected: boolean;
}

export interface ElementTransformationRunListResult {
  runs: ElementTransformationRun[];
  total: number;
}
