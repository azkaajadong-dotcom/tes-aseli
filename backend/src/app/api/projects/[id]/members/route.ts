import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { addMemberSchema } from "@/schemas/member.schema";
import { addMember, listMembers } from "@/services/member.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/projects/[id]/members -> { data: ProjectMemberView[] }
 * POST /api/projects/[id]/members -> add a member by user id
 *      Body: { userId, role: "admin" | "editor" | "viewer" } -> 201
 *
 * Any project member can list members. Only owner/admin can add members, and
 * only with a role strictly below their own (admins cannot grant admin or
 * owner; nobody can grant owner).
 */
export const GET = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const members = await listMembers(supabase, user, projectId);
    return jsonOk(members);
  },
);

export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, addMemberSchema);
    const member = await addMember(supabase, user, projectId, input);
    return jsonOk(member, 201);
  },
);
