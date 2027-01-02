import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Branded 404 page. Root-level not-found (no locale provider needed beyond
 * server translations, which read the locale cookie like every other page).
 */
export default async function NotFound() {
  const t = await getTranslations("Common");
  return (
    <main id="main-content" className="flex min-h-dvh items-center justify-center px-4 py-16">
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-8 text-center shadow-xs">
        <p className="text-caption font-semibold uppercase tracking-wide text-fg-secondary">404</p>
        <h1 className="mt-2 text-h2 text-fg">{t("notFound")}</h1>
        <p className="mt-2 text-body text-fg-secondary">{t("notFoundText")}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Button asChild leadingIcon={Compass}>
            <Link href="/">{t("backHome")}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/sign-in">{t("signIn")}</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
