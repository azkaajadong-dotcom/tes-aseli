import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseUuidParam } from "@/lib/validation/parse";
import { getBlueprint } from "@/services/blueprint.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/blueprints/[id]
 *
 * Returns one immutable blueprint version (snapshot + optional AI narrative).
 * Any project member (content:read); non-members get 404.
 */
export const GET = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const blueprintId = parseUuidParam(id, "id");
    const blueprint = await getBlueprint(supabase, user, blueprintId);
    return jsonOk(blueprint);
  },
);
