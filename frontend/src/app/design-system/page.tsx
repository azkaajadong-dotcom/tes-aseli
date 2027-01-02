import type { Metadata } from "next";
import { BasicsSections } from "./_components/basics-wrapper";
import { BrandSection } from "./_components/brand-section";
import { ColorSection } from "./_components/color-section";
import { ComponentsSection } from "./_components/components-section";
import { FoundationsSection } from "./_components/foundations-section";
import { SectionNav } from "./_components/section-nav";
import { TopBar } from "./_components/top-bar";

export const metadata: Metadata = {
  title: "Design system",
  description: "KARSAVENA design tokens, typography, spacing, motion, iconography and every UI component, rendered live in both themes.",
  // Internal style guide: keep it out of search indexes (noindex is not access
  // control — the page contains no private data, only design tokens).
  robots: { index: false, follow: false },
};

/**
 * Living style guide — the code-side source of truth that replaces Figma for this project.
 * Tokens live in src/app/globals.css; the rules live in DESIGN.md.
 */
export default function DesignSystemPage() {
  return (
    <div id="top" className="min-h-dvh">
      <TopBar />
      <div className="mx-auto w-full max-w-[1200px] px-4 pb-24 sm:px-6 lg:px-8">
        <header className="py-10 sm:py-14">
          <h1 className="text-h1 text-fg">KARSAVENA design system</h1>
          <p className="mt-2 max-w-[68ch] text-body text-fg-secondary">
            The tokens, rules and components every screen is built from. Switch the theme in the top bar to check both — every specimen below follows it. Rules and rationale are in <code className="rounded-xs bg-sunken px-1.5 py-0.5 font-mono text-caption">DESIGN.md</code>.
          </p>
        </header>
        <div className="grid gap-8 lg:grid-cols-[200px_minmax(0,1fr)]">
          <SectionNav />
          <main className="min-w-0 space-y-16">
            <FoundationsSection />
            <BrandSection />
            <ColorSection />
            <BasicsSections />
            <ComponentsSection />
          </main>
        </div>
      </div>
    </div>
  );
}
