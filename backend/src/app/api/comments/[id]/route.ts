import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonNoContent, jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { updateCommentSchema } from "@/schemas/collaboration.schema";
import { deleteComment, updateComment } from "@/services/collaboration.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * PATCH  /api/comments/[id] -> edit the body (author or project manager only)
 * DELETE /api/comments/[id] -> 204 (author or project manager only)
 *
 * The comment's author, target and project are immutable.
 */
export const PATCH = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const commentId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, updateCommentSchema);
    const comment = await updateComment(supabase, user, commentId, input);
    return jsonOk(comment);
  },
);

export const DELETE = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const commentId = parseUuidParam(id, "id");
    await deleteComment(supabase, user, commentId);
    return jsonNoContent();
  },
);
