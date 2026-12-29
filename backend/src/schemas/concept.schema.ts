import { z } from "zod";
import { pageParamSchema, pageSizeParamSchema } from "@/lib/api/pagination";
import { uuidSchema, textSchema } from "@/schemas/common.schema";

/**
 * Concept schemas. Fields mirror public.concepts exactly.
 *
 * Client-controlled: title, description, differences, benefits, limitations,
 * nextSteps, status, origin (human only for now), parentConceptId.
 * Never accepted from the client: projectId (from the route/idea),
 * ideaId (route), createdBy (session), generation and approval fields
 * (AI pipeline).
 */

export const CONCEPT_STATUSES = ["draft", "active", "archived"] as const;
export type ConceptStatus = (typeof CONCEPT_STATUSES)[number];

export const CONCEPT_SORT_FIELDS = [
  "created_at",
  "updated_at",
  "title",
  "status",
] as const;
export type ConceptSortField = (typeof CONCEPT_SORT_FIELDS)[number];

const nullableText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .nullable()
    .optional();

export const createConceptSchema = z
  .object({
    title: textSchema(1, 200, "Title"),
    description: textSchema(1, 10000, "Description"),
    differences: nullableText(5000, "Differences"),
    benefits: nullableText(5000, "Benefits"),
    limitations: nullableText(5000, "Limitations"),
    nextSteps: nullableText(5000, "Next steps"),
    status: z.enum(["draft", "active"]).optional(),
    // Optional parent concept in the same project; branches are created
    // through the branch endpoint, this is only the hierarchy link.
    parentConceptId: uuidSchema.nullable().optional(),
  })
  .strict();

export const updateConceptSchema = z
  .object({
    title: textSchema(1, 200, "Title").optional(),
    description: textSchema(1, 10000, "Description").optional(),
    differences: nullableText(5000, "Differences"),
    benefits: nullableText(5000, "Benefits"),
    limitations: nullableText(5000, "Limitations"),
    nextSteps: nullableText(5000, "Next steps"),
    status: z.enum(CONCEPT_STATUSES).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });

export const listConceptsQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    status: z.enum(CONCEPT_STATUSES).optional(),
    sort: z.enum(CONCEPT_SORT_FIELDS).default("created_at"),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type CreateConceptInput = z.infer<typeof createConceptSchema>;
export type UpdateConceptInput = z.infer<typeof updateConceptSchema>;
export type ListConceptsQuery = z.infer<typeof listConceptsQuerySchema>;
