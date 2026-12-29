import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonNoContent, jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { updateIdeaSchema } from "@/schemas/idea.schema";
import { deleteIdea, getIdea, updateIdea } from "@/services/idea.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET    /api/ideas/[id] -> { data: Idea }
 * PATCH  /api/ideas/[id] -> update content/status; content edits create a new
 *                           version via the database trigger
 * DELETE /api/ideas/[id] -> 204
 */
export const GET = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const ideaId = parseUuidParam(id, "id");
    const idea = await getIdea(supabase, user, ideaId);
    return jsonOk(idea);
  },
);

export const PATCH = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const ideaId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, updateIdeaSchema);
    const idea = await updateIdea(supabase, user, ideaId, input);
    return jsonOk(idea);
  },
);

export const DELETE = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const ideaId = parseUuidParam(id, "id");
    await deleteIdea(supabase, user, ideaId);
    return jsonNoContent();
  },
);
