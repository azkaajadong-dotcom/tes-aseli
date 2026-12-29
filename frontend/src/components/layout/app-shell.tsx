"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { useHydrated, useSession } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import { CommandSearch } from "./command-search";
import { ShortcutsDialog } from "./help-menu";
import { MobileNav } from "./mobile-nav";
import { ShellProvider, useShell } from "./shell-context";
import { ShellSkeleton } from "./shell-skeleton";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

function GlobalShortcuts() {
  const { setSearchOpen } = useShell();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      } else if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setSearchOpen]);
  return null;
}

/**
 * Authenticated app chrome: sidebar (≥lg), topbar, mobile sheet, search.
 * Local preview: a "session" is a local profile; without one we go to sign-in.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const t = useTranslations("App.Shell");
  const hydrated = useHydrated();
  const session = useSession();
  const loadProjects = useAppStore((s) => s.loadProjects);

  useEffect(() => {
    if (hydrated && !session) {
      const next = `${window.location.pathname}${window.location.search}`;
      router.replace(`/sign-in?next=${encodeURIComponent(next)}`);
    }
  }, [hydrated, session, router]);

  useEffect(() => {
    if (hydrated && session) void loadProjects();
  }, [hydrated, session, loadProjects]);

  if (!hydrated) return <ShellSkeleton />;
  if (!session) return <ShellSkeleton label={t("shell.redirecting")} />;

  return (
    <ShellProvider>
      <a
        href="#main-content"
        className="sr-only z-50 rounded-sm bg-brand-solid px-4 py-2 text-small font-semibold text-on-brand focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t("shell.skipToContent")}
      </a>
      <div className="flex min-h-dvh">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 outline-none">
            {children}
          </main>
        </div>
      </div>
      <MobileNav />
      <CommandSearch />
      <ShortcutsDialog />
      <GlobalShortcuts />
    </ShellProvider>
  );
}
