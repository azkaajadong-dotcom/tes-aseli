import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { createDecisionSchema } from "@/schemas/decision.schema";
import { createDecision, listConceptDecisions } from "@/services/decision.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/concepts/[id]/decisions  (newest first)
 * POST /api/concepts/[id]/decisions  -> 201 { data: Decision }
 *      decided_by is the session user; decisions are append-only.
 */
export const GET = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const conceptId = parseUuidParam(id, "id");
    const decisions = await listConceptDecisions(supabase, user, conceptId);
    return jsonOk(decisions);
  },
);

export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const conceptId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, createDecisionSchema);
    const decision = await createDecision(supabase, user, conceptId, input);
    return jsonOk(decision, 201);
  },
);
