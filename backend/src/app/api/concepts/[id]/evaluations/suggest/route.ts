import { requireAuthenticatedUser } from "@/lib/auth/session";
import { enforceAiRateLimit } from "@/lib/security/rate-limit";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseInput, parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { validationError } from "@/lib/errors/app-error";
import {
  idempotencyKeySchema,
  listEvaluationSuggestionRunsQuerySchema,
  suggestEvaluationsBodySchema,
} from "@/schemas/evaluation-suggestion.schema";
import {
  listEvaluationSuggestionRunsForConcept,
  suggestConceptEvaluations,
} from "@/services/evaluation-suggestion.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/concepts/[id]/evaluations/suggest?page=&pageSize=&order=
 *   Lists previous immutable AI evaluation-suggestion runs for the concept.
 *   Requires content:read (any member).
 *
 * POST /api/concepts/[id]/evaluations/suggest
 *   Header: Idempotency-Key (required, 8..200 chars; scope evaluation_suggestion)
 *   Body (strict): { instructions? (≤2000) }
 *   201: { data: { run, evaluations, corrected, replay: false } }
 *   200: idempotent replay
 *
 * Requires ai:invoke (editor+). Suggestions are persisted as evaluations with
 * dataClassification = "ai_prediction", sourceModel set and score null —
 * clearly separated from human and verified evaluations, immutable, and never
 * promotable to verified_fact.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const conceptId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listEvaluationSuggestionRunsQuerySchema);
    const result = await listEvaluationSuggestionRunsForConcept(supabase, user, conceptId, query);
    return jsonOk(
      result.runs,
      200,
      toPaginationMeta(result.total, query.page, query.pageSize),
    );
  },
);

export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const conceptId = parseUuidParam(id, "id");

    const rawKey = request.headers.get("idempotency-key");
    if (rawKey === null) {
      throw validationError(
        [{ path: "Idempotency-Key", message: "The Idempotency-Key header is required" }],
        "Missing Idempotency-Key header",
      );
    }
    const idempotencyKey = parseInput(idempotencyKeySchema, rawKey);
    const body = await parseJsonBody(request, suggestEvaluationsBodySchema);
    await enforceAiRateLimit(supabase);
    const result = await suggestConceptEvaluations(supabase, user, conceptId, {
      ...body,
      idempotencyKey,
    });
    return jsonOk(result, result.replay ? 200 : 201);
  },
);
