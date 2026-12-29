import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseUuidParam } from "@/lib/validation/parse";
import { getVersion } from "@/services/idea-version.service";

type RouteContext = { params: Promise<{ id: string; versionId: string }> };

/**
 * GET /api/ideas/[id]/versions/[versionId]
 *
 * Returns one historical version. Scoped by idea_id so a version cannot be
 * read through another idea's URL.
 */
export const GET = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const params = await context.params;
    const ideaId = parseUuidParam(params.id, "id");
    const versionId = parseUuidParam(params.versionId, "versionId");
    const version = await getVersion(supabase, user, ideaId, versionId);
    return jsonOk(version);
  },
);
