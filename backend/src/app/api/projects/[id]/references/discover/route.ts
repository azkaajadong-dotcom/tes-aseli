import { requireAuthenticatedUser } from "@/lib/auth/session";
import { enforceAiRateLimit } from "@/lib/security/rate-limit";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseInput, parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { validationError } from "@/lib/errors/app-error";
import {
  discoverReferencesBodySchema,
  idempotencyKeySchema,
  listReferenceSuggestionsQuerySchema,
} from "@/schemas/reference-intelligence.schema";
import {
  discoverReferences,
  listReferenceSuggestionsForProject,
} from "@/services/reference-intelligence.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/projects/[id]/references/discover?page=&pageSize=&ideaId=&order=&discoveryRunId=
 *   Lists stored AI-suggested reference leads for the project (content:read).
 *   Pass `discoveryRunId` (the `runId` returned by POST or a run from
 *   GET .../discover/runs) to read the leads of ONE discovery run only.
 *
 * POST /api/projects/[id]/references/discover
 *   Header: Idempotency-Key (required, 8..200 chars; scope reference_discovery)
 *   Body (strict): { ideaId?, searchKeywords?[], industry?, desiredReferenceType?, instructions?, count? (1..8) }
 *   201: { data: { runId, searchKeywords, suggestions, corrected, replay: false } }
 *   200: idempotent replay
 *
 * Requires content:write (editor). The model has no browsing capability and
 * outputs research leads only (kind of source, keywords, what to look for,
 * verification steps) — never URLs, authors or publications. Stored leads
 * are NOT references; a human must create a real reference with actual source
 * information through POST /api/projects/[id]/references.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listReferenceSuggestionsQuerySchema);
    const result = await listReferenceSuggestionsForProject(supabase, user, projectId, query);
    return jsonOk(
      result.suggestions,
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
    const body = await parseJsonBody(request, discoverReferencesBodySchema);
    await enforceAiRateLimit(supabase);
    const result = await discoverReferences(supabase, user, projectId, {
      ...body,
      idempotencyKey,
    });
    return jsonOk(result, result.replay ? 200 : 201);
  },
);
