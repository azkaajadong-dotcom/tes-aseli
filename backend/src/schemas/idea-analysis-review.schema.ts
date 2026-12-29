import { z } from "zod";
import { pageParamSchema, pageSizeParamSchema } from "@/lib/api/pagination";
import { textSchema } from "@/schemas/common.schema";

/**
 * Request schemas for the Phase 4B.4 AI review workflow.
 *
 * A reviewer records one of three decisions against an immutable AI analysis
 * run: accept, reject, or request a revision (with rationale). Reviews are
 * append-only; a revised version is a new analysis run, never an in-place
 * edit of the original.
 */

export const REVIEW_DECISIONS = ["accepted", "rejected", "revision_requested"] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export const reviewAnalysisSchema = z
  .object({
    decision: z.enum(REVIEW_DECISIONS),
    rationale: textSchema(1, 5000, "Rationale"),
  })
  .strict();

export const listAnalysisReviewsQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type ReviewAnalysisInput = z.infer<typeof reviewAnalysisSchema>;
export type ListAnalysisReviewsQuery = z.infer<typeof listAnalysisReviewsQuerySchema>;
