import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonNoContent, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody } from "@/lib/validation/parse";
import { enforceAuthAccountRateLimit } from "@/lib/security/rate-limit";
import { deleteAccountSchema } from "@/schemas/auth.schema";
import { deleteOwnAccount } from "@/services/account.service";

/**
 * POST /api/auth/delete-account
 *
 * Body: { password, confirmOwnedProjects? }
 * 204: the authenticated user's account (and everything that cascades with
 *      it) was deleted; all sessions are revoked. The client signs out.
 * 401: wrong password (re-authentication failed) or no session
 * 409: the user owns projects and did not confirm they are deleted with the account
 * 429: rate limited (Retry-After)
 *
 * The target user id comes from the verified session cookie — never the body.
 * Reading the impact first (GET /api/auth/deletion-impact) is recommended so
 * the confirmation dialog can list what will be deleted.
 */
export const POST = withErrorHandling(async (request: Request) => {
  const { user, supabase } = await requireAuthenticatedUser();
  await enforceAuthAccountRateLimit(supabase, {
    action: "recovery",
    email: user.email ?? user.id,
  });
  const input = await parseJsonBody(request, deleteAccountSchema);
  await deleteOwnAccount(supabase, user, input);
  return jsonNoContent();
});
