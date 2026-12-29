import { z } from "zod";
import { uuidSchema, textSchema } from "@/schemas/common.schema";

/**
 * Concept branch schemas. Fields mirror public.concept_branches exactly.
 *
 * sourceConceptId comes from the route; targetConceptId is the child concept.
 * A branch can either link an existing concept (targetConceptId) or create a
 * new child concept and link it in one step (newConcept) — both produce a
 * real concept_branches row and never overwrite an existing concept.
 */

export const createBranchSchema = z
  .object({
    targetConceptId: uuidSchema.optional(),
    newConcept: z
      .object({
        title: textSchema(1, 200, "Title"),
        description: textSchema(1, 10000, "Description"),
        differences: z.string().trim().max(5000).nullable().optional(),
        benefits: z.string().trim().max(5000).nullable().optional(),
        limitations: z.string().trim().max(5000).nullable().optional(),
        nextSteps: z.string().trim().max(5000).nullable().optional(),
      })
      .strict()
      .optional(),
    branchReason: z
      .string()
      .trim()
      .max(3000, "Branch reason must be at most 3000 characters")
      .nullable()
      .optional(),
  })
  .strict()
  .refine(
    (value) => (value.targetConceptId !== undefined) !== (value.newConcept !== undefined),
    { message: "Provide either targetConceptId or newConcept, not both" },
  );

export type CreateBranchInput = z.infer<typeof createBranchSchema>;
