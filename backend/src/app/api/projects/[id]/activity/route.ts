import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { listActivityQuerySchema } from "@/schemas/collaboration.schema";
import { listProjectActivity } from "@/services/collaboration.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/projects/[id]/activity?page=&pageSize=&action=&actorId=&entityType=&entityId=&since=&order=
 *
 * Append-only project activity history (any member, content:read). Rows are
 * written only by database triggers on real actions; each entry carries the
 * actual actor (never fabricated by clients) and a timestamp.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listActivityQuerySchema);
    const result = await listProjectActivity(supabase, user, projectId, query);
    return jsonOk(
      result.entries,
      200,
      toPaginationMeta(result.total, query.page, query.pageSize),
    );
  },
);
