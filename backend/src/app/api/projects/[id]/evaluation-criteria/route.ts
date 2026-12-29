import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import {
  createEvaluationCriterionSchema,
  listEvaluationCriteriaQuerySchema,
} from "@/schemas/evaluation.schema";
import {
  createEvaluationCriterion,
  listProjectEvaluationCriteria,
} from "@/services/evaluation.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/projects/[id]/evaluation-criteria?page=&pageSize=&evaluationType=&order=
 * POST /api/projects/[id]/evaluation-criteria -> 201 { data: EvaluationCriterion }
 *
 * Project-defined evaluation criteria (Phase 6). Members read; editors write.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listEvaluationCriteriaQuerySchema);
    const result = await listProjectEvaluationCriteria(supabase, user, projectId, query);
    return jsonOk(
      result.criteria,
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
    const input = await parseJsonBody(request, createEvaluationCriterionSchema);
    const criterion = await createEvaluationCriterion(supabase, user, projectId, input);
    return jsonOk(criterion, 201);
  },
);
