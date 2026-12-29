import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseUuidParam } from "@/lib/validation/parse";
import { getProjectContributors } from "@/services/collaboration.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/projects/[id]/contributors
 *
 * Contributor attribution per project member derived from activity_logs:
 * { userId, displayName, role, activityCount, commentCount, decisionCount,
 * lastActiveAt }. Any member (content:read); non-members get 404.
 */
export const GET = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const contributors = await getProjectContributors(supabase, user, projectId);
    return jsonOk(contributors);
  },
);
