"use client";

import { GLYPH_VIEWBOX, KarsavenaGlyph } from "@/components/layout/brand";
import { Card } from "@/components/ui/card";
import { Section } from "./section-shell";

const VARIANTS: { title: string; note: string; node: React.ReactNode; box: string }[] = [
  {
    title: "Primary — horizontal",
    note: "Symbol + wordmark. Use in headers and documents.",
    box: "bg-surface",
    node: (
      <span className="flex items-center gap-2.5">
        <TileMark className="h-9 w-auto" />
        <span className="text-h3 font-bold tracking-[0.06em] text-fg">KARSAVENA</span>
      </span>
    ),
  },
  {
    title: "Symbol — tile",
    note: "App icon, avatars, favicon (src/app/icon.svg).",
    box: "bg-surface",
    node: <TileMark className="h-14 w-auto" />,
  },
  {
    title: "Symbol — bare",
    note: "On brand-coloured or photographic surfaces; currentColor.",
    box: "bg-surface",
    node: (
      <svg viewBox={GLYPH_VIEWBOX} className="h-14 w-auto text-brand" aria-hidden>
        <KarsavenaGlyph mono="currentColor" />
      </svg>
    ),
  },
  {
    title: "On dark",
    note: "The tile keeps its gradient in both themes; the wordmark switches to white.",
    box: "bg-chrome dark:bg-chrome",
    node: (
      <span className="flex items-center gap-2.5">
        <TileMark className="h-9 w-auto" />
        <span className="text-h3 font-bold tracking-[0.06em] text-fg">KARSAVENA</span>
      </span>
    ),
  },
  {
    title: "Monochrome white",
    note: "public/brand/karsavena-symbol-white.svg — embossing, print, video.",
    box: "bg-brand-solid",
    node: (
      <svg viewBox={GLYPH_VIEWBOX} className="h-14 w-auto" aria-hidden>
        <KarsavenaGlyph mono="#ffffff" />
      </svg>
    ),
  },
  {
    title: "Monochrome dark",
    note: "public/brand/karsavena-symbol-dark.svg — one-colour print.",
    box: "bg-surface",
    node: (
      <svg viewBox={GLYPH_VIEWBOX} className="h-14 w-auto text-fg" aria-hidden>
        <KarsavenaGlyph mono="currentColor" />
      </svg>
    ),
  },
];

function TileMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 371 366" className={className} aria-hidden>
      <defs>
        <linearGradient id="ds-tile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0C45D7" />
          <stop offset="0.5" stopColor="#02134D" />
          <stop offset="1" stopColor="#010E39" />
        </linearGradient>
        <radialGradient id="ds-tile-glow" cx="0.18" cy="0.14" r="0.85">
          <stop offset="0" stopColor="#2F7BFF" stopOpacity="0.55" />
          <stop offset="1" stopColor="#2F7BFF" stopOpacity="0" />
        </radialGradient>
        <clipPath id="ds-tile-round">
          <rect width="371" height="366" rx="86" />
        </clipPath>
      </defs>
      <g clipPath="url(#ds-tile-round)">
        <rect width="371" height="366" fill="url(#ds-tile)" />
        <rect width="371" height="366" fill="url(#ds-tile-glow)" />
      </g>
      <KarsavenaGlyph />
    </svg>
  );
}

export function BrandSection() {
  return (
    <Section
      id="brand"
      title="Brand mark"
      intro="The futuristic blue K. Six interlocking shapes form a ribbon-like K: a light stem, a mid-blue upper arm with a curled beak, a deep-blue block and light foot, a deep hill with a valley wall, and a light arch sweeping to the lower-right tip. Traced from the official logo sheet (design/logo-source/) and hand-fitted to 96% overlap with it. Reads as a K at 20px and as a folded ribbon up close."
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {VARIANTS.map((v) => (
          <Card key={v.title} padding="md" className="flex flex-col gap-3">
            <div className={`flex h-32 items-center justify-center rounded-md border border-border ${v.box}`}>{v.node}</div>
            <div>
              <h3 className="text-h4 text-fg">{v.title}</h3>
              <p className="mt-0.5 text-small text-fg-secondary">{v.note}</p>
            </div>
          </Card>
        ))}
      </div>
      <Card padding="lg" className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <h3 className="text-h4 text-fg">Construction</h3>
          <ul className="mt-2 space-y-1.5 text-small text-fg-secondary">
            <li>Grid: 371 × 366 tile. Glyph spans x 71–343, y 69–308 (272 × 239).</li>
            <li>Six shapes, three blues: light #5AACFE, mid #2F83FA, deep #0A58F0.</li>
            <li>Tile: 86px corner radius, gradient #0C45D7 → #02134D → #010E39 with a top-left light.</li>
            <li>Minimum size: 20px (tile) · 16px (bare glyph).</li>
            <li>Clear space: one stem-width (52px in tile units) on all sides.</li>
          </ul>
        </div>
        <div>
          <h3 className="text-h4 text-fg">Files</h3>
          <ul className="mt-2 space-y-1.5 font-mono text-caption text-fg-secondary">
            <li>public/brand/karsavena-logo-horizontal.svg</li>
            <li>public/brand/karsavena-logo-horizontal-white.svg</li>
            <li>public/brand/karsavena-symbol.svg</li>
            <li>public/brand/karsavena-symbol-white.svg</li>
            <li>public/brand/karsavena-symbol-dark.svg</li>
            <li>public/brand/karsavena-app-icon.svg</li>
            <li>src/app/icon.svg (favicon)</li>
            <li>design/logo-source/ (reference sheet)</li>
          </ul>
        </div>
      </Card>
    </Section>
  );
}
