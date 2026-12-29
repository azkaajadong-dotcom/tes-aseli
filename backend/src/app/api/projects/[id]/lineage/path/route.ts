import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { lineagePathQuerySchema } from "@/schemas/lineage.schema";
import { getLineagePath } from "@/services/lineage.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/projects/[id]/lineage/path?from=<nodeId>&to=<nodeId>
 *
 * Returns the shortest directed lineage path (following edge direction
 * source -> target) between two nodes in the same project. `found: false` (with
 * empty arrays) when no path exists; `404` when either node is not in the
 * project (or the project is not visible to the caller).
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, lineagePathQuerySchema);
    const result = await getLineagePath(supabase, user, projectId, query);
    return jsonOk(result);
  },
);
