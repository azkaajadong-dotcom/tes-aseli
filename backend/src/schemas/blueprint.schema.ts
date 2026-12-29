import { z } from "zod";
import { pageParamSchema, pageSizeParamSchema } from "@/lib/api/pagination";
import { uuidSchema } from "@/schemas/common.schema";
import { idempotencyKeySchema } from "@/schemas/idea-analysis.schema";

/**
 * Request schemas for the Phase 7 innovation blueprint endpoints.
 *
 * `includeNarrative: true` triggers a paid AI narrative step and therefore
 * REQUIRES an Idempotency-Key header. A deterministic snapshot-only blueprint
 * (default) performs no provider call.
 */

export const generateBlueprintBodySchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    ideaId: uuidSchema.optional(),
    conceptId: uuidSchema.optional(),
    /** Include an AI narrative grounded in the deterministic snapshot. */
    includeNarrative: z.boolean().default(false),
    /** Optional previous blueprint this regeneration is based on. */
    sourceBlueprintId: uuidSchema.optional(),
  })
  .strict();

export const listBlueprintsQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    ideaId: uuidSchema.optional(),
    conceptId: uuidSchema.optional(),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type GenerateBlueprintBody = z.infer<typeof generateBlueprintBodySchema>;
export type ListBlueprintsQuery = z.infer<typeof listBlueprintsQuerySchema>;

export { idempotencyKeySchema };
