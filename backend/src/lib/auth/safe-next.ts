/**
 * Safe post-login redirect target for the built-in backend login page.
 *
 * The web app's sign-in uses frontend/src/lib/navigation/safe-redirect.ts; this
 * is the equivalent guard for the backend's own /login page. It never trusts
 * the raw `?next=` value: only same-origin absolute paths are accepted, and
 * backslashes, control characters, protocol-relative URLs, encoded separators,
 * external URLs and the login route itself fall back to the default.
 */
const SENTINEL_ORIGIN = "https://karsavena.invalid";
// C0 controls, DEL.
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function safeNextPath(raw: string | null, fallback = "/projects"): string {
  if (typeof raw !== "string" || raw.length === 0) return fallback;
  if (CONTROL_CHARS.test(raw)) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  if (raw.includes("\\")) return fallback;
  if (/^\/%5c/i.test(raw) || /^\/%2f/i.test(raw)) return fallback;
  try {
    const url = new URL(raw, SENTINEL_ORIGIN);
    if (url.origin !== SENTINEL_ORIGIN) return fallback;
    if (url.pathname.startsWith("//")) return fallback;
    if (url.pathname === "/login" || url.pathname === "/login/" || url.pathname.startsWith("/login/")) {
      return fallback;
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
