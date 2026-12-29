import { createSupabaseServerClient } from "@/lib/supabase/server";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody } from "@/lib/validation/parse";
import {
  enforceAuthAccountRateLimit,
  enforceAuthIpRateLimit,
} from "@/lib/security/rate-limit";
import { loginSchema } from "@/schemas/auth.schema";
import { loginUser } from "@/services/auth.service";

/**
 * POST /api/auth/login
 *
 * Body: { email, password }
 * 200: { data: { user } }   (session cookies are set on the response)
 * 401: invalid credentials
 * 403: email not confirmed
 * 429: rate limited (Retry-After header; per-IP ceiling + per-account bucket)
 */
export const POST = withErrorHandling(async (request: Request) => {
  const supabase = await createSupabaseServerClient();
  await enforceAuthIpRateLimit(supabase, request);
  const input = await parseJsonBody(request, loginSchema);
  await enforceAuthAccountRateLimit(supabase, { action: "login", email: input.email });
  const user = await loginUser(supabase, input);
  return jsonOk({ user });
});
