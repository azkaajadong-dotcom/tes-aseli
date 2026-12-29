import { z } from "zod";
import { pageParamSchema, pageSizeParamSchema } from "@/lib/api/pagination";
import { uuidSchema, textSchema } from "@/schemas/common.schema";

/**
 * Idea schemas. Fields mirror public.ideas exactly.
 *
 * Client-controlled fields: title, raw_idea, problem_description,
 * target_users, status. Never accepted from the client: project_id (route
 * param), created_by (session), current_version (trigger), analysis fields
 * (AI pipeline, later phase).
 */

export const IDEA_STATUSES = ["draft", "active", "archived"] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

export const IDEA_SORT_FIELDS = [
  "created_at",
  "updated_at",
  "title",
  "status",
] as const;
export type IdeaSortField = (typeof IDEA_SORT_FIELDS)[number];

const nullableText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .nullable()
    .optional();

export const createIdeaSchema = z
  .object({
    title: textSchema(1, 200, "Title"),
    rawIdea: textSchema(1, 10000, "Raw idea"),
    problemDescription: nullableText(5000, "Problem description"),
    targetUsers: nullableText(2000, "Target users"),
    status: z.enum(["draft", "active"]).optional(),
  })
  .strict();

export const updateIdeaSchema = z
  .object({
    title: textSchema(1, 200, "Title").optional(),
    rawIdea: textSchema(1, 10000, "Raw idea").optional(),
    problemDescription: nullableText(5000, "Problem description"),
    targetUsers: nullableText(2000, "Target users"),
    status: z.enum(IDEA_STATUSES).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });

export const listIdeasQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    status: z.enum(IDEA_STATUSES).optional(),
    sort: z.enum(IDEA_SORT_FIELDS).default("updated_at"),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export const ideaIdParamSchema = z.object({ id: uuidSchema });

export type CreateIdeaInput = z.infer<typeof createIdeaSchema>;
export type UpdateIdeaInput = z.infer<typeof updateIdeaSchema>;
export type ListIdeasQuery = z.infer<typeof listIdeasQuerySchema>;
