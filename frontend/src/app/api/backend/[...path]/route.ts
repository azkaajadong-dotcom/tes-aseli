import { NextResponse } from "next/server";

/**
 * Backend-for-Frontend (BFF) proxy.
 *
 * Browser → Frontend Next.js (/api/backend/*) → Backend API (KARSAVENA_BACKEND_URL)
 *
 * - The backend URL comes from a server-only environment variable; the path is
 *   constrained to the backend API surface (no arbitrary URLs).
 * - The Supabase session cookies are forwarded to the backend and any
 *   Set-Cookie headers it returns are re-emitted to the browser unchanged, so
 *   cookies stay first-party (HttpOnly; SameSite=Lax, set by the backend).
 * - Status code, body and the important headers (Content-Type, Accept,
 *   Idempotency-Key, Cache-Control, Retry-After) are preserved.
 * - No response is cached ("no-store" for private API data).
 */

const ALLOWED_METHODS = new Set(["GET", "POST", "PATCH", "DELETE"]);

/** Client-readable, non-sensitive hint that a Supabase session cookie exists. */
const SESSION_HINT_COOKIE = "karsavena-session-hint";
const SESSION_HINT_MAX_AGE = 60 * 60 * 24 * 30;
/** Add `Secure` in production (HTTPS). */
function hintCookieSuffix(): string {
  return process.env.NODE_ENV === "production" ? "; Secure" : "";
}

/** First path segment of backend API routes (kept in sync with backend/src/app/api). */
const ALLOWED_ROOTS = new Set([
  "auth",
  "projects",
  "ideas",
  "analyses",
  "references",
  "elements",
  "concepts",
  "decisions",
  "evaluations",
  "evaluation-criteria",
  "evidence",
  "assumptions",
  "blueprints",
  "comments",
]);

const FORWARDED_REQUEST_HEADERS = [
  "accept",
  "content-type",
  "idempotency-key",
  "accept-language",
] as const;

const FORWARDED_RESPONSE_HEADERS = [
  "content-type",
  "cache-control",
  "retry-after",
  "x-request-id",
] as const;

function backendBaseUrl(): string | null {
  const raw = process.env.KARSAVENA_BACKEND_URL;
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Client IP for the backend's rate-limit buckets.
 *
 * On Vercel the platform overwrites `x-real-ip` with the connecting client
 * address (not client-controllable); `x-forwarded-for` is also platform-set.
 * We pass that single address upstream instead of the raw browser header, so a
 * client cannot spoof its rate-limit bucket. Off Vercel (local dev / E2E) the
 * incoming header is passed through unchanged so the test fixtures keep working.
 */
function clientIpForUpstream(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (process.env.VERCEL !== "1") return forwarded;
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return forwarded?.split(",")[0]?.trim() || null;
}

function jsonError(status: number, code: string, message: string): NextResponse {
  return NextResponse.json(
    { error: { code, message } },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
}

/** Validate and build the upstream URL. Returns null for anything outside the API surface. */
function buildUpstreamPath(segments: string[]): string | null {
  if (segments.length === 0) return null;
  // Reject traversal / empty / encoded separators in any segment.
  for (const segment of segments) {
    if (!segment || segment === "." || segment === ".." || segment.includes("/") || segment.includes("\\")) {
      return null;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (decoded.includes("/") || decoded.includes("\\") || decoded === "." || decoded === "..") return null;
  }
  if (!ALLOWED_ROOTS.has(segments[0])) return null;
  return `/api/${segments.map(encodeURIComponent).join("/")}`;
}

async function proxy(request: Request, context: { params: Promise<{ path: string[] }> }): Promise<NextResponse> {
  const method = request.method.toUpperCase();
  if (!ALLOWED_METHODS.has(method)) {
    return jsonError(405, "METHOD_NOT_ALLOWED", "Method not allowed");
  }

  const base = backendBaseUrl();
  if (!base) {
    return jsonError(503, "BACKEND_NOT_CONFIGURED", "The backend service is not configured");
  }

  const { path } = await context.params;
  const upstreamPath = buildUpstreamPath(path ?? []);
  if (!upstreamPath) {
    return jsonError(404, "NOT_FOUND", "Unknown API endpoint");
  }

  const url = new URL(request.url);
  const upstreamUrl = `${base}${upstreamPath}${url.search}`;

  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  const forwardedClientIp = clientIpForUpstream(request);
  if (forwardedClientIp) headers.set("x-forwarded-for", forwardedClientIp);
  // Forward cookies from the browser to the backend (session cookies + locale).
  const cookie = request.headers.get("cookie");
  if (cookie) headers.set("cookie", cookie);
  // Ask the backend for a fresh (dynamic) response; never cache private data.
  headers.set("cache-control", "no-store");

  let body: ArrayBuffer | undefined;
  if (method !== "GET" && method !== "DELETE") {
    const text = await request.text();
    body = new TextEncoder().encode(text).buffer as ArrayBuffer;
  } else if (method === "DELETE") {
    const text = await request.text();
    if (text) body = new TextEncoder().encode(text).buffer as ArrayBuffer;
  }

  let upstream: Response;
  try {
    upstream = await fetch(upstreamUrl, {
      method,
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
    });
  } catch {
    return jsonError(502, "BACKEND_UNAVAILABLE", "The backend service is unreachable");
  }

  // Preserve the upstream status and body; copy Set-Cookie and the important headers.
  const responseHeaders = new Headers();
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value !== null) responseHeaders.set(name, value);
  }
  if (!responseHeaders.has("cache-control")) responseHeaders.set("cache-control", "private, no-store");

  const getSetCookie = (upstream.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  const setCookies = typeof getSetCookie === "function" ? getSetCookie.call(upstream.headers) : [];
  for (const cookieValue of setCookies) responseHeaders.append("set-cookie", cookieValue);

  // Non-sensitive hint so the client knows whether a session may exist without
  // probing /auth/me (which would log a 401 for anonymous visitors). It holds
  // no token — only "1" while the backend has set/kept a Supabase session cookie.
  const status = upstream.status;
  const authPath = upstreamPath;
  // Supabase SSR chunks large session cookies into `.0`, `.1`, … — match all chunks.
  const sessionCookiePattern = /^sb-[^=]*-auth-token(?:\.[0-9]+)?=/;
  const hadSessionCookie = setCookies.some((c) => sessionCookiePattern.test(c) && !/max-age=0/i.test(c));
  const clearedSessionCookie = setCookies.some((c) => sessionCookiePattern.test(c) && /max-age=0/i.test(c));
  if (authPath === "/api/auth/logout" || clearedSessionCookie) {
    responseHeaders.append("set-cookie", `${SESSION_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${hintCookieSuffix()}`);
  } else if (authPath === "/api/auth/me") {
    if (status === 200) {
      responseHeaders.append("set-cookie", `${SESSION_HINT_COOKIE}=1; Path=/; Max-Age=${SESSION_HINT_MAX_AGE}; SameSite=Lax${hintCookieSuffix()}`);
    } else if (status === 401) {
      responseHeaders.append("set-cookie", `${SESSION_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${hintCookieSuffix()}`);
    }
  } else if ((authPath === "/api/auth/login" || authPath === "/api/auth/register") && status < 300 && hadSessionCookie) {
    responseHeaders.append("set-cookie", `${SESSION_HINT_COOKIE}=1; Path=/; Max-Age=${SESSION_HINT_MAX_AGE}; SameSite=Lax${hintCookieSuffix()}`);
  }

  if (status === 204 || status === 205 || status === 304) {
    return new NextResponse(null, { status, headers: responseHeaders });
  }

  const buffer = await upstream.arrayBuffer();
  return new NextResponse(buffer, { status, headers: responseHeaders });
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
