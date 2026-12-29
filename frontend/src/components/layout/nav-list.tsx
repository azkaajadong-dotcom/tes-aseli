"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Suspense } from "react";
import { Tooltip } from "@/components/ui/tooltip";
import { useActiveProject } from "@/lib/store/hooks";
import { cn } from "@/lib/utils";
import { MAIN_NAV, navHref } from "./nav-config";

interface NavListProps {
  collapsed?: boolean;
  onNavigate?: () => void;
  /** "chrome" = sidebar background, "raised" = inside a sheet. */
  surface?: "chrome" | "raised";
}

function NavItems({ pathname, collapsed, onNavigate, surface = "chrome" }: NavListProps & { pathname: string | null }) {
  const active = useActiveProject();
  const t = useTranslations("MetaLabels.nav");
  return (
    <ul className="space-y-0.5">
      {MAIN_NAV.map((item) => {
        const current = pathname ? item.match(pathname) : false;
        const href = navHref(item, active?.id);
        const label = t(item.key);
        const link = (
          <Link
            href={href}
            onClick={onNavigate}
            aria-current={current ? "page" : undefined}
            aria-label={collapsed ? label : undefined}
            className={cn(
              "group relative flex h-10 items-center gap-3 rounded-md px-3 text-body font-medium transition-[color,background-color,box-shadow] duration-200 ease-out pointer-coarse:h-11",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              collapsed && "justify-center px-0",
              current
                ? "bg-brand-soft text-brand-soft-fg shadow-[var(--k-glow)]"
                : cn(
                    "text-fg-secondary hover:text-fg",
                    surface === "chrome" ? "hover:bg-hover-chrome" : "hover:bg-hover-raised",
                  ),
            )}
          >
            {/* Active indicator: a small solid bar at the left edge of the current item. */}
            {current && !collapsed ? (
              <span aria-hidden className="absolute top-1/2 -left-3 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-brand-solid" />
            ) : null}
            <item.icon
              className={cn(
                "size-5 shrink-0 transition-[color,transform] duration-200 ease-out",
                current ? "text-brand" : "text-fg-secondary group-hover:text-fg group-active:scale-95",
              )}
              aria-hidden
            />
            {collapsed ? null : <span className="truncate">{label}</span>}
          </Link>
        );
        return (
          <li key={item.label}>
            {collapsed ? (
              <Tooltip content={label} side="right">
                {link}
              </Tooltip>
            ) : (
              link
            )}
          </li>
        );
      })}
    </ul>
  );
}

function NavItemsWithPathname(props: NavListProps) {
  const pathname = usePathname();
  return <NavItems {...props} pathname={pathname} />;
}

/** Main navigation. The pathname read is isolated in Suspense (Next 16 prerender rule). */
export function NavList(props: NavListProps) {
  return (
    <nav aria-label="Main">
      <Suspense fallback={<NavItems {...props} pathname={null} />}>
        <NavItemsWithPathname {...props} />
      </Suspense>
    </nav>
  );
}
