"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui";

/** Top navigation bar for authenticated pages. */
export function AppShell({ children }: { children: ReactNode }) {
  const { user, profile, logout } = useSession();
  const router = useRouter();

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white/90 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
          <nav className="flex items-center gap-4" aria-label="Main">
            <Link href="/projects" className="text-sm font-semibold tracking-tight">
              KARSAVENA
            </Link>
            <Link
              href="/projects"
              className="text-sm text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-neutral-100"
            >
              Projects
            </Link>
            <Link
              href="/settings"
              className="text-sm text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-neutral-100"
            >
              Settings
            </Link>
          </nav>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-neutral-500 sm:inline dark:text-neutral-400">
              {profile?.displayName ?? user?.email ?? ""}
            </span>
            <Button variant="secondary" size="sm" onClick={() => void handleLogout()}>
              Log out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
