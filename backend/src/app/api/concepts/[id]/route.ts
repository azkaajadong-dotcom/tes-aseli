import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonNoContent, jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { updateConceptSchema } from "@/schemas/concept.schema";
import { deleteConcept, getConcept, updateConcept } from "@/services/concept.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET    /api/concepts/[id]
 * PATCH  /api/concepts/[id] -> update concept fields; status "archived" archives
 * DELETE /api/concepts/[id] -> 204; 409 when the concept has dependent history
 */
export const GET = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const conceptId = parseUuidParam(id, "id");
    const concept = await getConcept(supabase, user, conceptId);
    return jsonOk(concept);
  },
);

export const PATCH = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const conceptId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, updateConceptSchema);
    const concept = await updateConcept(supabase, user, conceptId, input);
    return jsonOk(concept);
  },
);

export const DELETE = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const conceptId = parseUuidParam(id, "id");
    await deleteConcept(supabase, user, conceptId);
    return jsonNoContent();
  },
);
