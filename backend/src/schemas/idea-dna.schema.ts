import { z } from "zod";
import { uuidSchema } from "@/schemas/common.schema";
import {
  idempotencyKeySchema,
  listIdeaAnalysesQuerySchema,
} from "@/schemas/idea-analysis.schema";

/**
 * Request schemas for the Idea DNA endpoints (Phase 4B.3).
 *
 * The Idempotency-Key header (validated by `idempotencyKeySchema`) is
 * REQUIRED so a repeated request never triggers a duplicate paid provider
 * call. The body is optional and may only select which idea version to
 * analyse; project, actor, model and prompt fields are always derived
 * server-side.
 */

export const extractIdeaDnaBodySchema = z
  .object({
    // Optional explicit source version; defaults to the idea's current version.
    ideaVersionId: uuidSchema.optional(),
  })
  .strict();

export const listIdeaDnaQuerySchema = listIdeaAnalysesQuerySchema;

export type ExtractIdeaDnaBody = z.infer<typeof extractIdeaDnaBodySchema>;
export type ListIdeaDnaQuery = z.infer<typeof listIdeaDnaQuerySchema>;

export { idempotencyKeySchema };
