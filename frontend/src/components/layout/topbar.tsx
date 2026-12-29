"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Menu, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Kbd } from "@/components/ui/kbd";
import { BrandMark } from "./brand";
import { HelpMenu } from "./help-menu";
import { NotificationsPopover } from "./notifications-popover";
import { useShell } from "./shell-context";
import { UserMenu } from "./user-menu";

export function Topbar() {
  const t = useTranslations("App.Shell.topbar");
  const tCommon = useTranslations("App.Shell.common");
  const { setMobileNavOpen, setSearchOpen } = useShell();
  return (
    <header className="glass-bar sticky top-0 z-30 flex h-[68px] shrink-0 items-center gap-2 px-3 md:gap-3 md:px-6 lg:px-8">
      <IconButton
        label={t("openNavigation")}
        icon={Menu}
        className="lg:hidden"
        onClick={() => setMobileNavOpen(true)}
        tooltip={false}
      />
      <Link href="/dashboard" className="rounded-sm lg:hidden" aria-label={t("dashboardAria")}>
        <BrandMark className="size-7" />
      </Link>

      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        className="ml-1 hidden h-10 min-w-0 w-full max-w-md items-center gap-2 rounded-full border border-border-strong bg-surface/80 px-3.5 text-left text-body text-fg-secondary shadow-xs transition-[border-color,color,background-color] duration-200 hover:border-border-control hover:text-fg md:flex"
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{t("searchPlaceholder")}</span>
        <span className="flex gap-1" aria-hidden>
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd>
        </span>
        <span className="sr-only">{t("shortcutSr")}</span>
      </button>

      <div className="ml-auto flex items-center gap-1 md:gap-2">
        <IconButton label={tCommon("search")} icon={Search} className="md:hidden" onClick={() => setSearchOpen(true)} tooltip={false} />
        <Button asChild size="sm" leadingIcon={Plus} className="hidden sm:inline-flex">
          <Link href="/projects/new">
            <Plus aria-hidden />
            {tCommon("newProject")}
          </Link>
        </Button>
        <NotificationsPopover />
        <div className="hidden sm:block">
          <HelpMenu />
        </div>
        <UserMenu />
      </div>
    </header>
  );
}
