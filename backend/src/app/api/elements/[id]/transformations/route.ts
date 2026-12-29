import { requireAuthenticatedUser } from "@/lib/auth/session";
import { enforceAiRateLimit } from "@/lib/security/rate-limit";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseInput, parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { validationError } from "@/lib/errors/app-error";
import {
  idempotencyKeySchema,
  listTransformationRunsQuerySchema,
  proposeTransformationBodySchema,
} from "@/schemas/reference-intelligence.schema";
import {
  listElementTransformationRunsForElement,
  proposeElementTransformation,
} from "@/services/reference-intelligence.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/elements/[id]/transformations?page=&pageSize=&order=
 *   Lists previous immutable AI transformation-opportunity runs for the
 *   extracted element (content:read).
 *
 * POST /api/elements/[id]/transformations
 *   Header: Idempotency-Key (required, 8..200 chars; scope element_transformation)
 *   Body (strict): { ideaId?, instructions? }
 *   201: { data: { transformation, corrected, replay: false } }
 *   200: idempotent replay
 *
 * Requires content:write (editor). The output keeps the source
 * characteristic, the proposed transformation (AI suggestion) and a possible
 * resulting concept direction distinct. No concept is created or approved.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const elementId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listTransformationRunsQuerySchema);
    const result = await listElementTransformationRunsForElement(
      supabase,
      user,
      elementId,
      query,
    );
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
    const elementId = parseUuidParam(id, "id");

    const rawKey = request.headers.get("idempotency-key");
    if (rawKey === null) {
      throw validationError(
        [{ path: "Idempotency-Key", message: "The Idempotency-Key header is required" }],
        "Missing Idempotency-Key header",
      );
    }
    const idempotencyKey = parseInput(idempotencyKeySchema, rawKey);
    const body = await parseJsonBody(request, proposeTransformationBodySchema);
    await enforceAiRateLimit(supabase);
    const result = await proposeElementTransformation(supabase, user, elementId, {
      ...body,
      idempotencyKey,
    });
    return jsonOk(result, result.replay ? 200 : 201);
  },
);
