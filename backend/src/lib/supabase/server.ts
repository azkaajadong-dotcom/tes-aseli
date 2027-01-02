import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getPublicEnv } from "@/lib/env/public";
import { hardenAuthCookieOptions, sessionCookieOptions } from "@/lib/supabase/cookie-options";

export type AppSupabaseClient = SupabaseClient<Database>;

/**
 * Server-side Supabase client bound to the current request's auth cookies.
 *
 * Always create a fresh client per request — never cache across requests.
 * This client respects Row Level Security: it acts as the authenticated user.
 */
export async function createSupabaseServerClient(): Promise<AppSupabaseClient> {
  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey } =
    getPublicEnv();
  const cookieStore = await cookies();

  return createServerClient<Database>(url, publishableKey, {
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, hardenAuthCookieOptions(name, options));
          }
        } catch {
          // Called from a Server Component where cookies are read-only.
          // Session refresh is handled by src/proxy.ts; safe to ignore here.
        }
      },
    },
  });
}
