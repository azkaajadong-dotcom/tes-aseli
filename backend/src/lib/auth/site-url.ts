import "server-only";
import { logger } from "@/lib/security/logger";

/**
 * Public origin of the KARSAVENA web app used to build email redirect links
 * (confirmation / password recovery).
 *
 * Resolution order:
 *  1. `KARSAVENA_SITE_URL` (server-only env) — preferred; set it per
 *     environment (e.g. a preview/staging origin).
 *  2. In production, the known public origin `https://karsavena.my.id` as a
 *     safe default, with a one-time warning — so sign-up/reset links work even
 *     when the variable has not been configured yet. The Supabase Auth redirect
 *     allow-list accepts `<that origin>/auth/confirm` and `/reset-password`.
 *  3. Outside production, the local dev origin `http://127.0.0.1:3000`.
 *
 * The value is never taken from request input. Keep `<origin>/auth/confirm`
 * and `<origin>/reset-password` in the Supabase Auth redirect allow-list.
 */
const LOCAL_FALLBACK = "http://127.0.0.1:3000";
const PRODUCTION_DEFAULT_ORIGIN = "https://karsavena.my.id";

function normalizeOrigin(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

let warnedAboutDefault = false;

export function getSiteOrigin(): string {
  const configured = (process.env.KARSAVENA_SITE_URL ?? "").trim();
  const origin = configured ? normalizeOrigin(configured) : null;
  if (origin) return origin;
  if (configured) {
    logger.warn("KARSAVENA_SITE_URL is not a valid http(s) origin; using the default origin");
  }
  if (process.env.NODE_ENV === "production") {
    if (!warnedAboutDefault) {
      warnedAboutDefault = true;
      logger.warn(
        "KARSAVENA_SITE_URL is not configured; email links use the default production origin (https://karsavena.my.id).",
      );
    }
    return PRODUCTION_DEFAULT_ORIGIN;
  }
  return LOCAL_FALLBACK;
}

/** Absolute frontend URL for a path ("/auth/confirm" -> "<site>/auth/confirm"). */
export function siteUrl(pathname: string): string {
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${getSiteOrigin()}${path}`;
}

/** Frontend routes that receive emailed links. */
export const EMAIL_CONFIRM_PATH = "/auth/confirm";
export const PASSWORD_RESET_PATH = "/reset-password";
