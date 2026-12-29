import { createSupabaseServerClient } from "@/lib/supabase/server";
import { jsonNoContent, withErrorHandling } from "@/lib/api/handler";
import { logoutUser } from "@/services/auth.service";

/**
 * POST /api/auth/logout
 *
 * Signs out of the current device (revokes the refresh token and clears auth
 * cookies). Idempotent: logging out without a session still returns 204.
 */
export const POST = withErrorHandling(async () => {
  const supabase = await createSupabaseServerClient();
  await logoutUser(supabase);
  return jsonNoContent();
});
