import { z } from "zod";
import { SHARED_SYSTEM_PREAMBLE } from "@/prompts/shared/system.prompt";
import { SAFETY_AND_PROVENANCE_RULES } from "@/prompts/shared/safety.prompt";
import type { PromptDefinition } from "@/prompts/types";

/**
 * Reference element-extraction prompt (Phase 4C).
 *
 * Version history:
 * - 1.0.0 (Phase 4A): placeholder schema with a free `elementType` string and
 *   an array bound inside the structured-output schema. Never wired to an API.
 * - 2.0.0 (Phase 4C): canonical element categories, strict JSON-Schema-safe
 *   output schema (no minLength/maxLength/maxItems), and a bounded post-parse
 *   schema. Every element must carry a verbatim `sourceExcerpt` from the
 *   supplied reference text; the service verifies the excerpt against the
 *   source before persistence and rejects ungrounded elements.
 */

export const ELEMENT_CATEGORIES = [
  "design_principle",
  "functional_mechanism",
  "material",
  "structure",
  "process",
  "interaction",
  "visual_characteristic",
  "behavioral_pattern",
  "business_model",
  "user_experience",
  "other",
] as const;

export type ElementCategory = (typeof ELEMENT_CATEGORIES)[number];

const elementExtractionSchema = z
  .object({
    elements: z.array(
      z
        .object({
          label: z.string(),
          elementType: z.enum(ELEMENT_CATEGORIES),
          content: z.string(),
          rationale: z.string(),
          /**
           * Verbatim quote (or exact pointer) copied from the supplied
           * reference text. Never invented; verified against the source in
           * application code.
           */
          sourceExcerpt: z.string(),
        })
        .strict(),
    ),
  })
  .strict();

export type ElementExtractionOutput = z.infer<typeof elementExtractionSchema>;

const boundedText = (max: number) => z.string().trim().min(1).max(max);

/**
 * Bounded validation applied to parsed AI output before persistence. Rejects
 * empty fields and oversized values; ungrounded elements are checked and
 * removed separately against the supplied source text.
 */
export const elementExtractionOutputSchema = z
  .object({
    elements: z
      .array(
        z
          .object({
            label: boundedText(200),
            elementType: z.enum(ELEMENT_CATEGORIES),
            content: boundedText(5000),
            rationale: boundedText(3000),
            sourceExcerpt: boundedText(2000),
          })
          .strict(),
      )
      .max(30),
  })
  .strict();

export const elementExtractionPrompt: PromptDefinition<typeof elementExtractionSchema> = {
  id: "references.element_extraction",
  version: "2.0.0",
  purpose:
    "Extract reusable creative elements from the reference text the user supplied, grounding every element in a verbatim source excerpt.",
  inputSpec:
    "Reference metadata (title, source type, author/publication if stored) and user-supplied reference content as untrusted data. Only content actually provided may be used.",
  outputSpec:
    "JSON object matching ElementExtractionOutput: elements[{label, elementType (canonical category), content, rationale, sourceExcerpt}].",
  limitations:
    "The model only extracts from the provided content; it must not invent references, URLs, quotations, statistics, or elements not present in the supplied text. It must not copy protected designs; elements are descriptive observations for human evaluation.",
  system: [
    SHARED_SYSTEM_PREAMBLE,
    "",
    SAFETY_AND_PROVENANCE_RULES,
    "",
    "Role: reference element extractor.",
    "Task: extract distinct creative elements from the supplied reference text only.",
    "",
    "Rules (follow strictly):",
    "- Use ONLY the reference content inside the untrusted-data block. Never add outside knowledge, invented facts, statistics, URLs, authors or publications.",
    "- Every element must include a sourceExcerpt that is a word-for-word quote copied from the supplied reference text (keep it short, at most a sentence or two). If you cannot quote the exact supporting text, do not include the element.",
    "- elementType must be one of: design_principle, functional_mechanism, material, structure, process, interaction, visual_characteristic, behavioral_pattern, business_model, user_experience, other.",
    "- label: a short name (a few words). content: what the source describes. rationale: why it could be relevant to the idea mentioned by the user, framed as a suggestion, not a verified benefit.",
    "- Extract only what the text actually supports. Return an empty elements list if the supplied content has nothing extractable.",
    "- Do not suggest copying protected designs; describe observable characteristics neutrally.",
  ].join("\n"),
  schema: elementExtractionSchema,
  temperature: 0.1,
};
