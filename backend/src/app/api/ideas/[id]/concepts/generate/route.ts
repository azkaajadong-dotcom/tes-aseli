import { requireAuthenticatedUser } from "@/lib/auth/session";
import { enforceAiRateLimit } from "@/lib/security/rate-limit";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseInput, parseUuidParam } from "@/lib/validation/parse";
import { validationError } from "@/lib/errors/app-error";
import { idempotencyKeySchema } from "@/schemas/idea-analysis.schema";
import { generateConceptsBodySchema } from "@/schemas/concept-generation.schema";
import { generateConcepts } from "@/services/concept-generation.service";

type RouteContext = { params: Promise<{ id: string }> };

/** An empty or absent body is allowed; a non-empty body must be valid JSON. */
async function parseOptionalBody(request: Request) {
  const text = await request.text();
  if (text.trim().length === 0) return parseInput(generateConceptsBodySchema, {});
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw validationError(
      [{ path: "", message: "Request body must be valid JSON" }],
      "Invalid JSON body",
    );
  }
  return parseInput(generateConceptsBodySchema, raw);
}

/**
 * POST /api/ideas/[id]/concepts/generate
 *
 * Header: Idempotency-Key (required, 8..200 chars; scope concept_generation)
 * Body (optional, strict): {
 *   ideaVersionId?, dnaAnalysisId?, elementIds?[], instructions?, count? (1..5)
 * }
 * 201: { data: { runId, concepts, corrected, replay: false } }
 * 200: idempotent replay
 *
 * Requires editor permission (content:write). Archived ideas are rejected
 * (409). Generated concepts are persisted as origin = ai_suggestion, status =
 * draft (never auto-approved), linked to an immutable generation run and
 * recorded in the lineage graph (CONCEPT node, DERIVED_FROM the idea version).
 */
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
    const result = await generateConcepts(supabase, user, ideaId, {
      ...body,
      idempotencyKey,
    });

    return jsonOk(result, result.replay ? 200 : 201);
  },
);
