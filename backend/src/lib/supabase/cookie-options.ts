/**
 * Hardened Supabase session cookie options.
 *
 * The session is only ever read on the server (Server Components, Route
 * Handlers, the Next.js proxy). No browser Supabase client is used by the API
 * or the internal UI, so auth cookies can be HttpOnly — page JavaScript cannot
 * read the session token. `secure` is enabled in production (HTTPS); local
 * development over http://127.0.0.1 omits it so the browser keeps the cookie.
 *
 * Kept free of `server-only`/`next/headers` imports so it can be used from the
 * Next.js proxy (edge runtime) as well as Route Handlers.
 */
export interface SessionCookieOptions {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
}

export function sessionCookieOptions(): SessionCookieOptions {
  // Default: Secure in production only. An explicit override lets a local
  // production build (http://127.0.0.1) or a TLS-terminating test proxy opt out.
  const override = process.env.SESSION_COOKIE_SECURE;
  const secure = override === "true" ? true : override === "false" ? false : process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
  };
}

/**
 * PKCE code-verifier cookie lifetime (seconds).
 *
 * @supabase/ssr defaults every auth cookie to a 400-day max age — far too long
 * for a short-lived PKCE verifier, which is only useful while the emailed link
 * (Supabase `otp_expiry`, 1 hour by default) is still valid. Verifier cookies
 * are clamped to 24 hours (covers longer configured OTP windows) and are
 * deleted as soon as the code is exchanged.
 */
const DEFAULT_PKCE_VERIFIER_MAX_AGE_SECONDS = 60 * 60 * 24;

export function pkceVerifierMaxAgeSeconds(): number {
  const raw = (process.env.PKCE_VERIFIER_MAX_AGE_SECONDS ?? "").trim();
  if (!raw) return DEFAULT_PKCE_VERIFIER_MAX_AGE_SECONDS;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 60 || parsed > DEFAULT_PKCE_VERIFIER_MAX_AGE_SECONDS) {
    return DEFAULT_PKCE_VERIFIER_MAX_AGE_SECONDS;
  }
  return parsed;
}

/** True for the PKCE storage keys written by @supabase/auth-js / @supabase/ssr. */
export function isPkceVerifierCookieName(name: string): boolean {
  return name.endsWith("-code-verifier");
}

/**
 * The cookie options actually written for an auth cookie: the hardened session
 * options plus a clamped max age for PKCE verifier cookies (the library forces
 * 400 days on every cookie it writes, overriding cookieOptions.maxAge).
 */
export function hardenAuthCookieOptions(
  name: string,
  options: Record<string, unknown>,
): Record<string, unknown> & SessionCookieOptions {
  const base: Record<string, unknown> = { ...options, ...sessionCookieOptions() };
  if (
    isPkceVerifierCookieName(name) &&
    typeof base.maxAge === "number" &&
    base.maxAge > pkceVerifierMaxAgeSeconds()
  ) {
    return { ...base, maxAge: pkceVerifierMaxAgeSeconds() } as unknown as Record<string, unknown> & SessionCookieOptions;
  }
  return base as Record<string, unknown> & SessionCookieOptions;
}
