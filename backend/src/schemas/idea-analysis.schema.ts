import { z } from "zod";
import { pageParamSchema, pageSizeParamSchema } from "@/lib/api/pagination";
import { uuidSchema } from "@/schemas/common.schema";

/**
 * Request schemas for the Idea Analysis endpoint.
 *
 * The Idempotency-Key request header is REQUIRED so a repeated request never
 * triggers a duplicate paid provider call. The body is optional and may only
 * select which idea version to analyse; project, actor, model and prompt
 * fields are always derived server-side.
 */

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8, "Idempotency-Key must be at least 8 characters")
  .max(200, "Idempotency-Key must be at most 200 characters")
  .regex(
    /^[A-Za-z0-9._:-]+$/,
    "Idempotency-Key may contain only letters, digits, '.', '_', ':' and '-'",
  );

export const analyseIdeaBodySchema = z
  .object({
    // Optional explicit source version; defaults to the idea's current version.
    ideaVersionId: uuidSchema.optional(),
  })
  .strict();

export const listIdeaAnalysesQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type AnalyseIdeaBody = z.infer<typeof analyseIdeaBodySchema>;
export type ListIdeaAnalysesQuery = z.infer<typeof listIdeaAnalysesQuerySchema>;
