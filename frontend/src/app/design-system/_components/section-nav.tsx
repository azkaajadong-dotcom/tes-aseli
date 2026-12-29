"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export const SECTIONS = [
  { id: "foundations", number: "01", label: "Foundations" },
  { id: "brand", number: "02", label: "Brand mark" },
  { id: "color", number: "03", label: "Color" },
  { id: "typography", number: "04", label: "Typography" },
  { id: "spacing", number: "05", label: "Spacing & radius" },
  { id: "elevation", number: "06", label: "Elevation" },
  { id: "motion", number: "07", label: "Motion" },
  { id: "iconography", number: "08", label: "Iconography" },
  { id: "components", number: "09", label: "Components" },
] as const;

/**
 * In-page section navigation. Sticky vertical list on ≥lg, horizontally
 * scrolling pill row on smaller screens. Tracks the section crossing the
 * sticky top bar with a passive scroll listener (rAF-throttled).
 */
export function SectionNav() {
  const [active, setActive] = useState<string>(SECTIONS[0].id);

  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;
      const offset = 96;
      let current: string = SECTIONS[0].id;
      for (const section of SECTIONS) {
        const el = document.getElementById(section.id);
        if (el && el.getBoundingClientRect().top <= offset) current = section.id;
      }
      setActive((previous) => (previous === current ? previous : current));
    };

    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <nav aria-label="Design system sections" className="min-w-0 lg:sticky lg:top-16 lg:self-start">
      <h2 className="sr-only">Sections</h2>
      <ol className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0 lg:pt-4 lg:pb-0">
        {SECTIONS.map((section) => {
          const current = active === section.id;
          return (
            <li key={section.id} className="shrink-0">
              <a
                href={`#${section.id}`}
                aria-current={current ? "location" : undefined}
                className={cn(
                  "inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-small transition-colors duration-150 ease-out",
                  "lg:flex lg:w-full lg:rounded-sm lg:border-0 lg:px-3",
                  current
                    ? "border-transparent bg-brand-soft font-semibold text-brand-soft-fg"
                    : "border-border bg-surface text-fg-secondary hover:bg-hover hover:text-fg lg:bg-transparent",
                )}
              >
                <span className={cn("tabular text-caption", current ? "text-brand-soft-fg" : "text-fg-secondary")}>
                  {section.number}
                </span>
                {section.label}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
