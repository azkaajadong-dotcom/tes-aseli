import { requireAuthenticatedUser } from "@/lib/auth/session";
import { enforceAiRateLimit } from "@/lib/security/rate-limit";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseInput, parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { validationError } from "@/lib/errors/app-error";
import {
  generateBlueprintBodySchema,
  idempotencyKeySchema,
  listBlueprintsQuerySchema,
} from "@/schemas/blueprint.schema";
import { generateBlueprint, listProjectBlueprints } from "@/services/blueprint.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/projects/[id]/blueprints?page=&pageSize=&ideaId=&conceptId=&order=
 *   Lists immutable blueprint versions for the project (content:read).
 *
 * POST /api/projects/[id]/blueprints
 *   Header: Idempotency-Key (required only when includeNarrative is true;
 *           8..200 chars; scope blueprint_generation)
 *   Body (strict): { title?, ideaId?, conceptId?, includeNarrative? (default false), sourceBlueprintId? }
 *   201: { data: { blueprint, replay: false } }
 *   200: idempotent replay (narrative mode)
 *
 * Requires editor permission (content:write). The deterministic snapshot is
 * assembled from actual stored records; the optional AI narrative is grounded
 * strictly in that snapshot. Every call creates a NEW version (1, 2, …) —
 * earlier versions are never overwritten. Missing sections are recorded in
 * snapshot.missing instead of being presented as fact.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listBlueprintsQuerySchema);
    const result = await listProjectBlueprints(supabase, user, projectId, query);
    return jsonOk(
      result.blueprints,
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

    const body = await parseJsonBody(request, generateBlueprintBodySchema);

    let idempotencyKey: string | undefined;
    if (body.includeNarrative) {
      const rawKey = request.headers.get("idempotency-key");
      if (rawKey === null) {
        throw validationError(
          [
            {
              path: "Idempotency-Key",
              message: "The Idempotency-Key header is required when includeNarrative is true",
            },
          ],
          "Missing Idempotency-Key header",
        );
      }
      idempotencyKey = parseInput(idempotencyKeySchema, rawKey);
    }

    // The deterministic snapshot has no AI cost; only the AI narrative step
    // is subject to the per-user AI invocation rate limit.
    if (body.includeNarrative) {
      await enforceAiRateLimit(supabase);
    }
    const result = await generateBlueprint(supabase, user, projectId, {
      ...body,
      idempotencyKey,
    });
    return jsonOk(result, result.replay ? 200 : 201);
  },
);
