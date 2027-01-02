/**
 * Safe post-authentication redirect targets.
 *
 * Every `?next=` style destination must go through `sanitizeNextPath` before it
 * is passed to `router.push`/`router.replace`. The helper never trusts the raw
 * query value:
 *
 * - only same-origin, absolute-path values ("/projects/abc") are accepted;
 * - protocol-relative ("//evil.com"), backslash ("/\\evil.com"), control
 *   characters, encoded separators ("/%5Cevil.com", "/%2F%2Fevil.com") and
 *   absolute URLs ("https://evil.com", "javascript:...") are rejected;
 * - the value is parsed with the WHATWG URL parser against a fixed sentinel
 *   origin and the parsed origin must still be that sentinel;
 * - authentication routes (/sign-in, /sign-up, /forgot-password, /auth/*) are
 *   rejected so a crafted link cannot cause a redirect loop.
 *
 * Rejected values fall back to the given default ("/dashboard").
 */

/** Sentinel origin used only to resolve relative paths; never navigated to. */
const SENTINEL_ORIGIN = "https://karsavena.invalid";

/** Route prefixes that must never be the destination of `?next=`. */
const BLOCKED_PREFIXES = ["/sign-in", "/sign-up", "/forgot-password", "/auth/"] as const;

// C0 controls, DEL and BS/vertical tab etc. — never valid in an app path.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** True when `pathname` equals `prefix` or lives under it (not a sibling like /sign-inbox). */
function matchesPrefix(pathname: string, prefix: string): boolean {
  if (prefix.endsWith("/")) return pathname.startsWith(prefix);
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function sanitizeNextPath(raw: string | null | undefined, fallback = "/dashboard"): string {
  if (typeof raw !== "string" || raw.length === 0) return fallback;
  // Reject whitespace/control characters before any normalization.
  if (CONTROL_CHARS.test(raw)) return fallback;
  // Must be an absolute path on this origin: leading single slash, never "//".
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  // Backslashes are treated as path separators by WHATWG URL parsers in
  // special schemes ("/\\evil.com" resolves to https://evil.com/).
  if (raw.includes("\\")) return fallback;
  // Reject percent-encoded backslashes or slashes directly after the first
  // slash ("/%5Cevil.com", "/%2F%2Fevil.com") — browsers/parsers may decode them.
  if (/^\/%5c/i.test(raw) || /^\/%2f/i.test(raw)) return fallback;

  let url: URL;
  try {
    url = new URL(raw, SENTINEL_ORIGIN);
  } catch {
    return fallback;
  }
  // The parsed URL must stay on the sentinel origin.
  if (url.origin !== SENTINEL_ORIGIN) return fallback;
  // `new URL` normalizes a backslash into "/", so re-check the parsed pathname
  // for "//" (protocol-relative) that could have slipped through encoding.
  if (url.pathname.startsWith("//")) return fallback;
  if (BLOCKED_PREFIXES.some((prefix) => matchesPrefix(url.pathname, prefix))) return fallback;

  return `${url.pathname}${url.search}${url.hash}`;
}
