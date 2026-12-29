import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { compareEvaluationsQuerySchema } from "@/schemas/evaluation.schema";
import { compareConceptEvaluations } from "@/services/evaluation.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/projects/[id]/evaluations/compare?conceptIds=a,b
 *
 * Read-only comparison of stored evaluation results for 2..5 concepts of the
 * project. Scores are summarised per data classification (verified_fact,
 * user_provided, assumption, ai_prediction) so AI predictions are never
 * confused with verified results. No score or evidence is invented.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, compareEvaluationsQuerySchema);
    const result = await compareConceptEvaluations(supabase, user, projectId, query);
    return jsonOk(result);
  },
);
