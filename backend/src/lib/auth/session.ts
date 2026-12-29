import "server-only";
import type { User } from "@supabase/supabase-js";
import {
  createSupabaseServerClient,
  type AppSupabaseClient,
} from "@/lib/supabase/server";
import { unauthenticated } from "@/lib/errors/app-error";

export interface AuthenticatedContext {
  user: User;
  supabase: AppSupabaseClient;
}

/**
 * Return the verified auth user for the current request, or null.
 *
 * Uses getUser() (which validates the JWT with Supabase Auth) rather than
 * getSession(), because session cookies are not trustworthy server-side.
 */
export async function getAuthenticatedUser(): Promise<{
  user: User | null;
  supabase: AppSupabaseClient;
}> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { user: null, supabase };
  }
  return { user, supabase };
}

/** Require an authenticated user, or throw UNAUTHENTICATED (401). */
export async function requireAuthenticatedUser(): Promise<AuthenticatedContext> {
  const { user, supabase } = await getAuthenticatedUser();
  if (!user) {
    throw unauthenticated();
  }
  return { user, supabase };
}
