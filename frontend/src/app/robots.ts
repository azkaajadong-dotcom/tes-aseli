import type { MetadataRoute } from "next";
import { PUBLIC_PATHS, SITE_ORIGIN } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: [...PUBLIC_PATHS],
        // The app, auth flows, API proxy and internal style guide are not for indexing.
        disallow: ["/api/", "/dashboard", "/projects", "/settings", "/profile", "/notifications", "/community", "/search", "/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/auth/", "/dev/", "/design-system"],
      },
    ],
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
    host: SITE_ORIGIN,
  };
}
