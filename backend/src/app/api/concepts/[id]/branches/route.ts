import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { createBranchSchema } from "@/schemas/concept-branch.schema";
import {
  createConceptBranch,
  listConceptBranches,
} from "@/services/concept-branch.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/concepts/[id]/branches -> { data: { outgoing, incoming } }
 * POST /api/concepts/[id]/branches -> create a branch to an existing concept
 *      (targetConceptId) or create a new child concept and link it (newConcept)
 *      -> 201 { data: { branch, targetConceptId, createdConcept } }
 */
export const GET = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const conceptId = parseUuidParam(id, "id");
    const branches = await listConceptBranches(supabase, user, conceptId);
    return jsonOk(branches);
  },
);

export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const conceptId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, createBranchSchema);
    const result = await createConceptBranch(supabase, user, conceptId, input);
    return jsonOk(result, 201);
  },
);
