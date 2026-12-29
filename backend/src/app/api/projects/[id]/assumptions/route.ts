import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { createAssumptionSchema, listAssumptionsQuerySchema } from "@/schemas/evaluation.schema";
import { createAssumption, listProjectAssumptions } from "@/services/evaluation.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/projects/[id]/assumptions?page=&pageSize=&ideaId=&conceptId=&status=&order=
 * POST /api/projects/[id]/assumptions -> 201 { data: Assumption }
 *
 * Recorded assumptions always start status = unverified; validation outcomes
 * (supported / refuted / inconclusive) are explicit human decisions through
 * POST /api/assumptions/[id]/validation.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listAssumptionsQuerySchema);
    const result = await listProjectAssumptions(supabase, user, projectId, query);
    return jsonOk(
      result.assumptions,
      200,
      toPaginationMeta(result.total, query.page, query.pageSize),
    );
  },
);

export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, createAssumptionSchema);
    const assumption = await createAssumption(supabase, user, projectId, input);
    return jsonOk(assumption, 201);
  },
);
