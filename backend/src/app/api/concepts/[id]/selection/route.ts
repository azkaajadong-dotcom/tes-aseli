import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { createSelectionSchema } from "@/schemas/decision.schema";
import { selectConcept } from "@/services/decision.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/concepts/[id]/selection
 *
 * Body: { reason } -> 201 { data: { selection, decision } }
 *
 * Appends a concept_selections row (latest selection per idea is current) and
 * an accompanying "selected" decision. Competing concepts are untouched.
 */
export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const conceptId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, createSelectionSchema);
    const result = await selectConcept(supabase, user, conceptId, input);
    return jsonOk(result, 201);
  },
);
