import { API_ROUTE_METHODS } from "@/lib/api/route-methods";

/**
 * Match a request path against the generated API route table and return the
 * methods the matched handler exports (or null when no route matches — the
 * catch-all route answers unknown paths with a JSON 404).
 *
 * Segments: literal, `[param]` (one segment) and `[...rest]` (one or more).
 * The catch-all `[...path]` is ignored here so a concrete route always wins.
 */
function matchSegments(pattern: readonly string[], actual: readonly string[]): boolean {
  for (let i = 0; i < pattern.length; i += 1) {
    const part = pattern[i]!;
    if (part.startsWith("[...") && part.endsWith("]")) {
      return actual.length >= i + 1;
    }
    if (i >= actual.length) return false;
    if (part.startsWith("[") && part.endsWith("]")) continue;
    if (decodeURIComponentSafe(part) !== decodeURIComponentSafe(actual[i]!)) return false;
  }
  return actual.length === pattern.length;
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** The allowed methods for a concrete API path, or null when no concrete route matches. */
export function allowedMethodsForApiPath(pathname: string): readonly string[] | null {
  if (!pathname.startsWith("/api/")) return null;
  const segments = pathname.slice("/api/".length).split("/").filter(Boolean);
  for (const route of API_ROUTE_METHODS) {
    if (route.segments.some((s) => s.startsWith("[..."))) continue;
    if (matchSegments(route.segments, segments)) return route.methods;
  }
  return null;
}

/**
 * Build the JSON 405 response used when a known API path is called with a
 * method it does not export. RFC 9110 requires the `Allow` header.
 */
export function methodNotAllowedResponse(allowed: readonly string[]): Response {
  // HEAD is always available whenever GET is (Next adds it automatically).
  const methods = new Set(allowed);
  if (methods.has("GET")) methods.add("HEAD");
  return new Response(
    JSON.stringify({
      error: { code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
    }),
    {
      status: 405,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "private, no-store",
        Allow: [...methods].join(", "),
      },
    },
  );
}
