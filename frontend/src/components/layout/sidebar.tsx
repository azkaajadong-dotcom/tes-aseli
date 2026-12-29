"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { HardDrive, PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { usePreferences } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import { cn } from "@/lib/utils";
import { BrandLink } from "./brand";
import { NavList } from "./nav-list";
import { ProjectSwitcher } from "./project-switcher";

/** Shared sidebar body — used by the desktop sidebar and the mobile sheet. */
export function SidebarContent({
  collapsed = false,
  onNavigate,
  surface = "chrome",
  showCollapse = false,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
  surface?: "chrome" | "raised";
  showCollapse?: boolean;
}) {
  const setPreference = useAppStore((s) => s.setPreference);
  const t = useTranslations("App.Shell.sidebar");
  const tCommon = useTranslations("App.Shell.common");
  return (
    <div className="flex h-full flex-col">
      <div className={cn("flex h-[68px] shrink-0 items-center gap-2 px-4", collapsed && "justify-center px-0")}>
        <BrandLink href="/dashboard" collapsed={collapsed} className={collapsed ? "" : "flex-1"} />
        {showCollapse && !collapsed ? (
          <IconButton
            label={t("collapse")}
            icon={PanelLeftClose}
            variant="chrome"
            size="sm"
            tooltipSide="right"
            onClick={() => setPreference("sidebarCollapsed", true)}
          />
        ) : null}
      </div>
      <div className={cn("px-3 pb-3", collapsed && "px-2")}>
        <ProjectSwitcher collapsed={collapsed} onNavigate={onNavigate} />
      </div>
      <div className={cn("min-h-0 flex-1 overflow-y-auto px-3 py-1", collapsed && "px-2")}>
        <NavList collapsed={collapsed} onNavigate={onNavigate} surface={surface} />
      </div>
      <div className={cn("shrink-0 space-y-1 border-t border-border px-3 py-3", collapsed && "px-2")}>
        {showCollapse && collapsed ? (
          <div className="flex justify-center">
            <IconButton
              label={t("expand")}
              icon={PanelLeftOpen}
              variant="chrome"
              size="sm"
              tooltipSide="right"
              onClick={() => setPreference("sidebarCollapsed", false)}
            />
          </div>
        ) : null}
        <SidebarFooterLink href="/settings" icon={Settings} label={tCommon("settings")} collapsed={collapsed} onNavigate={onNavigate} surface={surface} />
        <SidebarFooterLink
          href="/settings?tab=privacy"
          icon={HardDrive}
          label={t("localPreview")}
          detail={t("localPreviewDetail")}
          collapsed={collapsed}
          onNavigate={onNavigate}
          surface={surface}
        />
      </div>
    </div>
  );
}

function SidebarFooterLink({
  href,
  icon: Icon,
  label,
  detail,
  collapsed,
  onNavigate,
  surface,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  label: string;
  detail?: string;
  collapsed?: boolean;
  onNavigate?: () => void;
  surface: "chrome" | "raised";
}) {
  const link = (
    <Link
      href={href}
      onClick={onNavigate}
      aria-label={collapsed ? `${label}${detail ? ` — ${detail}` : ""}` : undefined}
      className={cn(
        "flex min-h-10 items-center gap-3 rounded-sm px-3 py-1.5 text-small font-medium text-fg-secondary transition-colors hover:text-fg pointer-coarse:min-h-11",
        surface === "chrome" ? "hover:bg-hover-chrome" : "hover:bg-hover-raised",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        collapsed && "justify-center px-0",
      )}
    >
      <Icon className="size-5 shrink-0" aria-hidden />
      {collapsed ? null : (
        <span className="min-w-0">
          <span className="block truncate">{label}</span>
          {detail ? <span className="block truncate text-caption font-normal">{detail}</span> : null}
        </span>
      )}
    </Link>
  );
  return collapsed ? (
    <Tooltip content={detail ? `${label} — ${detail}` : label} side="right">
      {link}
    </Tooltip>
  ) : (
    link
  );
}

/** Desktop sidebar (≥ lg). 248px, collapsible to a 64px rail. */
export function Sidebar() {
  const t = useTranslations("App.Shell.sidebar");
  const { sidebarCollapsed } = usePreferences();
  return (
    <aside
      aria-label={t("aria")}
      className={cn(
        "glass-side sticky top-0 hidden h-dvh shrink-0 transition-[width] duration-200 ease-out lg:block",
        sidebarCollapsed ? "w-16" : "w-[248px]",
      )}
    >
      <SidebarContent collapsed={sidebarCollapsed} showCollapse />
    </aside>
  );
}
