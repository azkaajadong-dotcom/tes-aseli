import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables, TablesUpdate } from "@/types/database";
import type { Profile } from "@/types/auth";
import { databaseError } from "@/lib/errors/database";

/** Map a public.profiles row to the API-facing Profile shape. */
export function mapProfile(row: Tables<"profiles">): Profile {
  return {
    id: row.id,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findProfileById(
  supabase: AppSupabaseClient,
  userId: string,
): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name, avatar_url, created_at, updated_at")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw databaseError("profiles.find_by_id", error);
  return data ? mapProfile(data) : null;
}

export async function updateProfileById(
  supabase: AppSupabaseClient,
  userId: string,
  patch: Pick<TablesUpdate<"profiles">, "display_name" | "avatar_url">,
): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .update(patch)
    .eq("id", userId)
    .select("id, display_name, avatar_url, created_at, updated_at")
    .maybeSingle();

  if (error) throw databaseError("profiles.update", error);
  return data ? mapProfile(data) : null;
}
