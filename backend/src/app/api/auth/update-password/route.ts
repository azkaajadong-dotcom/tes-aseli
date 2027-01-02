import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonNoContent, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody } from "@/lib/validation/parse";
import { enforceAuthAccountRateLimit } from "@/lib/security/rate-limit";
import { updatePasswordSchema } from "@/schemas/auth.schema";
import { updateOwnPassword } from "@/services/auth.service";

/**
 * POST /api/auth/update-password
 *
 * Body: { password } (8..72 chars)
 * 204: password changed; all sessions for the user are revoked and the auth
 *      cookies are cleared (the client returns to sign-in).
 * 401: no verified session (the recovery link was not confirmed)
 * 422: weak password
 *
 * The user id comes from the verified session cookie — never from the body.
 * A recovery link establishes a session through POST /api/auth/confirm first.
 */
export const POST = withErrorHandling(async (request: Request) => {
  const { user, supabase } = await requireAuthenticatedUser();
  await enforceAuthAccountRateLimit(supabase, {
    action: "recovery",
    email: user.email ?? user.id,
  });
  const input = await parseJsonBody(request, updatePasswordSchema);
  await updateOwnPassword(supabase, input);
  return jsonNoContent();
});
