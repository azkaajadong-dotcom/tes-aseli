import { z } from "zod";
import { pageParamSchema, pageSizeParamSchema } from "@/lib/api/pagination";
import { uuidSchema } from "@/schemas/common.schema";

/**
 * Collaboration schemas (Phase 8): comments, activity history, contributor
 * attribution and activity indicators.
 *
 * The comment author always comes from the verified session, never from the
 * request body; the target is a typed reference to a record of the same
 * project (re-checked by the database trigger).
 */

export const COMMENT_TARGET_TYPES = [
  "project",
  "idea",
  "reference",
  "extracted_element",
  "concept",
  "evaluation",
  "evidence",
  "blueprint",
] as const;
export type CommentTargetType = (typeof COMMENT_TARGET_TYPES)[number];

export const createCommentSchema = z
  .object({
    targetType: z.enum(COMMENT_TARGET_TYPES),
    targetId: uuidSchema,
    body: z
      .string()
      .trim()
      .min(1, "Comment body is required")
      .max(10000, "Comment must be at most 10000 characters"),
    parentCommentId: uuidSchema.nullable().optional(),
  })
  .strict();

export const updateCommentSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, "Comment body is required")
      .max(10000, "Comment must be at most 10000 characters"),
  })
  .strict();

export const listProjectCommentsQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    targetType: z.enum(COMMENT_TARGET_TYPES).optional(),
    targetId: uuidSchema.optional(),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict()
  .refine((value) => (value.targetType === undefined) === (value.targetId === undefined), {
    message: "targetType and targetId must be provided together",
  });

export const listActivityQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    action: z.string().trim().min(1).max(100).optional(),
    actorId: uuidSchema.optional(),
    entityType: z.string().trim().min(1).max(60).optional(),
    entityId: uuidSchema.optional(),
    /** Only rows created at/after this ISO datetime. */
    since: z.iso.datetime({ offset: true }).optional(),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export const activitySummaryQuerySchema = z
  .object({
    /** Rolling window in days (1..90, default 7). */
    days: z.coerce.number().int().min(1).max(90).default(7),
  })
  .strict();

export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;
export type ListProjectCommentsQuery = z.infer<typeof listProjectCommentsQuerySchema>;
export type ListActivityQuery = z.infer<typeof listActivityQuerySchema>;
export type ActivitySummaryQuery = z.infer<typeof activitySummaryQuerySchema>;
