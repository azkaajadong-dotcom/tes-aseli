import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { listReferenceDiscoveryRunsQuerySchema } from "@/schemas/reference-intelligence.schema";
import { listReferenceDiscoveryRunsForProject } from "@/services/reference-intelligence.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/projects/[id]/references/discover/runs?limit=&order=&before=&beforeId=
 *   Lists stored reference-discovery runs for the project (newest first) with
 *   their per-run suggestion counts. Read-only; requires content:read.
 *
 * The UI uses this to render ONLY the results of the latest discovery run
 * (identified by `run.id`/`discoveryRunId`) instead of mixing every historical
 * suggestion. The history itself is immutable and never deleted here.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listReferenceDiscoveryRunsQuerySchema);
    const result = await listReferenceDiscoveryRunsForProject(
      supabase,
      user,
      projectId,
      query,
    );
    return jsonOk(result);
  },
);
