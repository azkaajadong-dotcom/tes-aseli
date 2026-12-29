import { requireAuthenticatedUser } from "@/lib/auth/session";
import { enforceAiRateLimit } from "@/lib/security/rate-limit";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseInput, parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { validationError } from "@/lib/errors/app-error";
import { idempotencyKeySchema } from "@/schemas/idea-analysis.schema";
import { askAssistantSchema, listAssistantQueriesQuerySchema } from "@/schemas/assistant.schema";
import {
  askProjectAssistant,
  listAssistantQueriesForProject,
} from "@/services/assistant.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/projects/[id]/assistant?page=&pageSize=&order=
 *   Paginated history of answered assistant questions for the project
 *   (newest first by default). Any project member (`content:read`).
 *
 * POST /api/projects/[id]/assistant
 *   Header: Idempotency-Key (required, 8..200 chars; scope assistant)
 *   Body (strict): { question (1..4000), ideaId? }
 *   201: { data: { query, replay: false } }
 *   200: idempotent replay (same stored query, no new provider call)
 *
 * Requires editor permission (ai:invoke). The answer is generated from a
 * bounded, RLS-scoped project context only; citations that reference sources
 * outside the exact context supplied to the model are removed. The validated
 * answer is stored as an immutable assistant_queries record.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listAssistantQueriesQuerySchema);
    const result = await listAssistantQueriesForProject(supabase, user, projectId, query);
    return jsonOk(
      result.queries,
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

    const rawKey = request.headers.get("idempotency-key");
    if (rawKey === null) {
      throw validationError(
        [{ path: "Idempotency-Key", message: "The Idempotency-Key header is required" }],
        "Missing Idempotency-Key header",
      );
    }
    const idempotencyKey = parseInput(idempotencyKeySchema, rawKey);

    const body = await parseJsonBody(request, askAssistantSchema);
    await enforceAiRateLimit(supabase);
    const result = await askProjectAssistant(supabase, user, projectId, {
      ...body,
      idempotencyKey,
    });

    return jsonOk(result, result.replay ? 200 : 201);
  },
);
