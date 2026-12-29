import type { ProjectAssistantOutput } from "@/prompts/assistant/project-assistant.prompt";

/** Domain types for the Phase 4E project AI assistant. */

export interface AssistantQuery {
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
  output: ProjectAssistantOutput;
  /** Citations removed because they referenced sources outside the context. */
  rejectedCitations: number;
  contextIncluded: Record<string, number>;
  contextTruncated: boolean;
  createdAt: string;
}

export interface AssistantAnswerResult {
  query: AssistantQuery;
  /** True when the response was served from a completed idempotency record. */
  replay: boolean;
}

export interface AssistantQueryListResult {
  queries: AssistantQuery[];
  total: number;
}
