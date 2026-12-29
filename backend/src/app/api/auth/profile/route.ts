import { requireAuthenticatedUser } from "@/lib/auth/session";
import { jsonOk, withErrorHandling } from "@/lib/api/handler";
import { parseJsonBody } from "@/lib/validation/parse";
import { updateProfileSchema } from "@/schemas/auth.schema";
import { updateOwnProfile } from "@/services/profile.service";

/**
 * PATCH /api/auth/profile
 *
 * Body: { displayName?, avatarUrl? } (at least one field)
 * 200: { data: Profile }
 *
 * Only the authenticated user's own profile can be updated; the target id is
 * taken from the verified session, never from the request body.
 */
export const PATCH = withErrorHandling(async (request: Request) => {
  const { user, supabase } = await requireAuthenticatedUser();
  const input = await parseJsonBody(request, updateProfileSchema);
  const profile = await updateOwnProfile(supabase, user, input);
  return jsonOk(profile);
});
