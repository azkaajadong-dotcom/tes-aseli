import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SITE_ORIGIN } from "@/lib/seo";

/**
 * Localized page metadata. Reads the locale cookie through next-intl, so it runs per request
 * (the root layout already declares `instant = false` for the same reason).
 *
 * `path` — when given — adds a canonical URL and per-page Open Graph / Twitter
 * fields using the default /opengraph-image card.
 *
 * The root layout's title template appends " · KARSAVENA". A title that
 * already carries the brand (e.g. the home page) is emitted as an absolute
 * title instead, so the brand is never duplicated.
 */
export async function localizedMetadata(
  titleKey: string,
  descriptionKey?: string,
  path?: string,
): Promise<Metadata> {
  const t = await getTranslations("Meta");
  const title = t(`titles.${titleKey}`);
  const description = descriptionKey ? t(`descriptions.${descriptionKey}`) : undefined;
  const canonical = path ? `${SITE_ORIGIN}${path === "/" ? "/" : path}` : undefined;
  const hasBrand = title.includes("KARSAVENA");
  const socialTitle = hasBrand ? title : `${title} · KARSAVENA`;
  return {
    title: hasBrand ? { absolute: title } : title,
    ...(description ? { description } : {}),
    ...(canonical ? { alternates: { canonical } } : {}),
    openGraph: {
      type: "website",
      siteName: "KARSAVENA",
      title: socialTitle,
      ...(description ? { description } : {}),
      ...(canonical ? { url: canonical } : {}),
      images: [
        {
          url: "/opengraph-image",
          width: 1200,
          height: 630,
          alt: "KARSAVENA — From raw ideas to traceable innovation",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      ...(description ? { description } : {}),
      images: ["/opengraph-image"],
    },
  };
}
