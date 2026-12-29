import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { validateAssumptionSchema } from "@/schemas/evaluation.schema";
import { validateAssumption } from "@/services/evaluation.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/assumptions/[id]/validation
 *
 * Body (strict): { "status": "unverified" | "supported" | "refuted" | "inconclusive",
 *                  "rationale"?: string, "evidenceId"?: uuid }
 *
 * Explicit human validation of an assumption. A non-unverified outcome
 * requires a rationale and records the authenticated validator + timestamp;
 * an optional same-project evidence record can be linked. Setting `unverified`
 * clears the validation metadata.
 */
export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const assumptionId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, validateAssumptionSchema);
    const assumption = await validateAssumption(supabase, user, assumptionId, input);
    return jsonOk(assumption);
  },
);
