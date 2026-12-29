import { requireAuthenticatedUser } from "@/lib/auth/session";
import { enforceAiRateLimit } from "@/lib/security/rate-limit";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseInput, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { validationError } from "@/lib/errors/app-error";
import {
  analyseIdeaBodySchema,
  idempotencyKeySchema,
  listIdeaAnalysesQuerySchema,
} from "@/schemas/idea-analysis.schema";
import { analyseIdea, listIdeaAnalysesForIdea } from "@/services/idea-analysis.service";

type RouteContext = { params: Promise<{ id: string }> };

/** An empty or absent body is allowed; a non-empty body must be valid JSON. */
async function parseOptionalBody(request: Request) {
  const text = await request.text();
  if (text.trim().length === 0) return {};
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw validationError(
      [{ path: "", message: "Request body must be valid JSON" }],
      "Invalid JSON body",
    );
  }
  return parseInput(analyseIdeaBodySchema, raw);
}

/**
 * GET /api/ideas/[id]/analysis?page=&pageSize=&order=
 *   Lists previous immutable analysis runs for the idea (newest first).
 *
 * POST /api/ideas/[id]/analysis
 *   Header: Idempotency-Key (required, 8..200 chars)
 *   Body (optional): { ideaVersionId?: uuid }   (defaults to current version)
 *   201: { data: { analysis, replay } }
 *
 * Requires editor permission. Archived ideas are rejected (409). AI output is
 * persisted as an immutable `idea_analyses` row marked origin=ai_suggestion
 * and review_status=unreviewed; the idea itself is never modified.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const ideaId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listIdeaAnalysesQuerySchema);
    const result = await listIdeaAnalysesForIdea(supabase, user, ideaId, query);
    return jsonOk(
      result.analyses,
      200,
      toPaginationMeta(result.total, query.page, query.pageSize),
    );
  },
);

export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const ideaId = parseUuidParam(id, "id");

    const rawKey = request.headers.get("idempotency-key");
    if (rawKey === null) {
      throw validationError(
        [{ path: "Idempotency-Key", message: "The Idempotency-Key header is required" }],
        "Missing Idempotency-Key header",
      );
    }
    const idempotencyKey = parseInput(idempotencyKeySchema, rawKey);

    const body = await parseOptionalBody(request);
    await enforceAiRateLimit(supabase);
    const result = await analyseIdea(supabase, user, ideaId, {
      ideaVersionId: body.ideaVersionId,
      idempotencyKey,
    });

    // A replay of a completed request returns the stored analysis (200);
    // a newly created analysis returns 201.
    return jsonOk({ analysis: result.analysis, replay: result.replay }, result.replay ? 200 : 201);
  },
);
