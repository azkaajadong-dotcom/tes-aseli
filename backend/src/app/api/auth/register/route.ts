import { createSupabaseServerClient } from "@/lib/supabase/server";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody } from "@/lib/validation/parse";
import {
  enforceAuthAccountRateLimit,
  enforceAuthIpRateLimit,
} from "@/lib/security/rate-limit";
import { registerSchema } from "@/schemas/auth.schema";
import { registerUser } from "@/services/auth.service";

/**
 * POST /api/auth/register
 *
 * Body: { email, password, displayName? }
 * 201: { data: { user, requiresEmailConfirmation, sessionEstablished } }
 * 429: rate limited (Retry-After header; per-IP ceiling + per-account bucket)
 *
 * When email confirmation is disabled in Supabase Auth a session is created
 * immediately (cookies set, sessionEstablished = true). When it is enabled no
 * session is created and the client must wait for the confirmation link.
 */
export const POST = withErrorHandling(async (request: Request) => {
  const supabase = await createSupabaseServerClient();
  await enforceAuthIpRateLimit(supabase, request);
  const input = await parseJsonBody(request, registerSchema);
  await enforceAuthAccountRateLimit(supabase, { action: "register", email: input.email });
  const result = await registerUser(supabase, input);
  return jsonOk(result, 201);
});
