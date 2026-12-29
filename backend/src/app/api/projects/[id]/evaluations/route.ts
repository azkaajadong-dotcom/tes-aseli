import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { createEvaluationSchema, listEvaluationsQuerySchema } from "@/schemas/evaluation.schema";
import { createEvaluation, listProjectEvaluations } from "@/services/evaluation.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/projects/[id]/evaluations?page=&pageSize=&evaluationType=&dataClassification=&criterionId=&conceptId=&ideaId=&order=
 * POST /api/projects/[id]/evaluations -> 201 { data: Evaluation }
 *
 * Human-recorded evaluations (Phase 6). Every row records the human evaluator
 * (the authenticated user) and a timestamp. `dataClassification` is limited to
 * user_provided / assumption; verified_fact requires verified evidence and
 * ai_prediction is reserved for the AI evaluation service.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listEvaluationsQuerySchema);
    const result = await listProjectEvaluations(supabase, user, projectId, query);
    return jsonOk(
      result.evaluations,
      200,
      toPaginationMeta(result.total, query.page, query.pageSize),
    );
  },
);

export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, createEvaluationSchema);
    const evaluation = await createEvaluation(supabase, user, projectId, input);
    return jsonOk(evaluation, 201);
  },
);
