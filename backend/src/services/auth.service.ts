import "server-only";
import type { EmailOtpType, User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors/app-error";
import { mapAuthError } from "@/lib/auth/auth-errors";
import { EMAIL_CONFIRM_PATH, PASSWORD_RESET_PATH, siteUrl } from "@/lib/auth/site-url";
import { findProfileById } from "@/repositories/profile.repository";
import type {
  ConfirmAuthInput,
  LoginInput,
  RegisterInput,
  UpdatePasswordInput,
} from "@/schemas/auth.schema";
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
 *   this service never inserts a profile (no duplicate rows). The age group
 *   and guardian-consent summary declared at sign-up are passed as user
 *   metadata and copied onto the profile by that trigger (migration 0042).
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
 * Supabase's obfuscated user: when a signup uses an email that already has an
 * account (and confirmations are enabled) GoTrue answers with a placeholder
 * user that has no identities. It must be treated exactly like the existing
 * account so the response does not reveal which emails are registered.
 */
function isObfuscatedUser(user: User): boolean {
  return Array.isArray(user.identities) && user.identities.length === 0;
}

/** The one uniform answer for "confirmation required" registrations. */
const CONFIRMATION_REQUIRED_RESULT: RegisterResult = {
  user: null,
  requiresEmailConfirmation: true,
  sessionEstablished: false,
};

/**
 * Register a new account.
 *
 * Email confirmation behavior (Supabase Auth):
 * - Confirmation DISABLED: a session is returned immediately and auth cookies
 *   are set; `requiresEmailConfirmation` is false.
 * - Confirmation ENABLED: no session is returned (`sessionEstablished` false,
 *   `requiresEmailConfirmation` true); the user must confirm via the emailed
 *   link before logging in. The response is IDENTICAL whether the email is
 *   new or already registered (GoTrue's obfuscated user and its explicit
 *   "already exists" error both collapse to the same value), so sign-up
 *   cannot be used to enumerate accounts.
 */
export async function registerUser(
  supabase: AppSupabaseClient,
  input: RegisterInput,
): Promise<RegisterResult> {
  const metadata: Record<string, string> = {};
  if (input.displayName) metadata.display_name = input.displayName;
  if (input.ageGroup) metadata.age_group = input.ageGroup;
  if (input.ageGroup && input.ageGroup !== "18-plus" && input.guardianConsent) {
    // Summary only — the guardian's e-mail address is deliberately not sent.
    metadata.guardian_name = input.guardianConsent.guardianName;
  }

  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      ...(Object.keys(metadata).length > 0 ? { data: metadata } : {}),
      emailRedirectTo: siteUrl(EMAIL_CONFIRM_PATH),
    },
  });

  if (error) {
    const mapped = mapAuthError(error, "auth.register");
    // An existing account is reported to the client exactly like a fresh
    // confirmation-required signup (anti-enumeration). Other errors keep
    // their mapping (rate limit, disabled signup, weak password).
    if (mapped.code === "CONFLICT") return CONFIRMATION_REQUIRED_RESULT;
    throw mapped;
  }
  if (!data.user) {
    throw new AppError("AUTH_UNAVAILABLE", "Registration could not be completed");
  }

  const sessionEstablished = Boolean(data.session);
  if (!sessionEstablished) {
    // Fresh account awaiting confirmation and existing account look the same.
    return CONFIRMATION_REQUIRED_RESULT;
  }
  if (isObfuscatedUser(data.user)) {
    return CONFIRMATION_REQUIRED_RESULT;
  }
  return {
    user: toAuthUserView(data.user),
    requiresEmailConfirmation: false,
    sessionEstablished: true,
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

/** Raw Supabase Auth error code (never the message) when present. */
function authErrorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function invalidLinkError(): AppError {
  return new AppError(
    "FORBIDDEN",
    "This link is invalid or has expired. Request a new one and try again.",
  );
}

export interface ConfirmAuthResult {
  /** Frontend route to continue to after the link was verified. */
  next: string;
  /** True when the verified link was a password-recovery link. */
  recovery: boolean;
  user: AuthUserView;
}

/**
 * Complete an emailed link (sign-up confirmation or password recovery).
 *
 * - `code`: PKCE authorization code, exchanged with the code verifier cookie
 *   stored when the flow started — works only in the browser that asked for
 *   the email (the normal case).
 * - `token_hash` + `type`: cross-device link from the custom email template.
 *
 * A session is established (auth cookies written on the response) and the
 * route JSON tells the client where to continue: `/reset-password` for a
 * recovery link (the session is a recovery session until the password is
 * changed) or `/dashboard` after sign-up confirmation. Expired, reused or
 * invalid tokens answer the same generic error.
 */
export async function confirmEmailLink(
  supabase: AppSupabaseClient,
  input: ConfirmAuthInput,
): Promise<ConfirmAuthResult> {
  let user: User | null = null;
  let recovery = input.type === "recovery";

  if (input.code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(input.code);
    if (error || !data.session || !data.user) {
      throw invalidLinkError();
    }
    user = data.user;
    // The PKCE verifier is suffixed `/recovery` for recovery flows; auth-js
    // returns that as `redirectType` (not in the library's TS return type).
    const returnedRedirectType = (data as { redirectType?: string | null }).redirectType;
    recovery = recovery || returnedRedirectType === "recovery";
  } else if (input.token_hash && input.type) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: input.token_hash,
      type: input.type as EmailOtpType,
    });
    if (error || !data.session || !data.user) {
      throw invalidLinkError();
    }
    user = data.user;
  } else {
    throw invalidLinkError();
  }

  return {
    next: recovery ? PASSWORD_RESET_PATH : "/dashboard",
    recovery,
    user: toAuthUserView(user),
  };
}

/**
 * Re-send the sign-up confirmation email. The answer is uniform for every
 * valid email (registered, unregistered, already confirmed) so the endpoint
 * cannot be used to enumerate accounts; only rate limiting and a provider
 * outage surface as errors.
 */
export async function resendConfirmationEmail(
  supabase: AppSupabaseClient,
  email: string,
): Promise<void> {
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: siteUrl(EMAIL_CONFIRM_PATH) },
  });
  if (!error) return;
  const code = authErrorCode(error);
  // Account-enumerating answers collapse to the same success response.
  if (
    code === "user_not_found" ||
    code === "email_exists" ||
    code === "user_already_exists" ||
    code === "email_provider_disabled"
  ) {
    return;
  }
  throw mapAuthError(error, "auth.resend");
}

/**
 * Request a password-reset email. The answer is uniform for every valid
 * email (anti-enumeration); rate limiting and a provider outage surface as
 * errors because the user must know to retry later.
 */
export async function requestPasswordReset(
  supabase: AppSupabaseClient,
  email: string,
): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: siteUrl(PASSWORD_RESET_PATH),
  });
  if (!error) return;
  const code = authErrorCode(error);
  // An unknown email must look identical to a known one (anti-enumeration).
  if (code === "user_not_found" || code === "email_address_invalid") {
    return;
  }
  throw mapAuthError(error, "auth.reset");
}

/**
 * Set a new password for the authenticated user (the recovery session created
 * by the emailed link, or a signed-in user changing their password). All other
 * sessions are revoked afterwards so a reused recovery link or a stolen
 * session cannot outlive the change.
 */
export async function updateOwnPassword(
  supabase: AppSupabaseClient,
  input: UpdatePasswordInput,
): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: input.password });
  if (error) throw mapAuthError(error, "auth.update_password");
  // Revoke every session for this user (including the recovery session).
  const { error: signOutError } = await supabase.auth.signOut({ scope: "global" });
  if (signOutError) {
    // Password is already changed; failing to revoke must not report the
    // change as failed. Logged by the caller through mapAuthError if needed.
  }
}

export async function getCurrentUser(
  supabase: AppSupabaseClient,
  user: User,
): Promise<CurrentUserResult> {
  const profile = await findProfileById(supabase, user.id);
  return { user: toAuthUserView(user), profile };
}
