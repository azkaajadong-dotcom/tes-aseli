import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseSearchParams, parseUuidParam } from "@/lib/validation/parse";
import { toPaginationMeta } from "@/lib/api/pagination";
import {
  createExtractedElementSchema,
  listElementsQuerySchema,
} from "@/schemas/extracted-element.schema";
import {
  createExtractedElement,
  listReferenceElements,
} from "@/services/extracted-element.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET  /api/references/[id]/elements  (paginated; filter by elementType)
 * POST /api/references/[id]/elements -> 201 { data: ExtractedElement }
 *
 * The project is resolved from the reference itself (never from the client).
 */
export const GET = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const referenceId = parseUuidParam(id, "id");
    const query = parseSearchParams(request, listElementsQuerySchema);
    const result = await listReferenceElements(supabase, user, referenceId, query);
    return jsonOk(
      result.elements,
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
    const input = await parseJsonBody(request, createExtractedElementSchema);
    const element = await createExtractedElement(
      supabase,
      user,
      referenceId,
      input,
    );
    return jsonOk(element, 201);
  },
);
