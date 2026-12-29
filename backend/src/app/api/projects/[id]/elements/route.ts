import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { listProjectElementsQuerySchema } from "@/schemas/extracted-element.schema";
import { listProjectElements } from "@/services/extracted-element.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/projects/[id]/elements?page=&pageSize=&elementType=&origin=&usableOnly=&order=
 *
 * Lists extracted elements of the project (any member, content:read).
 * `usableOnly=true` returns only elements usable as concept-generation input:
 * human-created elements and human-approved AI-extracted elements. Each
 * element keeps its referenceId.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listProjectElementsQuerySchema);
    const result = await listProjectElements(supabase, user, projectId, query);
    return jsonOk(
      result.elements,
      200,
      toPaginationMeta(result.total, query.page, query.pageSize),
    );
  },
);
