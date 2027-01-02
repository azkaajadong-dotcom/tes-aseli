import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { getAccountDeletionImpact } from "@/services/account.service";

/**
 * GET /api/auth/deletion-impact
 *
 * Describes what deleting the signed-in account will remove or leave behind:
 * projects the user owns (deleted with the account, cascade) and projects of
 * other people where the user collaborates (kept; the user is removed).
 * 200: { data: { ownedProjects, collaborativeProjects, ownedCount, collaborativeCount } }
 */
export const GET = withErrorHandling(async () => {
  const { user, supabase } = await requireAuthenticatedUser();
  const impact = await getAccountDeletionImpact(supabase, user);
  return jsonOk(impact);
});
