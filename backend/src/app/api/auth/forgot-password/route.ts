import { createSupabaseServerClient } from "@/lib/supabase/server";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody } from "@/lib/validation/parse";
import {
  enforceAuthAccountRateLimit,
  enforceAuthIpRateLimit,
} from "@/lib/security/rate-limit";
import { requestPasswordResetSchema } from "@/schemas/auth.schema";
import { requestPasswordReset } from "@/services/auth.service";

/**
 * POST /api/auth/forgot-password
 *
 * Body: { email }
 * 202: { data: { ok: true } } — the same generic answer for every valid email
 *      (registered or not) to prevent account enumeration.
 * 429: rate limited (Retry-After)
 *
 * The emailed link returns to <site>/reset-password (with a PKCE code in the
 * browser that requested it, or a token_hash for cross-device links).
 */
export const POST = withErrorHandling(async (request: Request) => {
  const supabase = await createSupabaseServerClient();
  await enforceAuthIpRateLimit(supabase, request);
  const input = await parseJsonBody(request, requestPasswordResetSchema);
  await enforceAuthAccountRateLimit(supabase, { action: "recovery", email: input.email });
  await requestPasswordReset(supabase, input.email);
  return jsonOk({ ok: true }, 202);
});
