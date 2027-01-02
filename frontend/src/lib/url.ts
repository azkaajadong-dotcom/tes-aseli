/**
 * Safe external-link helpers.
 *
 * Reference URLs are user-supplied. The form validates them, but data can also
 * arrive from restore/import or be rendered directly, so every href and every
 * stored URL goes through these helpers (defense in depth against
 * `javascript:`, `data:`, `vbscript:` and other schemes).
 */

/** True when `value` is an absolute http(s) URL with a hostname. */
export function isSafeHttpUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const url = new URL(trimmed);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/** Return the URL only when it is a safe http(s) URL; otherwise null. */
export function safeHttpUrl(value: unknown): string | null {
  return isSafeHttpUrl(value) ? value.trim() : null;
}
