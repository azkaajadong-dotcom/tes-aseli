import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonNoContent, jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { updateReferenceSchema } from "@/schemas/reference.schema";
import {
  deleteReference,
  getReference,
  updateReference,
} from "@/services/reference.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET    /api/references/[id]
 * PATCH  /api/references/[id] -> edit bibliographic fields / link to an idea
 *                               (does not change approval status)
 * DELETE /api/references/[id] -> 204 (extracted elements cascade)
 */
export const GET = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const referenceId = parseUuidParam(id, "id");
    const reference = await getReference(supabase, user, referenceId);
    return jsonOk(reference);
  },
);

export const PATCH = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const referenceId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, updateReferenceSchema);
    const reference = await updateReference(supabase, user, referenceId, input);
    return jsonOk(reference);
  },
);

export const DELETE = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const referenceId = parseUuidParam(id, "id");
    await deleteReference(supabase, user, referenceId);
    return jsonNoContent();
  },
);
