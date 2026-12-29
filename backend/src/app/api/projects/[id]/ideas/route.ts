import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { toPaginationMeta } from "@/lib/api/pagination";
import { createIdeaSchema, listIdeasQuerySchema } from "@/schemas/idea.schema";
import { createIdea, listProjectIdeas } from "@/services/idea.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/projects/[id]/ideas  (paginated; filter by status; allowlisted sort)
 * POST /api/projects/[id]/ideas  -> 201 { data: Idea } (creates version 1 via trigger)
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listIdeasQuerySchema);
    const result = await listProjectIdeas(supabase, user, projectId, query);
    return jsonOk(
      result.ideas,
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
    const input = await parseJsonBody(request, createIdeaSchema);
    const idea = await createIdea(supabase, user, projectId, input);
    return jsonOk(idea, 201);
  },
);
