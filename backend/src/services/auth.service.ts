import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors/app-error";
import { mapAuthError } from "@/lib/auth/auth-errors";
import { findProfileById } from "@/repositories/profile.repository";
import type { LoginInput, RegisterInput } from "@/schemas/auth.schema";
import type {
  AuthUserView,
  CurrentUserResult,
  RegisterResult,
} from "@/types/auth";

/**
 * Authentication service built on Supabase Auth (GoTrue) via the SSR client.
 *
 * - Passwords are sent directly to Supabase Auth and never stored or logged.
 * - Cookies for the session are written by the @supabase/ssr server client.
 * - Profile rows are created by the `on_auth_user_created` database trigger;
 *   this service never inserts a profile (no duplicate rows).
 */

export function toAuthUserView(user: User): AuthUserView {
  return {
    id: user.id,
    email: user.email ?? null,
    emailConfirmed: Boolean(user.email_confirmed_at),
    createdAt: user.created_at,
  };
}

/**
 * Register a new account.
 *
 * Email confirmation behavior (Supabase Auth):
 * - Confirmation DISABLED: a session is returned immediately and auth cookies
 *   are set; `requiresEmailConfirmation` is false.
 * - Confirmation ENABLED: no session is returned (`sessionEstablished` false,
 *   `requiresEmailConfirmation` true); the user must confirm via the emailed
 *   link before logging in. For an existing confirmed email Supabase returns
 *   an obfuscated user without an error to avoid account enumeration.
 */
export async function registerUser(
  supabase: AppSupabaseClient,
  input: RegisterInput,
): Promise<RegisterResult> {
  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: input.displayName
      ? { data: { display_name: input.displayName } }
      : undefined,
  });

  if (error) throw mapAuthError(error, "auth.register");
  if (!data.user) {
    throw new AppError(
      "AUTH_UNAVAILABLE",
      "Registration could not be completed",
    );
  }

  const sessionEstablished = Boolean(data.session);
  return {
    user: toAuthUserView(data.user),
    requiresEmailConfirmation: !sessionEstablished,
    sessionEstablished,
  };
}

export async function loginUser(
  supabase: AppSupabaseClient,
  input: LoginInput,
): Promise<AuthUserView> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });

  if (error) throw mapAuthError(error, "auth.login");
  if (!data.user) {
    throw new AppError("AUTH_UNAVAILABLE", "Login could not be completed");
  }
  return toAuthUserView(data.user);
}

/**
 * Sign out of the current device (scope: "local"). Revokes the refresh token
 * server-side and clears the auth cookies. Signing out without a session is a
 * successful no-op.
 */
export async function logoutUser(supabase: AppSupabaseClient): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) throw mapAuthError(error, "auth.logout");
}

export async function getCurrentUser(
  supabase: AppSupabaseClient,
  user: User,
): Promise<CurrentUserResult> {
  const profile = await findProfileById(supabase, user.id);
  return { user: toAuthUserView(user), profile };
}
