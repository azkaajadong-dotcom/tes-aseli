import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonNoContent, withErrorHandling } from "@/lib/api/handler";
import { parseUuidParam } from "@/lib/validation/parse";
import { deleteConceptBranch } from "@/services/concept-branch.service";

type RouteContext = { params: Promise<{ id: string; branchId: string }> };

/**
 * DELETE /api/concepts/[id]/branches/[branchId]
 *
 * Removes the branch edge only; the child concept and deeper branches are
 * preserved (historical concepts are never silently deleted).
 */
export const DELETE = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const params = await context.params;
    const conceptId = parseUuidParam(params.id, "id");
    const branchId = parseUuidParam(params.branchId, "branchId");
    await deleteConceptBranch(supabase, user, conceptId, branchId);
    return jsonNoContent();
  },
);
