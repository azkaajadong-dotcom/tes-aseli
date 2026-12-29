import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { lineageGraphQuerySchema } from "@/schemas/lineage.schema";
import { getProjectLineageGraph } from "@/services/lineage.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/projects/[id]/lineage?nodeType=&limit=
 *
 * Returns the Creative Lineage Graph for the project: lineage nodes and edges,
 * RLS-scoped to project members (`content:read`). Optional `nodeType` filters
 * the nodes (edges are limited to the returned node set); `limit` bounds the
 * number of nodes (1..500, default 500). `truncated: true` means the node
 * ceiling was hit. Non-members get 404.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, lineageGraphQuerySchema);
    const graph = await getProjectLineageGraph(supabase, user, projectId, query);
    return jsonOk(graph);
  },
);
