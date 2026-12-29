import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { toPaginationMeta } from "@/lib/api/pagination";
import {
  createReferenceSchema,
  listReferencesQuerySchema,
} from "@/schemas/reference.schema";
import {
  createReference,
  listProjectReferences,
} from "@/services/reference.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/projects/[id]/references (paginated; filter by status/ideaId)
 * POST /api/projects/[id]/references -> 201 { data: Reference }
 *      New references start with status "suggested"; approval is explicit.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listReferencesQuerySchema);
    const result = await listProjectReferences(supabase, user, projectId, query);
    return jsonOk(
      result.references,
      200,
      toPaginationMeta(result.total, query.page, query.pageSize),
    );
  },
);

export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, createReferenceSchema);
    const reference = await createReference(supabase, user, projectId, input);
    return jsonOk(reference, 201);
  },
);
