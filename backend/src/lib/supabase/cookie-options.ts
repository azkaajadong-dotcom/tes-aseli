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
