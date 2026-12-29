import { z } from "zod";
import { pageParamSchema, pageSizeParamSchema } from "@/lib/api/pagination";
import { textSchema } from "@/schemas/common.schema";

/**
 * Request schemas for the Phase R1 content approval workflow.
 *
 * A human reviewer with `content:write` records an explicit approve/reject
 * decision on AI-suggested content (a concept or an extracted element)
 * together with a rationale. Decisions are append-only and always attributed
 * to the authenticated session user.
 */

/** Decisions a human reviewer may submit through the review endpoint. */
export const CONTENT_APPROVAL_DECISIONS = ["approved", "rejected"] as const;
export type ContentApprovalDecision = (typeof CONTENT_APPROVAL_DECISIONS)[number];

/** Every decision kind recorded in the append-only ledger ("invalidated" is
 * written by the database when approved AI content is edited). */
export const CONTENT_APPROVAL_LEDGER_DECISIONS = [
  "approved",
  "rejected",
  "invalidated",
] as const;
export type ContentApprovalLedgerDecision = (typeof CONTENT_APPROVAL_LEDGER_DECISIONS)[number];

export const CONTENT_APPROVAL_ENTITY_TYPES = ["concept", "extracted_element"] as const;
export type ContentApprovalEntityType = (typeof CONTENT_APPROVAL_ENTITY_TYPES)[number];

export const reviewContentSchema = z
  .object({
    decision: z.enum(CONTENT_APPROVAL_DECISIONS),
    rationale: textSchema(1, 5000, "Rationale"),
  })
  .strict();

export const listContentApprovalsQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type ReviewContentInput = z.infer<typeof reviewContentSchema>;
export type ListContentApprovalsQuery = z.infer<typeof listContentApprovalsQuerySchema>;
