import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseUuidParam } from "@/lib/validation/parse";
import { listVersions } from "@/services/idea-version.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/ideas/[id]/versions
 *
 * Returns the immutable version history (newest first). Versions are written
 * only by database triggers; there is no endpoint to modify them.
 */
export const GET = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const ideaId = parseUuidParam(id, "id");
    const versions = await listVersions(supabase, user, ideaId);
    return jsonOk(versions);
  },
);
