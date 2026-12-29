import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonNoContent, jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { updateAssumptionSchema } from "@/schemas/evaluation.schema";
import { deleteAssumption, updateAssumption } from "@/services/evaluation.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * PATCH  /api/assumptions/[id] -> edit the assumption statement only
 *         (validation status is changed through /api/assumptions/[id]/validation).
 * DELETE /api/assumptions/[id] -> 204 (editor permission required).
 */
export const PATCH = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const assumptionId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, updateAssumptionSchema);
    const assumption = await updateAssumption(supabase, user, assumptionId, input);
    return jsonOk(assumption);
  },
);

export const DELETE = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const assumptionId = parseUuidParam(id, "id");
    await deleteAssumption(supabase, user, assumptionId);
    return jsonNoContent();
  },
);
