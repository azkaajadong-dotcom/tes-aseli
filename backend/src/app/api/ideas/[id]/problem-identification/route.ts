import { requireAuthenticatedUser } from "@/lib/auth/session";
import { enforceAiRateLimit } from "@/lib/security/rate-limit";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseInput, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { validationError } from "@/lib/errors/app-error";
import {
  idempotencyKeySchema,
  identifyProblemBodySchema,
  listProblemIdentificationsQuerySchema,
} from "@/schemas/problem-identification.schema";
import {
  identifyProblem,
  listProblemIdentificationsForIdea,
} from "@/services/problem-identification.service";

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
  return parseInput(identifyProblemBodySchema, raw);
}

/**
 * GET /api/ideas/[id]/problem-identification?page=&pageSize=&order=
 *   Lists previous immutable Problem Identification runs for the idea
 *   (newest first). Requires content:read (any member).
 *
 * POST /api/ideas/[id]/problem-identification
 *   Header: Idempotency-Key (required, 8..200 chars)
 *   Body (optional): { ideaVersionId?: uuid }   (defaults to current version)
 *   201: { data: { analysis, replay } }   (200 on idempotent replay)
 *
 * Requires editor permission (content:write). Archived ideas are rejected
 * (409). The AI output is persisted as an immutable `idea_analyses` row with
 * analysis_type = 'problem_identification', origin = ai_suggestion and
 * review_status = unreviewed; the idea itself is never modified.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const ideaId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listProblemIdentificationsQuerySchema);
    const result = await listProblemIdentificationsForIdea(supabase, user, ideaId, query);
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
    const result = await identifyProblem(supabase, user, ideaId, {
      ideaVersionId: body.ideaVersionId,
      idempotencyKey,
    });

    // A replay of a completed request returns the stored analysis (200);
    // a newly created analysis returns 201.
    return jsonOk({ analysis: result.analysis, replay: result.replay }, result.replay ? 200 : 201);
  },
);
