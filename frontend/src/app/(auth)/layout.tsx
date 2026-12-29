import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRight, BadgeCheck, Network, Ruler } from "lucide-react";
import { BrandLink } from "@/components/layout/brand";
import { LocaleMenu } from "@/components/ui/locale-select";
import { ThemeMenu, ThemeSelect } from "@/components/ui/theme-select";

/** Auth shell: glass header, atmospheric split layout, the form on a quiet surface. */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("Auth.hero");
  const POINTS = [
    { icon: BadgeCheck, text: t("points.p1") },
    { icon: Network, text: t("points.p2") },
    { icon: Ruler, text: t("points.p3") },
  ];
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="glass-bar sticky top-0 z-40 flex h-[68px] items-center justify-between px-4 sm:px-8">
        <BrandLink href="/" />
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Below sm the segmented theme switcher is replaced by a compact theme menu so the header fits 360–390px. */}
          <div className="hidden sm:block">
            <ThemeSelect showResolved={false} tone="glass" />
          </div>
          <ThemeMenu className="sm:hidden" />
          <LocaleMenu />
        </div>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 py-8 sm:items-center sm:py-12">
        <div className="grid w-full max-w-5xl gap-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-center">
          <section className="min-w-0">
            <p className="k-rise inline-flex items-center gap-2 rounded-full border border-border-ai bg-brand-subtle px-3 py-1 text-caption font-semibold text-brand-soft-fg">
              {t("badge")}
            </p>
            <h1 className="k-rise mt-4 text-h1 text-fg sm:mt-5 sm:text-display lg:text-hero" style={{ "--k-delay": "80ms" } as React.CSSProperties}>
              {t("titleBefore")}
              <span className="text-brand">{t("titleHighlight")}</span>
              {t("titleAfter")}
            </h1>
            <p className="k-rise mt-3 max-w-[46ch] text-body text-fg-secondary sm:mt-4" style={{ "--k-delay": "160ms" } as React.CSSProperties}>
              {t("intro")}
            </p>
            <ul className="k-rise mt-8 hidden space-y-3.5 text-body text-fg lg:block" style={{ "--k-delay": "240ms" } as React.CSSProperties}>
              {POINTS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-3">
                  <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-brand-soft text-brand-soft-fg">
                    <Icon className="size-3.5" aria-hidden />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
            <p className="k-rise mt-8 hidden lg:block" style={{ "--k-delay": "320ms" } as React.CSSProperties}>
              <Link href="/how-it-works" className="inline-flex items-center gap-1 text-small font-semibold text-brand underline-offset-4 hover:underline">
                {t("howItWorks")} <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </p>
          </section>
          <section className="k-reveal w-full" style={{ "--k-delay": "120ms" } as React.CSSProperties}>
            {children}
          </section>
        </div>
      </main>
      <footer className="px-4 py-6 text-center text-caption text-fg-secondary sm:px-8">
        <Link href="/privacy" className="hover:text-fg hover:underline">{t("privacy")}</Link> · <Link href="/terms" className="hover:text-fg hover:underline">{t("terms")}</Link> · © KARSAVENA
      </footer>
    </div>
  );
}
