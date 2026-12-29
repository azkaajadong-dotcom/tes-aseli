import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { activitySummaryQuerySchema } from "@/schemas/collaboration.schema";
import { getActivitySummary } from "@/services/collaboration.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/projects/[id]/activity/summary?days=7
 *
 * Activity indicator: bounded counts of real activity in the last 1..90 days
 * (total, latest timestamp, top actions and actors), derived from
 * activity_logs. Any member (content:read).
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, activitySummaryQuerySchema);
    const summary = await getActivitySummary(supabase, user, projectId, query);
    return jsonOk(summary);
  },
);
