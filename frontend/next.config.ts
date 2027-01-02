import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

/**
 * Security headers applied to every response, mirroring the backend.
 * The CSP allows Next.js inline hydration scripts/styles (`'unsafe-inline'`)
 * while keeping connections same-origin: the browser only talks to the BFF
 * (`/api/backend/*`), never directly to the backend or Supabase.
 *
 * React's development build requires `eval()`; `'unsafe-eval'` is added only
 * when NODE_ENV !== "production" so the production CSP stays strict.
 */
const isDev = process.env.NODE_ENV !== "production";
const scriptSrc = isDev ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'" : "script-src 'self' 'unsafe-inline'";
const securityHeaders = [
  // HSTS: Vercel also sends this at the edge; declared here so the policy is
  // versioned with the app (2 years, includeSubDomains, preload).
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      scriptSrc,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "connect-src 'self'",
      "font-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: {
    // App pages are server-backed: they render a skeleton until browser data loads, so the
    // automatic instant-navigation check cannot render them. Validate only segments that opt in.
    instantInsights: { validationLevel: "manual-warning" },
  },
  turbopack: {
    // The parent folder has its own package-lock.json; pin the app root explicitly.
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
