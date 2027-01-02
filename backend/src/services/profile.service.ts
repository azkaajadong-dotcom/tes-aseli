import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { notFound } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import { updateProfileById } from "@/repositories/profile.repository";
import type { UpdateProfileInput } from "@/schemas/auth.schema";
import type { Profile } from "@/types/auth";
import type { TablesUpdate } from "@/types/database";

/**
 * Update the authenticated user's own profile.
 *
 * Ownership is enforced two ways: the caller's id comes from the verified
 * session (never from the request body) and the database policy
 * `profiles_update_self` only permits updating the row where id = auth.uid().
 *
 * `ageGroup` can only be recorded once (accounts created before migration
 * 0042): the database trigger `profiles_protect_age_attributes` refuses to
 * change a recorded value, so the conflict is translated into a safe error
 * and a minor can never self-promote to "18-plus".
 */
export async function updateOwnProfile(
  supabase: AppSupabaseClient,
  user: User,
  input: UpdateProfileInput,
): Promise<Profile> {
  const patch: Pick<TablesUpdate<"profiles">, "display_name" | "avatar_url" | "age_group"> = {};
  if (input.displayName !== undefined) {
    patch.display_name = input.displayName;
  }
  if (input.avatarUrl !== undefined) {
    patch.avatar_url = input.avatarUrl;
  }
  if (input.ageGroup !== undefined) {
    patch.age_group = input.ageGroup;
  }

  try {
    const profile = await updateProfileById(supabase, user.id, patch);
    if (!profile) {
      throw notFound("Profile");
    }
    return profile;
  } catch (error) {
    throw translateIntegrityError(error);
  }
}
