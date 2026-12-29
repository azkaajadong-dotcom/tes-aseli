import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { toPaginationMeta } from "@/lib/api/pagination";
import { listDecisionsQuerySchema } from "@/schemas/decision.schema";
import { listProjectDecisions } from "@/services/decision.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/projects/[id]/decisions?page=&pageSize=&outcome=&conceptId=&order=
 *
 * Paginated decision history for a project (newest first by default).
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listDecisionsQuerySchema);
    const result = await listProjectDecisions(supabase, user, projectId, query);
    return jsonOk(
      result.decisions,
      200,
      toPaginationMeta(result.total, query.page, query.pageSize),
    );
  },
);
