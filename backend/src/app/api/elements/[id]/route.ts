import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonNoContent, jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody, parseUuidParam } from "@/lib/validation/parse";
import { updateExtractedElementSchema } from "@/schemas/extracted-element.schema";
import {
  deleteExtractedElement,
  getExtractedElement,
  updateExtractedElement,
} from "@/services/extracted-element.service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET    /api/elements/[id]
 * PATCH  /api/elements/[id] -> update label/type/content/rationale
 * DELETE /api/elements/[id] -> 204
 */
export const GET = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const elementId = parseUuidParam(id, "id");
    const element = await getExtractedElement(supabase, user, elementId);
    return jsonOk(element);
  },
);

export const PATCH = withErrorHandling(
  async (request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const elementId = parseUuidParam(id, "id");
    const input = await parseJsonBody(request, updateExtractedElementSchema);
    const element = await updateExtractedElement(supabase, user, elementId, input);
    return jsonOk(element);
  },
);

export const DELETE = withErrorHandling(
  async (_request: Request, context: RouteContext) => {
    const { user, supabase } = await requireAuthenticatedUser();
    const { id } = await context.params;
    const elementId = parseUuidParam(id, "id");
    await deleteExtractedElement(supabase, user, elementId);
    return jsonNoContent();
  },
);
