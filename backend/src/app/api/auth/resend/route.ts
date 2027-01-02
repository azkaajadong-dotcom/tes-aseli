import { createSupabaseServerClient } from "@/lib/supabase/server";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody } from "@/lib/validation/parse";
import {
  enforceAuthAccountRateLimit,
  enforceAuthIpRateLimit,
} from "@/lib/security/rate-limit";
import { resendConfirmationSchema } from "@/schemas/auth.schema";
import { resendConfirmationEmail } from "@/services/auth.service";

/**
 * POST /api/auth/resend
 *
 * Body: { email }
 * 202: { data: { ok: true } } — the same answer for every valid email
 *      (registered, unregistered or already confirmed) so the endpoint
 *      cannot be used to enumerate accounts.
 * 429: rate limited (Retry-After)
 */
export const POST = withErrorHandling(async (request: Request) => {
  const supabase = await createSupabaseServerClient();
  await enforceAuthIpRateLimit(supabase, request);
  const input = await parseJsonBody(request, resendConfirmationSchema);
  await enforceAuthAccountRateLimit(supabase, { action: "resend", email: input.email });
  await resendConfirmationEmail(supabase, input.email);
  return jsonOk({ ok: true }, 202);
});
