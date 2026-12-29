import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseSearchParams } from "@/lib/validation/parse";
import {
  createProjectSchema,
  listProjectsQuerySchema,
} from "@/schemas/project.schema";
import { createProject, listProjects } from "@/services/project.service";
import { toPaginationMeta } from "@/lib/api/pagination";

/**
 * GET /api/projects?page=&pageSize=&status=&sort=&order=
 *   Lists projects the authenticated user belongs to (paginated).
 *
 * POST /api/projects
 *   Body: { name, description?, status? } -> 201 { data: ProjectWithRole }
 */
export const GET = withErrorHandling(async (request: Request) => {
  const { user, supabase } = await requireAuthenticatedUser();
  const query = parseSearchParams(request, listProjectsQuerySchema);
  const result = await listProjects(supabase, user, query);
  return jsonOk(
    result.projects,
    200,
    toPaginationMeta(result.total, query.page, query.pageSize),
  );
});

export const POST = withErrorHandling(async (request: Request) => {
  const { user, supabase } = await requireAuthenticatedUser();
  const input = await parseJsonBody(request, createProjectSchema);
  const project = await createProject(supabase, user, input);
  return jsonOk(project, 201);
});
