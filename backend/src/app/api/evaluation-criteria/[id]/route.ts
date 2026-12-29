import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonNoContent, jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { updateEvaluationCriterionSchema } from "@/schemas/evaluation.schema";
import {
  deleteEvaluationCriterion,
  updateEvaluationCriterion,
} from "@/services/evaluation.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * PATCH  /api/evaluation-criteria/[id] -> update name/description/type
 * DELETE /api/evaluation-criteria/[id] -> 204 (evaluations keep criterion_id NULL)
 *
 * Requires editor permission (content:write); non-members get 404.
 */
export const PATCH = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const criterionId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, updateEvaluationCriterionSchema);
    const criterion = await updateEvaluationCriterion(supabase, user, criterionId, input);
    return jsonOk(criterion);
  },
);

export const DELETE = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const criterionId = parseUuidParam(id, "id");
    await deleteEvaluationCriterion(supabase, user, criterionId);
    return jsonNoContent();
  },
);
