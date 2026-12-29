import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import {
  listAnalysisReviewsQuerySchema,
  reviewAnalysisSchema,
} from "@/schemas/idea-analysis-review.schema";
import {
  listReviewsForAnalysis,
  reviewAnalysis,
} from "@/services/idea-analysis-review.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/analyses/[id]/reviews?page=&pageSize=&order=
 *   Append-only review history for one AI analysis run (any analysis type).
 *
 * POST /api/analyses/[id]/reviews
 *   Body (strict): { decision: "accepted" | "rejected" | "revision_requested", rationale }
 *   201: { data: { review, reviewStatus, reviewedBy, reviewedAt } }
 *
 * Requires editor permission (content:write) on the analysis' project; the
 * reviewer is always the authenticated user. The AI output is never modified;
 * accepting/rejecting also mirrors the outcome onto the analysis' lineage node.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const analysisId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listAnalysisReviewsQuerySchema);
    const result = await listReviewsForAnalysis(supabase, user, analysisId, query);
    return jsonOk(
      result.reviews,
      200,
      toPaginationMeta(result.total, query.page, query.pageSize),
    );
  },
);

export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const analysisId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, reviewAnalysisSchema);
    const result = await reviewAnalysis(supabase, user, analysisId, input);
    return jsonOk(result, 201);
  },
);
