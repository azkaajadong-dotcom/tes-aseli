import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import {
  createCommentSchema,
  listProjectCommentsQuerySchema,
} from "@/schemas/collaboration.schema";
import { createComment, listProjectComments } from "@/services/collaboration.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/projects/[id]/comments?page=&pageSize=&targetType=&targetId=&order=
 * POST /api/projects/[id]/comments -> 201 { data: Comment }
 *      Body (strict): { targetType, targetId, body (1..10000), parentCommentId? }
 *
 * Any project member may read and comment (comment:write). The author is
 * always the authenticated user; the target must belong to the same project.
 * Comments are append-only discussion: author/target/project never change,
 * only the body may be edited by the author or a project manager.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listProjectCommentsQuerySchema);
    const result = await listProjectComments(supabase, user, projectId, query);
    return jsonOk(
      result.comments,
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
    const input = await parseJsonBody(request, createCommentSchema);
    const comment = await createComment(supabase, user, projectId, input);
    return jsonOk(comment, 201);
  },
);
