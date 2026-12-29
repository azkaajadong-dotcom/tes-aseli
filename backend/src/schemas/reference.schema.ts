import { z } from "zod";
import { pageParamSchema, pageSizeParamSchema } from "@/lib/api/pagination";
import { uuidSchema, textSchema, httpUrlSchema } from "@/schemas/common.schema";

/**
 * Reference schemas. Fields mirror public.references exactly.
 *
 * Provenance rules enforced by the schema and the database:
 * - At least one real source identifier is required: sourceUrl, publication
 *   or author (the DB constraint references_has_source_info).
 * - sourceUrl must be http(s).
 * - status "approved" requires approvedBy/approvedAt (DB constraint) and is
 *   only allowed through an explicit human approval path, never on creation
 *   for AI suggestions. Approval metadata is never client-supplied.
 */

export const REFERENCE_STATUSES = ["suggested", "approved", "rejected"] as const;
export type ReferenceStatus = (typeof REFERENCE_STATUSES)[number];

export const REFERENCE_SORT_FIELDS = [
  "created_at",
  "updated_at",
  "title",
  "status",
] as const;

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .nullable()
    .optional();

const isoDateSchema = z
  .iso.date("Must be a date in YYYY-MM-DD format")
  .nullable()
  .optional();

export const createReferenceSchema = z
  .object({
    title: textSchema(1, 300, "Title"),
    sourceType: textSchema(1, 60, "Source type"),
    sourceUrl: httpUrlSchema.max(2048).nullable().optional(),
    author: optionalText(300, "Author"),
    publication: optionalText(300, "Publication"),
    publishedAt: isoDateSchema,
    summary: optionalText(5000, "Summary"),
    relevanceExplanation: optionalText(3000, "Relevance explanation"),
    ideaId: uuidSchema.nullable().optional(),
    /** Optional AI suggestion lead this human-created reference comes from. */
    sourceSuggestionId: uuidSchema.nullable().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const hasSource =
      Boolean(value.sourceUrl) ||
      Boolean(value.publication) ||
      Boolean(value.author);
    if (!hasSource) {
      ctx.addIssue({
        code: "custom",
        path: ["sourceUrl"],
        message: "A reference requires a source URL, publication or author",
      });
    }
  });

export const updateReferenceSchema = z
  .object({
    title: textSchema(1, 300, "Title").optional(),
    sourceType: textSchema(1, 60, "Source type").optional(),
    sourceUrl: httpUrlSchema.max(2048).nullable().optional(),
    author: optionalText(300, "Author"),
    publication: optionalText(300, "Publication"),
    publishedAt: isoDateSchema,
    summary: optionalText(5000, "Summary"),
    relevanceExplanation: optionalText(3000, "Relevance explanation"),
    ideaId: uuidSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });

export const listReferencesQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    status: z.enum(REFERENCE_STATUSES).optional(),
    ideaId: uuidSchema.optional(),
    sort: z.enum(REFERENCE_SORT_FIELDS).default("created_at"),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export const referenceDecisionSchema = z
  .object({
    decision: z.enum(["approve", "reject"]),
  })
  .strict();

export type CreateReferenceInput = z.infer<typeof createReferenceSchema>;
export type UpdateReferenceInput = z.infer<typeof updateReferenceSchema>;
export type ListReferencesQuery = z.infer<typeof listReferencesQuerySchema>;
export type ReferenceDecisionInput = z.infer<typeof referenceDecisionSchema>;
