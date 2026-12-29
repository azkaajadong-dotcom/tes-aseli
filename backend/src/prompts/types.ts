import type { z } from "zod";

/**
 * Prompt definition contract.
 *
 * Every prompt is version-controlled here and carries its identifier,
 * version, purpose, input/output specification, limitations and expected
 * response structure. Prompt versions are written to ai_usage_logs so each
 * AI output can be traced to the exact prompt that produced it.
 *
 * Prompts are internal: they are never returned to clients.
 */

export interface PromptDefinition<TSchema extends z.ZodType = z.ZodType> {
  /** Stable unique identifier, e.g. "idea.analysis". */
  id: string;
  /** Semantic version of the prompt text and output schema. */
  version: string;
  /** One-line purpose. */
  purpose: string;
  /** Human-readable description of the input the prompt expects. */
  inputSpec: string;
  /** Human-readable description of the expected output. */
  outputSpec: string;
  /** Known limitations / what the model must not claim. */
  limitations: string;
  /** System prompt text (internal). */
  system: string;
  /**
   * Zod schema validating the structured output. Used both to generate the
   * JSON schema for structured outputs and to validate the model response.
   */
  schema: TSchema;
  /** Temperature used for this prompt (lower = more deterministic). */
  temperature: number;
}

export interface RenderedPrompt<TSchema extends z.ZodType = z.ZodType> {
  promptId: string;
  promptVersion: string;
  system: string;
  schema: TSchema;
  temperature: number;
}
