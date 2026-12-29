import { z } from "zod";
import { uuidSchema } from "@/schemas/common.schema";

/**
 * Request schemas for AI concept generation (Phase 4D).
 *
 * Body (strict):
 *   - ideaVersionId?       : pin a specific idea version (default: current)
 *   - problemAnalysisId?   : include a problem-identification analysis of this
 *                            idea as input (rejected/revision-requested runs
 *                            are rejected with 422)
 *   - dnaAnalysisId?       : include an AI DNA run of this idea as input
 *                            (rejected/revision-requested runs -> 422)
 *   - elementIds?          : include specific extracted elements (same project,
 *                            via their references); AI-extracted elements
 *                            must be human-approved first
 *   - instructions?        : optional user direction for the generation
 *   - count?               : requested number of alternatives (1..5, default 3)
 *
 * The Idempotency-Key header is REQUIRED (same contract as other AI routes).
 */

export const generateConceptsBodySchema = z
  .object({
    ideaVersionId: uuidSchema.optional(),
    problemAnalysisId: uuidSchema.optional(),
    dnaAnalysisId: uuidSchema.optional(),
    elementIds: z.array(uuidSchema).max(20).optional(),
    instructions: z.string().trim().max(2000, "Instructions must be at most 2000 characters").optional(),
    count: z.coerce.number().int().min(1).max(5).default(3),
  })
  .strict();

export type GenerateConceptsBody = z.infer<typeof generateConceptsBodySchema>;
