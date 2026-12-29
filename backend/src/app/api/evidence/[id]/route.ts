import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonNoContent, jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { updateEvidenceSchema } from "@/schemas/evaluation.schema";
import {
  deleteEvidence,
  getEvidence,
  updateEvidence,
} from "@/services/evaluation.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET    /api/evidence/[id]
 * PATCH  /api/evidence/[id] -> edit descriptive fields / stance (never the
 *                              verification status)
 * DELETE /api/evidence/[id] -> 204 (refused while it is the last verified
 *                              evidence of a verified_fact evaluation)
 */
export const GET = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const evidenceId = parseUuidParam(id, "id");
    const evidence = await getEvidence(supabase, user, evidenceId);
    return jsonOk(evidence);
  },
);

export const PATCH = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const evidenceId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, updateEvidenceSchema);
    const evidence = await updateEvidence(supabase, user, evidenceId, input);
    return jsonOk(evidence);
  },
);

export const DELETE = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const evidenceId = parseUuidParam(id, "id");
    await deleteEvidence(supabase, user, evidenceId);
    return jsonNoContent();
  },
);
