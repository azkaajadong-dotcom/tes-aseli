import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { evidenceDecisionSchema } from "@/schemas/evaluation.schema";
import { decideEvidence } from "@/services/evaluation.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/evidence/[id]/decision
 *
 * Body (strict): { "decision": "verify" | "dispute" | "reset", "note"?: string }
 *
 * Explicit human verification decision on one evidence record. `verify`
 * records verified_by = caller and verified_at = now; `dispute` sets disputed;
 * `reset` returns to unverified. Requires editor permission (content:write).
 */
export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const evidenceId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, evidenceDecisionSchema);
    const evidence = await decideEvidence(supabase, user, evidenceId, input);
    return jsonOk({ evidence, note: input.note ?? null });
  },
);
