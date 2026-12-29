import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { toPaginationMeta } from "@/lib/api/pagination";
import { createConceptSchema, listConceptsQuerySchema } from "@/schemas/concept.schema";
import { createConcept, listIdeaConcepts } from "@/services/concept.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/ideas/[id]/concepts  (paginated alternatives for an idea)
 * POST /api/ideas/[id]/concepts  -> 201 { data: Concept }
 *      project_id is derived from the idea; created_by is the session user.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const ideaId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listConceptsQuerySchema);
    const result = await listIdeaConcepts(supabase, user, ideaId, query);
    return jsonOk(
      result.concepts,
      200,
      toPaginationMeta(result.total, query.page, query.pageSize),
    );
  },
);

export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const ideaId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, createConceptSchema);
    const concept = await createConcept(supabase, user, ideaId, input);
    return jsonOk(concept, 201);
  },
);
