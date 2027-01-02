import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/types/database";
import { hardenAuthCookieOptions, sessionCookieOptions } from "@/lib/supabase/cookie-options";
import { allowedMethodsForApiPath, methodNotAllowedResponse } from "@/lib/api/route-method-guard";

/**
 * Next.js 16 proxy (formerly middleware).
 *
 * Refreshes the Supabase auth session on navigation so Server Components and
 * Route Handlers see a valid session, and keeps auth cookies in sync.
 * Follows the @supabase/ssr guidance: call getUser() to trigger a refresh and
 * copy cookies onto the outgoing response.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  // API routes: unsupported methods on a KNOWN path get the JSON error
  // envelope with an Allow header (Next's built-in 405 has neither a body nor
  // Allow). Unknown paths fall through to the catch-all JSON 404 route.
  if (request.nextUrl.pathname.startsWith("/api/")) {
    const allowed = allowedMethodsForApiPath(request.nextUrl.pathname);
    const method = request.method.toUpperCase();
    // OPTIONS is left to Next's automatic handler (it answers 204 with the
    // correct Allow header for the route's exported methods).
    if (
      method !== "OPTIONS" &&
      allowed &&
      !allowed.includes(method) &&
      !(method === "HEAD" && allowed.includes("GET"))
    ) {
      return methodNotAllowedResponse(allowed) as unknown as NextResponse;
    }
  }

  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  // If Supabase is not configured, do not crash every request; let routes
  // surface the configuration error themselves.
  if (!url || !publishableKey) {
    return response;
  }

  const supabase = createServerClient<Database>(url, publishableKey, {
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, hardenAuthCookieOptions(name, options));
        }
        for (const [key, value] of Object.entries(headers)) {
          response.headers.set(key, value);
        }
      },
    },
  });

  // IMPORTANT: do not run code between createServerClient and getUser().
  await supabase.auth.getUser();

  return response;
}

export const config = {
  matcher: [
    // Run on everything except static assets and image optimization files.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
