"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { BrandLink } from "@/components/layout/brand";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { LocaleMenu, LocaleSelect } from "@/components/ui/locale-select";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { ThemeSelect } from "@/components/ui/theme-select";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useHydrated, useSession } from "@/lib/store/hooks";
import { cn } from "@/lib/utils";

export const MARKETING_NAV: { href: string; key: "features" | "howItWorks" | "showcase" | "about" | "faq" }[] = [
  { href: "/features", key: "features" },
  { href: "/how-it-works", key: "howItWorks" },
  { href: "/showcase", key: "showcase" },
  { href: "/about", key: "about" },
  { href: "/faq", key: "faq" },
];

export function MarketingHeader() {
  const pathname = usePathname();
  const t = useTranslations("Chrome.nav");
  const tc = useTranslations("Common");
  const hydrated = useHydrated();
  const session = useSession();
  const [open, setOpen] = useState(false);
  const signedIn = hydrated && Boolean(session);

  return (
    <header className="glass-bar sticky top-0 z-40">
      <div className="mx-auto flex h-[68px] w-full max-w-[1200px] items-center gap-4 px-4 sm:px-6 lg:px-8 xl:max-w-[1340px]">
        <BrandLink href="/" />
        <nav aria-label="Main" className="ml-4 hidden items-center gap-0.5 lg:flex xl:ml-6 xl:gap-1">
          {MARKETING_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? "page" : undefined}
              className={cn(
                "relative rounded-full px-3.5 py-2 text-body font-medium whitespace-nowrap transition-[color,background-color,box-shadow] duration-200 ease-out",
                pathname === item.href
                  ? "bg-brand-soft text-brand-soft-fg shadow-[var(--k-glow)]"
                  : "text-fg-secondary hover:bg-hover hover:text-fg",
              )}
            >
              {t(item.key)}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <div className="hidden xl:block">
            <ThemeSelect showResolved={false} tone="glass" />
          </div>
          <LocaleMenu />
          {signedIn ? (
            <Button asChild size="sm">
              <Link href="/dashboard">{tc("openWorkspace")}</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/sign-in">{tc("signIn")}</Link>
              </Button>
              <Button asChild size="sm" className="hidden sm:inline-flex">
                <Link href="/sign-up">{tc("signUp")}</Link>
              </Button>
            </>
          )}
          <IconButton label={tc("openMenu")} icon={Menu} className="lg:hidden" onClick={() => setOpen(true)} tooltip={false} />
        </div>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" size="sm" hideClose aria-describedby={undefined} className="p-0">
          <VisuallyHidden>
            <SheetTitle>{tc("menu")}</SheetTitle>
          </VisuallyHidden>
          <div className="flex h-full flex-col p-4">
            <div className="flex items-center justify-between">
              <BrandLink href="/" />
              <SheetClose asChild>
                <IconButton label={tc("closeMenu")} icon={X} tooltip={false} />
              </SheetClose>
            </div>
            <nav aria-label="Main" className="mt-6 flex flex-col gap-1">
              {MARKETING_NAV.map((item) => (
                <SheetClose asChild key={item.href}>
                  <Link
                    href={item.href}
                    className={cn("flex h-11 items-center rounded-md px-3 text-body font-medium", pathname === item.href ? "bg-brand-soft text-brand-soft-fg" : "text-fg hover:bg-hover")}
                  >
                    {t(item.key)}
                  </Link>
                </SheetClose>
              ))}
            </nav>
            <div className="mt-6">
              <p className="mb-2 text-caption font-semibold text-fg-secondary">{tc("theme")}</p>
              <ThemeSelect showResolved={false} />
            </div>
            <div className="mt-6">
              <p className="mb-2 text-caption font-semibold text-fg-secondary">{tc("language")}</p>
              <LocaleSelect />
            </div>
            <div className="mt-auto space-y-2 border-t border-border pt-4">
              {signedIn ? (
                <Button asChild fullWidth size="lg">
                  <Link href="/dashboard">{tc("openWorkspace")}</Link>
                </Button>
              ) : (
                <>
                  <Button asChild fullWidth size="lg">
                    <Link href="/sign-up">{tc("signUp")}</Link>
                  </Button>
                  <Button asChild variant="secondary" fullWidth size="lg">
                    <Link href="/sign-in">{tc("signIn")}</Link>
                  </Button>
                </>
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}

const FOOTER_COLUMNS: { title: "product" | "company" | "legal"; links: { href: string; key: "features" | "howItWorks" | "showcase" | "designSystem" | "about" | "faq" | "contact" | "privacy" | "terms" }[] }[] = [
  { title: "product", links: [{ href: "/features", key: "features" }, { href: "/how-it-works", key: "howItWorks" }, { href: "/showcase", key: "showcase" }, { href: "/design-system", key: "designSystem" }] },
  { title: "company", links: [{ href: "/about", key: "about" }, { href: "/faq", key: "faq" }, { href: "/contact", key: "contact" }] },
  { title: "legal", links: [{ href: "/privacy", key: "privacy" }, { href: "/terms", key: "terms" }] },
];

export function MarketingFooter() {
  const t = useTranslations("Chrome.footer");
  return (
    <footer className="border-t border-border bg-chrome/60">
      <div className="mx-auto grid w-full max-w-[1200px] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] lg:px-8">
        <div className="space-y-3">
          <BrandLink href="/" />
          <p className="max-w-[36ch] text-small text-fg-secondary">{t("tagline")}</p>
          <p className="text-caption text-fg-secondary">{t("localBuild")}</p>
        </div>
        {FOOTER_COLUMNS.map((col) => (
          <nav key={col.title} aria-label={t(col.title)}>
            <h2 className="text-small font-semibold text-fg">{t(col.title)}</h2>
            <ul className="mt-3 space-y-2">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-small text-fg-secondary underline-offset-4 hover:text-fg hover:underline">{t(`links.${l.key}`)}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-2 px-4 py-5 text-caption text-fg-secondary sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>{t("copyright")}</p>
          <p>{t("aiNote")}</p>
        </div>
      </div>
    </footer>
  );
}
