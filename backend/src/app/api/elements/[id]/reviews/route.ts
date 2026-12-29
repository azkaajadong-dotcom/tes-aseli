import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import {
  listContentApprovalsQuerySchema,
  reviewContentSchema,
} from "@/schemas/content-approval.schema";
import {
  listApprovalsForContent,
  reviewContent,
} from "@/services/content-approval.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/elements/[id]/reviews?page=&pageSize=&order=
 *   Append-only approval history for an AI-extracted element.
 *
 * POST /api/elements/[id]/reviews
 *   Body (strict): { "decision": "approved" | "rejected", "rationale": string }
 *   201: { data: { approval, approvedBy, approvedAt } }
 *
 * Requires editor permission (content:write) on the element's project; the
 * reviewer is always the authenticated user. Only AI-suggested elements can
 * be reviewed (human-created elements -> 422). Approving sets
 * approvedBy/approvedAt and marks the lineage node approved; rejecting
 * clears approval and marks the lineage node rejected.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const elementId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listContentApprovalsQuerySchema);
    const result = await listApprovalsForContent(supabase, user, "extracted_element", elementId, query);
    return jsonOk(
      result.approvals,
      200,
      toPaginationMeta(result.total, query.page, query.pageSize),
    );
  },
);

export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const elementId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, reviewContentSchema);
    const result = await reviewContent(supabase, user, "extracted_element", elementId, input);
    return jsonOk(result, 201);
  },
);
