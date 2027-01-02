import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { Providers } from "@/components/providers";
import { SITE_ORIGIN } from "@/lib/seo";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

// Fallback face from the brief. Not preloaded: only fetched if Jakarta lacks a glyph.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
  preload: false,
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Meta");
  const description = t("siteDescription");
  return {
    metadataBase: new URL(SITE_ORIGIN),
    title: {
      default: t("siteTitle"),
      template: "%s · KARSAVENA",
    },
    description,
    applicationName: "KARSAVENA",
    openGraph: {
      type: "website",
      siteName: "KARSAVENA",
      title: t("siteTitle"),
      description,
      url: SITE_ORIGIN,
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "KARSAVENA — From raw ideas to traceable innovation" }],
    },
    twitter: {
      card: "summary_large_image",
      title: t("siteTitle"),
      description,
      images: ["/opengraph-image"],
    },
  };
}

// The locale comes from a cookie, so every route renders per request with the right language,
// <html lang> and metadata (Next 16 Cache Components: a cookie read in the root layout blocks).
export const instant = false;

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f9fc" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1424" },
  ],
  colorScheme: "light dark",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  return (
    <html lang={locale} suppressHydrationWarning className={`${jakarta.variable} ${inter.variable}`}>
      <body className="min-h-dvh text-fg antialiased">
        <NextIntlClientProvider>
          <Providers>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
