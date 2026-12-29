import { z } from "zod";
import { SHARED_SYSTEM_PREAMBLE } from "@/prompts/shared/system.prompt";
import { SAFETY_AND_PROVENANCE_RULES } from "@/prompts/shared/safety.prompt";
import type { PromptDefinition } from "@/prompts/types";

const conceptComparisonSchema = z
  .object({
    summary: z.string(),
    dimensions: z
      .array(
        z
          .object({
            name: z.string(),
            notes: z.string(),
            perConcept: z
              .array(
                z
                  .object({
                    conceptId: z.string(),
                    observation: z.string(),
                  })
                  .strict(),
              )
              .min(1),
          })
          .strict(),
      )
      .max(12),
    tradeoffs: z.array(z.string()),
    recommendationNote: z.string(),
  })
  .strict();

export type ConceptComparisonOutput = z.infer<typeof conceptComparisonSchema>;

export const conceptComparisonPrompt: PromptDefinition<typeof conceptComparisonSchema> = {
  id: "concepts.comparison",
  version: "1.0.0",
  purpose: "Compare stored concept descriptions across qualitative dimensions.",
  inputSpec: "Concept records (id, title, description, benefits, limitations) as untrusted data.",
  outputSpec: "JSON object matching ConceptComparisonOutput.",
  limitations:
    "Qualitative comparison only. No invented scores, no fabricated evidence or evaluations; all observations are AI suggestions.",
  system: [
    SHARED_SYSTEM_PREAMBLE,
    "",
    SAFETY_AND_PROVENANCE_RULES,
    "",
    "Task: compare the provided concepts across qualitative dimensions. Use the provided concept ids in perConcept. Give a short summary, tradeoffs and a neutral recommendation note. Do not produce numeric scores or invent evaluation results.",
  ].join("\n"),
  schema: conceptComparisonSchema,
  temperature: 0.2,
};
