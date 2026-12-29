import { requireAuthenticatedUser } from "@/lib/auth/session";
import { enforceAiRateLimit } from "@/lib/security/rate-limit";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseInput, parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { validationError } from "@/lib/errors/app-error";
import {
  extractElementsBodySchema,
  idempotencyKeySchema,
  listReferenceExtractionsQuerySchema,
} from "@/schemas/reference-intelligence.schema";
import {
  extractReferenceElements,
  listReferenceExtractionsForReference,
} from "@/services/reference-intelligence.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/references/[id]/extractions?page=&pageSize=&order=
 *   Lists previous immutable AI element-extraction runs for the reference.
 *   Requires content:read (any member).
 *
 * POST /api/references/[id]/extractions
 *   Header: Idempotency-Key (required, 8..200 chars; scope reference_extraction)
 *   Body (strict): { referenceText? (20..30000 chars), ideaId? }
 *   201: { data: { extraction, elements, corrected, replay: false } }
 *   200: idempotent replay
 *
 * Requires content:write (editor). The model extracts ONLY from the supplied
 * referenceText (or the stored reference summary when no text is given).
 * Every extracted element must quote a verbatim sourceExcerpt from that
 * source; ungrounded elements are removed and counted in rejectedCount.
 * Persisted elements are origin = ai_suggestion (never auto-approved).
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const referenceId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listReferenceExtractionsQuerySchema);
    const result = await listReferenceExtractionsForReference(
      supabase,
      user,
      referenceId,
      query,
    );
    return jsonOk(
      result.extractions,
      200,
      toPaginationMeta(result.total, query.page, query.pageSize),
    );
  },
);

export const POST = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const referenceId = parseUuidParam(id, "id");

    const rawKey = request.headers.get("idempotency-key");
    if (rawKey === null) {
      throw validationError(
        [{ path: "Idempotency-Key", message: "The Idempotency-Key header is required" }],
        "Missing Idempotency-Key header",
      );
    }
    const idempotencyKey = parseInput(idempotencyKeySchema, rawKey);
    const body = await parseJsonBody(request, extractElementsBodySchema);
    await enforceAiRateLimit(supabase);
    const result = await extractReferenceElements(supabase, user, referenceId, {
      ...body,
      idempotencyKey,
    });
    return jsonOk(result, result.replay ? 200 : 201);
  },
);
