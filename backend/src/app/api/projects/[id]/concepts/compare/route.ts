import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { compareConceptsSchema } from "@/schemas/decision.schema";
import { compareConcepts } from "@/services/concept-comparison.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/projects/[id]/concepts/compare
 *
 * Body: { conceptIds: [uuid, ...] } (2..5 unique concepts in this project)
 * -> 200 { data: { projectId, concepts: [...] } } in request order.
 *
 * Presents stored concept fields only; no scores or AI analysis.
 */
export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, compareConceptsSchema);
    const result = await compareConcepts(supabase, user, projectId, input);
    return jsonOk(result);
  },
);
