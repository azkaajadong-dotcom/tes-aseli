/**
 * Public SEO constants shared by metadata, robots.ts and sitemap.ts.
 * The origin is configured server-side only (never from request input).
 */
export const SITE_ORIGIN = (process.env.KARSAVENA_SITE_URL ?? "https://karsavena.my.id").replace(/\/+$/, "");

/** Marketing pages that are indexable (no app/auth/private routes). */
export const PUBLIC_PATHS = [
  "/",
  "/features",
  "/how-it-works",
  "/showcase",
  "/faq",
  "/about",
  "/contact",
  "/privacy",
  "/terms",
] as const;
