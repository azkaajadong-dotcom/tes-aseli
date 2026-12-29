import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonNoContent, jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { updateEvaluationSchema } from "@/schemas/evaluation.schema";
import {
  deleteEvaluation,
  getEvaluation,
  updateEvaluation,
} from "@/services/evaluation.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET    /api/evaluations/[id]
 * PATCH  /api/evaluations/[id] -> edit a human evaluation / reclassify after
 *                                 verified evidence is attached
 * DELETE /api/evaluations/[id] -> 204
 *
 * AI-generated evaluation suggestions (sourceModel set) are read-only here.
 */
export const GET = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const evaluationId = parseUuidParam(id, "id");
    const evaluation = await getEvaluation(supabase, user, evaluationId);
    return jsonOk(evaluation);
  },
);

export const PATCH = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const evaluationId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, updateEvaluationSchema);
    const evaluation = await updateEvaluation(supabase, user, evaluationId, input);
    return jsonOk(evaluation);
  },
);

export const DELETE = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const evaluationId = parseUuidParam(id, "id");
    await deleteEvaluation(supabase, user, evaluationId);
    return jsonNoContent();
  },
);
