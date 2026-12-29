import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getPublicEnv } from "@/lib/env/public";

export type AppSupabaseBrowserClient = SupabaseClient<Database>;

/**
 * Browser Supabase client. Uses only NEXT_PUBLIC_* values; all access is
 * governed by Row Level Security. Never import server-only modules here.
 */
export function createSupabaseBrowserClient(): AppSupabaseBrowserClient {
  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey } =
    getPublicEnv();
  return createBrowserClient<Database>(url, publishableKey);
}
