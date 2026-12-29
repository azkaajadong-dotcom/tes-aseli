import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { toPaginationMeta } from "@/lib/api/pagination";
import { parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { createEvidenceSchema, listEvidenceQuerySchema } from "@/schemas/evaluation.schema";
import { createEvidence, listProjectEvidence } from "@/services/evaluation.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/projects/[id]/evidence?page=&pageSize=&evaluationId=&conceptId=&ideaId=&evidenceType=&stance=&verificationStatus=&order=
 * POST /api/projects/[id]/evidence -> 201 { data: EvidenceRecord }
 *
 * Human-recorded evidence with real provenance (how it was obtained) and a
 * stance (supports / contradicts / mixed / unclear). New evidence always
 * starts verification_status = unverified; verification is a separate explicit
 * human decision. collection identity and timestamp come from the session.
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const projectId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listEvidenceQuerySchema);
    const result = await listProjectEvidence(supabase, user, projectId, query);
    return jsonOk(
      result.records,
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
    const input = await parseJsonBody(request, createEvidenceSchema);
    const evidence = await createEvidence(supabase, user, projectId, input);
    return jsonOk(evidence, 201);
  },
);
