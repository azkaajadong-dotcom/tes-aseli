/**
 * Safe external-link helpers (defense in depth).
 *
 * Reference source URLs are user-supplied (and the schema only accepts
 * http/https on write, but data can also reach a page through legacy rows,
 * imports or direct SQL). Every href rendered from a stored URL goes through
 * safeHttpUrl so `javascript:`, `data:` and other schemes can never become a
 * clickable link.
 */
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

export function safeHttpUrl(value: unknown): string | null {
  return isSafeHttpUrl(value) ? value.trim() : null;
}
