import { z } from "zod";
import { pageParamSchema, pageSizeParamSchema } from "@/lib/api/pagination";
import { uuidSchema, textSchema } from "@/schemas/common.schema";

/**
 * Decision and selection schemas. Fields mirror public.decisions and
 * public.concept_selections. Decisions are always human-authored: the actor
 * comes from the verified session, never from the request body.
 */

export const DECISION_OUTCOMES = [
  "selected",
  "rejected",
  "needs_revision",
  "alternative_chosen",
] as const;
export type DecisionOutcome = (typeof DECISION_OUTCOMES)[number];

export const createDecisionSchema = z
  .object({
    title: textSchema(1, 200, "Title"),
    rationale: textSchema(1, 5000, "Rationale"),
    outcome: z.enum(DECISION_OUTCOMES).nullable().optional(),
  })
  .strict();

export const createSelectionSchema = z
  .object({
    reason: textSchema(1, 2000, "Reason"),
  })
  .strict();

export const listDecisionsQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    outcome: z.enum(DECISION_OUTCOMES).optional(),
    conceptId: uuidSchema.optional(),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export const compareConceptsSchema = z
  .object({
    conceptIds: z
      .array(uuidSchema)
      .min(2, "At least two concepts are required to compare")
      .max(5, "At most five concepts can be compared at once"),
  })
  .strict()
  .refine((value) => new Set(value.conceptIds).size === value.conceptIds.length, {
    message: "Concept ids must be unique",
  });

export type CreateDecisionInput = z.infer<typeof createDecisionSchema>;
export type CreateSelectionInput = z.infer<typeof createSelectionSchema>;
export type ListDecisionsQuery = z.infer<typeof listDecisionsQuerySchema>;
export type CompareConceptsInput = z.infer<typeof compareConceptsSchema>;
