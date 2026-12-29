import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonNoContent, jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { updateProjectSchema } from "@/schemas/project.schema";
import {
  deleteProject,
  getProject,
  updateProject,
} from "@/services/project.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET    /api/projects/[id]           -> { data: ProjectWithRole }
 * PATCH  /api/projects/[id]           -> update name/description/status
 *                                       (status: "archived" archives the project)
 * DELETE /api/projects/[id]           -> 204 (owner only)
 *
 * Non-members receive 404 (RLS hides the project); members without the
 * required permission receive 403.
 */
export const GET = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const project = await getProject(supabase, user, projectId);
    return jsonOk(project);
  },
);

export const PATCH = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, updateProjectSchema);
    const project = await updateProject(supabase, user, projectId, input);
    return jsonOk(project);
  },
);

export const DELETE = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    await deleteProject(supabase, user, projectId);
    return jsonNoContent();
  },
);
