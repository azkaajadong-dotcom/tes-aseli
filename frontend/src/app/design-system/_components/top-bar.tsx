"use client";

import { BrandMark } from "@/components/layout/brand";
import { ThemeSelect } from "@/components/ui/theme-select";

/**
 * Compact sticky top bar. The theme switcher is the same ThemeSelect used in
 * settings; below sm its option icons are hidden and padding tightened so the
 * bar still fits a 360px viewport without wrapping.
 */
export function TopBar() {
  return (
    <header className="glass-bar sticky top-0 z-40">
      <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <a
            href="#top"
            className="flex items-center gap-2.5 rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <BrandMark className="hidden size-7 sm:block" />
            <span className="text-h4 font-bold tracking-[0.06em] text-fg">KARSAVENA</span>
          </a>
          <span aria-hidden="true" className="hidden h-4 w-px shrink-0 bg-border sm:block" />
          <span className="hidden whitespace-nowrap text-small text-fg-secondary sm:inline">Design system</span>
        </div>
        <ThemeSelect
          showResolved={false}
          tone="glass"
          className="shrink-0 max-sm:[&_button]:gap-0 max-sm:[&_button]:px-2 max-sm:[&_button_svg]:hidden"
        />
      </div>
    </header>
  );
}
