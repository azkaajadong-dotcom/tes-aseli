import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { referenceDecisionSchema } from "@/schemas/reference.schema";
import { decideReference } from "@/services/reference.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/references/[id]/decision
 *
 * Body: { "decision": "approve" | "reject" }
 *
 * Explicit human approval decision. Approving records approved_by = caller and
 * approved_at = now; rejecting clears approval metadata. This is the only
 * endpoint that changes a reference's approval status.
 */
export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const referenceId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, referenceDecisionSchema);
    const reference = await decideReference(
      supabase,
      user,
      referenceId,
      input.decision,
    );
    return jsonOk(reference);
  },
);
