import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonNoContent, jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { updateMemberRoleSchema } from "@/schemas/member.schema";
import { removeMember, updateMemberRole } from "@/services/member.service";

type RouteContext = { params: Promise<{ id: string; userId: string }> };

/**
 * PATCH  /api/projects/[id]/members/[userId]
 *        Body: { role: "admin" | "editor" | "viewer" } -> updated member
 * DELETE /api/projects/[id]/members/[userId] -> 204
 *
 * Rules: only owner/admin; target must rank below the actor; actor cannot
 * modify themselves; the owner membership can never be changed or removed;
 * ownership cannot be assigned or transferred here.
 */
export const PATCH = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const params = await context.params;
    const projectId = parseUuidParam(params.id, "id");
    const targetUserId = parseUuidParam(params.userId, "userId");
    const input = await parseJsonBody(request, updateMemberRoleSchema);
    const member = await updateMemberRole(
      supabase,
      user,
      projectId,
      targetUserId,
      input,
    );
    return jsonOk(member);
  },
);

export const DELETE = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const params = await context.params;
    const projectId = parseUuidParam(params.id, "id");
    const targetUserId = parseUuidParam(params.userId, "userId");
    await removeMember(supabase, user, projectId, targetUserId);
    return jsonNoContent();
  },
);
