import { createSupabaseServerClient } from "@/lib/supabase/server";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody } from "@/lib/validation/parse";
import { enforceAuthRecoveryIpRateLimit } from "@/lib/security/rate-limit";
import { confirmAuthSchema } from "@/schemas/auth.schema";
import { confirmEmailLink } from "@/services/auth.service";

/**
 * POST /api/auth/confirm
 *
 * Body: { code } (PKCE authorization code) OR { token_hash, type } (custom
 * email-template link, works across devices).
 * 200: { data: { next, recovery, user } } — session cookies are set on the response
 * 403: the link is invalid, expired or already used (generic message)
 * 429: rate limited (Retry-After)
 *
 * Called by the frontend /auth/confirm and /reset-password pages through the
 * BFF. The handler returns JSON (never a redirect): the browser-facing redirect
 * is done client-side so the session cookies stay first-party on the app
 * origin and the `next` target is validated by the frontend helper.
 */
export const POST = withErrorHandling(async (request: Request) => {
  const supabase = await createSupabaseServerClient();
  await enforceAuthRecoveryIpRateLimit(supabase, request);
  const input = await parseJsonBody(request, confirmAuthSchema);
  const result = await confirmEmailLink(supabase, input);
  return jsonOk(result);
});
