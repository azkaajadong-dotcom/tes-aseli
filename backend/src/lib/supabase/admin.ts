import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getPublicEnv } from "@/lib/env/public";
import { getServerEnv } from "@/lib/env/server";

export type AppSupabaseAdminClient = SupabaseClient<Database>;

/**
 * Service-role Supabase client. BYPASSES Row Level Security.
 *
 * Rules:
 * - Only import this module from server-side code that has already authorized
 *   the caller (see src/lib/auth/authorization.ts).
 * - Never return its results without re-checking project membership.
 * - Returns null when SUPABASE_SERVICE_ROLE_KEY is not configured so callers
 *   must handle its absence explicitly.
 */
export function createSupabaseAdminClient(): AppSupabaseAdminClient | null {
  const { NEXT_PUBLIC_SUPABASE_URL: url } = getPublicEnv();
  const { SUPABASE_SERVICE_ROLE_KEY } = getServerEnv();
  if (!SUPABASE_SERVICE_ROLE_KEY) return null;

  return createClient<Database>(url, SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
