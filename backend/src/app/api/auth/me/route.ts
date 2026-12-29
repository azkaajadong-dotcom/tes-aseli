import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { getCurrentUser } from "@/services/auth.service";

/**
 * GET /api/auth/me
 *
 * Verifies the session via auth.getUser() (not getSession()) and returns the
 * authenticated user plus their profile row. 401 when unauthenticated.
 */
export const GET = withErrorHandling(async () => {
  const { user, supabase } = await requireAuthenticatedUser();
  const result = await getCurrentUser(supabase, user);
  return jsonOk(result);
});
