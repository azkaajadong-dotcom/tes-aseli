import { z } from "zod";
import { pageParamSchema, pageSizeParamSchema } from "@/lib/api/pagination";
import { uuidSchema } from "@/schemas/common.schema";

/**
 * Request schemas for the Phase 4E project AI assistant.
 *
 * The assistant answers a question using a bounded, RLS-scoped project context.
 * An Idempotency-Key header is REQUIRED so a repeated request never triggers a
 * duplicate paid provider call.
 */

export const askAssistantSchema = z
  .object({
    question: z.string().trim().min(1, "Question is required").max(4000, "Question must be at most 4000 characters"),
    // Optional idea to focus the context on (must belong to the project).
    ideaId: uuidSchema.optional(),
  })
  .strict();

export const listAssistantQueriesQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type AskAssistantInput = z.infer<typeof askAssistantSchema>;
export type ListAssistantQueriesQuery = z.infer<typeof listAssistantQueriesQuerySchema>;
