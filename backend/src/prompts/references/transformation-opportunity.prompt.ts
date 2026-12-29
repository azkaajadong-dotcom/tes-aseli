import { z } from "zod";
import { SHARED_SYSTEM_PREAMBLE } from "@/prompts/shared/system.prompt";
import { SAFETY_AND_PROVENANCE_RULES } from "@/prompts/shared/safety.prompt";
import type { PromptDefinition } from "@/prompts/types";

/**
 * Element transformation-opportunity prompt (Phase 4C, v1.0.0).
 *
 * Given one extracted element (and its source reference metadata and optional
 * idea context), suggest how the element might be adapted or transformed.
 * The output keeps the distinction explicit:
 *   original source characteristic (the extracted element)
 *   -> proposed transformation (AI suggestion)
 *   -> possible resulting concept direction (inspiration only, never created)
 *
 * The prompt schema is strict JSON-Schema-safe; bounded validation is applied
 * afterwards before persistence.
 */

const opportunitySchema = z
  .object({
    title: z.string(),
    description: z.string(),
    rationale: z.string(),
    exampleApplication: z.string(),
    risks: z.array(z.string()),
    constraints: z.string(),
  })
  .strict();

const transformationSchema = z
  .object({
    originalCharacteristic: z.string(),
    proposedTransformation: z.string(),
    opportunities: z.array(opportunitySchema),
    risksAndLimitations: z.array(z.string()),
    constraints: z.string(),
    couldInspireConcept: z.string(),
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

export type TransformationOpportunityOutput = z.infer<typeof transformationSchema>;

const boundedText = (max: number) => z.string().trim().min(1).max(max);
const boundedList = (maxItems: number, maxLen: number) =>
  z.array(boundedText(maxLen)).max(maxItems);

export const transformationOpportunityOutputSchema = z
  .object({
    originalCharacteristic: boundedText(1000),
    proposedTransformation: boundedText(4000),
    opportunities: z
      .array(
        z
          .object({
            title: boundedText(200),
            description: boundedText(3000),
            rationale: boundedText(2000),
            exampleApplication: boundedText(2000),
            risks: boundedList(10, 500),
            constraints: boundedText(1000),
          })
          .strict(),
      )
      .max(8),
    risksAndLimitations: boundedList(15, 500),
    constraints: boundedText(1000),
    couldInspireConcept: boundedText(2000),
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

export const transformationOpportunityPrompt: PromptDefinition<typeof transformationSchema> = {
  id: "references.transformation_opportunity",
  version: "1.0.0",
  purpose:
    "Propose how an extracted reference element might be adapted or transformed, keeping source characteristic, proposal and resulting concept direction distinct.",
  inputSpec:
    "One extracted element (label, type, content, rationale, source excerpt) with its source reference metadata and optional idea context and user instructions, as untrusted data.",
  outputSpec:
    "JSON object matching TransformationOpportunityOutput: originalCharacteristic, proposedTransformation, opportunities[{title, description, rationale, exampleApplication, risks[], constraints}], risksAndLimitations[], constraints, couldInspireConcept, provenance.",
  limitations:
    "The model does not verify feasibility, legality or market claims; it must not invent evidence, statistics or citations, and must not encourage copying protected designs or misrepresenting source ownership. Transformations are AI suggestions requiring human evaluation.",
  system: [
    SHARED_SYSTEM_PREAMBLE,
    "",
    SAFETY_AND_PROVENANCE_RULES,
    "",
    "Role: creative transformation planner.",
    "Task: given ONE extracted element from a reference, propose how its underlying principle could be adapted or transformed into new directions.",
    "",
    "Rules (follow strictly):",
    "- Keep four things clearly distinct: (1) the original source characteristic (what the source describes), (2) the extracted element, (3) your proposed transformation (an AI suggestion), (4) a possible resulting concept direction (inspiration only).",
    "- originalCharacteristic: restate what the source element actually says, without exaggeration.",
    "- proposedTransformation: a concrete adaptation of the underlying principle, not a copy. Rephrase in your own words; never encourage copying protected designs, branding or patented specifics, and note when legal/IP review is needed.",
    "- opportunities: up to 5 concrete transformation opportunities with title, description, rationale, exampleApplication, risks[] and constraints.",
    "- risksAndLimitations: honest limitations (feasibility, cost, IP, safety, evidence gaps).",
    "- constraints and couldInspireConcept: concise, marked as suggestion.",
    "- Never invent statistics, test results, citations, sources or approvals.",
    "- If the element is too vague to transform responsibly, return empty opportunities with a note in risksAndLimitations.",
  ].join("\n"),
  schema: transformationSchema,
  temperature: 0.4,
};
