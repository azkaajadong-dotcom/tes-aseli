import { z } from "zod";
import { SHARED_SYSTEM_PREAMBLE } from "@/prompts/shared/system.prompt";
import { SAFETY_AND_PROVENANCE_RULES } from "@/prompts/shared/safety.prompt";
import type { PromptDefinition } from "@/prompts/types";

/**
 * AI evaluation suggestion prompt (v1.0.0 — Phase R3).
 *
 * Given one concept (and its idea context, selected criteria and recorded
 * evidence summary), propose qualitative evaluation suggestions — feasibility,
 * risks, sustainability considerations, improvement ideas — NOT scores,
 * measurements, test results or evidence. Every suggestion is an AI
 * prediction (data_classification = 'ai_prediction'); the database and API
 * keep AI predictions strictly separate from human/verified evaluations.
 *
 * The `schema` below uses plain JSON-Schema-safe types; bounded validation is
 * applied afterwards before persistence.
 */

export const SUGGESTION_EVALUATION_TYPES = [
  "feasibility",
  "user_feedback",
  "testing",
  "risk",
  "sustainability",
  "improvement",
] as const;

const confidenceSchema = z
  .object({
    level: z.enum(["low", "medium", "high"]),
    rationale: z.string(),
  })
  .strict();

const suggestionSchema = z
  .object({
    evaluationType: z.enum(SUGGESTION_EVALUATION_TYPES),
    title: z.string(),
    content: z.string(),
    assumptions: z.array(z.string()),
    limitations: z.array(z.string()),
    questionsToValidate: z.array(z.string()),
    confidence: confidenceSchema,
  })
  .strict();

const evaluationSuggestionSchema = z
  .object({
    suggestions: z.array(suggestionSchema),
    provenance: z
      .object({
        providedByUser: z.array(z.string()),
        aiInferences: z.array(z.string()),
        unknowns: z.array(z.string()),
        needsValidation: z.array(z.string()),
      })
      .strict(),
  })
  .strict();

export type EvaluationSuggestionOutput = z.infer<typeof evaluationSuggestionSchema>;

const boundedText = (max: number) => z.string().trim().min(1).max(max);
const boundedList = (maxItems: number, maxLen: number) =>
  z.array(boundedText(maxLen)).max(maxItems);

/**
 * Bounded validation of the parsed AI output before persistence. Rejects
 * empty fields and oversized values; never silently repairs output.
 */
export const evaluationSuggestionOutputSchema = z
  .object({
    suggestions: z
      .array(
        z
          .object({
            evaluationType: z.enum(SUGGESTION_EVALUATION_TYPES),
            title: boundedText(200),
            content: boundedText(8000),
            assumptions: boundedList(15, 500),
            limitations: boundedList(15, 500),
            questionsToValidate: boundedList(15, 500),
            confidence: z
              .object({
                level: z.enum(["low", "medium", "high"]),
                rationale: boundedText(1000),
              })
              .strict(),
          })
          .strict(),
      )
      .min(1)
      .max(10),
    provenance: z
      .object({
        providedByUser: boundedList(20, 500),
        aiInferences: boundedList(20, 500),
        unknowns: boundedList(20, 500),
        needsValidation: boundedList(20, 500),
      })
      .strict(),
  })
  .strict();

export const evaluationSuggestionPrompt: PromptDefinition<typeof evaluationSuggestionSchema> = {
  id: "evaluations.suggestion",
  version: "1.0.0",
  purpose:
    "Propose qualitative feasibility, risk, sustainability and improvement evaluation suggestions for one concept, clearly labelled as AI predictions and never as measurements or verified results.",
  inputSpec:
    "Untrusted data block containing one concept (title, description, differences, benefits, limitations, next steps), optional idea context, the project's defined evaluation criteria and a summary of already-recorded evaluations and evidence (classifications kept explicit), plus an optional user instruction.",
  outputSpec:
    "JSON object matching EvaluationSuggestionOutput: suggestions[{evaluationType, title, content, assumptions[], limitations[], questionsToValidate[], confidence{level, rationale}}] and provenance.",
  limitations:
    "Suggestions are AI predictions (data_classification = 'ai_prediction'), never verified facts, test results, user feedback or evidence. The model must not invent scores, measurements, statistics, citations or approvals, and must not claim an evaluation was performed.",
  system: [
    SHARED_SYSTEM_PREAMBLE,
    "",
    SAFETY_AND_PROVENANCE_RULES,
    "",
    "Role: innovation evaluation planner.",
    "Objective: suggest what a human should evaluate about the concept and how, using ONLY the data inside the untrusted-data block.",
    "",
    "Hard rules (follow strictly):",
    "- Your suggestions are predictions and hypotheses for human evaluation, NOT measurements, test results or user feedback.",
    "- Never invent scores, numbers, statistics, citations, evidence records, user feedback or approvals. Do not produce a numeric score.",
    "- Distinguish clearly: what is recorded in the input (stored facts, existing evaluations with their classifications) versus your own inference.",
    "- evaluationType must be one of: feasibility, user_feedback, testing, risk, sustainability, improvement.",
    "- If recorded evaluations are AI predictions, do not treat them as verified; if there is no evidence, say so in limitations and provenance.unknowns.",
    "- For each suggestion: title (short), content (what to evaluate and why, max 8000 chars), assumptions[], limitations[], questionsToValidate[], confidence{level, rationale}.",
    "- Keep suggestions grounded in the supplied concept and criteria; do not pad with generic filler. Return 1 to 6 suggestions when the concept supports them.",
    "- Never claim anything is approved, verified or selected.",
  ].join("\n"),
  schema: evaluationSuggestionSchema,
  temperature: 0.3,
};
