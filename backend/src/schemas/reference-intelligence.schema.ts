import { z } from "zod";
import { pageParamSchema, pageSizeParamSchema } from "@/lib/api/pagination";
import { uuidSchema } from "@/schemas/common.schema";
import { idempotencyKeySchema } from "@/schemas/idea-analysis.schema";

/**
 * Request schemas for Phase 4C reference intelligence.
 *
 * All three AI endpoints use a REQUIRED Idempotency-Key header (validated by
 * `idempotencyKeySchema`) so repeated/concurrent requests never trigger a
 * duplicate paid provider call.
 */

/** POST /api/references/[id]/extract-elements */
export const extractElementsBodySchema = z
  .object({
    /**
     * Reference text supplied by the user (never fetched from the URL). The
     * model extracts ONLY from this text (or from the stored summary when no
     * text is supplied) and every element quote is verified against it.
     */
    referenceText: z
      .string()
      .trim()
      .min(20, "Reference text must be at least 20 characters")
      .max(30000, "Reference text must be at most 30000 characters")
      .optional(),
    /** Optional idea the extracted elements are being evaluated against. */
    ideaId: uuidSchema.optional(),
  })
  .strict();

export const listReferenceExtractionsQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

/** POST /api/projects/[id]/references/discover */
export const discoverReferencesBodySchema = z
  .object({
    ideaId: uuidSchema.optional(),
    searchKeywords: z.array(z.string().trim().min(1).max(100)).max(10).optional(),
    industry: z.string().trim().max(200).optional(),
    desiredReferenceType: z.string().trim().max(100).optional(),
    instructions: z.string().trim().max(2000).optional(),
    count: z.coerce.number().int().min(1).max(8).default(5),
  })
  .strict();

export const listReferenceSuggestionsQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    ideaId: uuidSchema.optional(),
    /** Restrict to the leads persisted by one discovery run. */
    discoveryRunId: uuidSchema.optional(),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

/** GET /api/projects/[id]/references/discover/runs */
export const listReferenceDiscoveryRunsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    order: z.enum(["asc", "desc"]).default("desc"),
    before: z.string().datetime({ offset: true }).optional(),
    beforeId: uuidSchema.optional(),
  })
  .strict()
  .refine((value) => (value.before === undefined) === (value.beforeId === undefined), {
    path: ["beforeId"],
    message: "before and beforeId must be provided together",
  });

/** POST /api/elements/[id]/transformations */
export const proposeTransformationBodySchema = z
  .object({
    ideaId: uuidSchema.optional(),
    instructions: z.string().trim().max(2000).optional(),
  })
  .strict();

export const listTransformationRunsQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type ExtractElementsBody = z.infer<typeof extractElementsBodySchema>;
export type ListReferenceExtractionsQuery = z.infer<typeof listReferenceExtractionsQuerySchema>;
export type DiscoverReferencesBody = z.infer<typeof discoverReferencesBodySchema>;
export type ListReferenceSuggestionsQuery = z.infer<typeof listReferenceSuggestionsQuerySchema>;
export type ListReferenceDiscoveryRunsQuery = z.infer<typeof listReferenceDiscoveryRunsQuerySchema>;
export type ProposeTransformationBody = z.infer<typeof proposeTransformationBodySchema>;
export type ListTransformationRunsQuery = z.infer<typeof listTransformationRunsQuerySchema>;

export { idempotencyKeySchema };
