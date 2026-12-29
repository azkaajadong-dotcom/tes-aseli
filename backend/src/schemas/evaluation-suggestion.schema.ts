import { z } from "zod";
import { pageParamSchema, pageSizeParamSchema } from "@/lib/api/pagination";
import { idempotencyKeySchema } from "@/schemas/idea-analysis.schema";

/**
 * Request schemas for the Phase R3 AI evaluation suggestion endpoints.
 *
 * The Idempotency-Key header (validated by `idempotencyKeySchema`) is
 * REQUIRED so a repeated request never triggers a duplicate paid provider
 * call. The body is optional and may only carry user instructions.
 */

export const suggestEvaluationsBodySchema = z
  .object({
    instructions: z.string().trim().max(2000, "Instructions must be at most 2000 characters").optional(),
  })
  .strict();

export const listEvaluationSuggestionRunsQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type SuggestEvaluationsBody = z.infer<typeof suggestEvaluationsBodySchema>;
export type ListEvaluationSuggestionRunsQuery = z.infer<
  typeof listEvaluationSuggestionRunsQuerySchema
>;

export { idempotencyKeySchema };
