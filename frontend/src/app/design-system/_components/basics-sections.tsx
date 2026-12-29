"use client";

import { useState } from "react";
import { CircleCheck, FlaskConical, Library, Lightbulb, Scale, Shuffle, Sparkles, UsersRound, Waypoints } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Kbd } from "@/components/ui/kbd";
import { Section, Specimen, StateLabel } from "./section-shell";

const TYPE_SCALE: { cls: string; spec: string; sample: string; use: string }[] = [
  { cls: "text-hero", spec: "60 / 64.8 · Bold · −0.032em", sample: "From Raw Ideas to Traceable Innovation.", use: "Landing and auth hero at lg (≥1024px)" },
  { cls: "text-display", spec: "40 / 48 · Bold · −0.026em", sample: "From raw ideas to traceable innovation", use: "Hero at sm, marketing page titles" },
  { cls: "text-h1", spec: "28 / 36 · Bold", sample: "Creative Lineage", use: "Page titles" },
  { cls: "text-h2", spec: "22 / 30 · SemiBold", sample: "Where the idea stands", use: "Section titles, project title" },
  { cls: "text-h3", spec: "18 / 26 · SemiBold", sample: "Modular clay cooling cassettes", use: "Card group titles, dialog titles" },
  { cls: "text-h4", spec: "16 / 24 · SemiBold", sample: "Evaluation categories", use: "Card titles" },
  { cls: "text-body", spec: "14 / 22 · Regular", sample: "Develop ideas, discover references, explore alternatives, evaluate possibilities.", use: "Default body text" },
  { cls: "text-small", spec: "13 / 20 · Regular–SemiBold", sample: "Based on idea v2 · 23 days ago · Demo assistant", use: "Meta text, labels, small buttons" },
  { cls: "text-caption", spec: "12 / 16 · Regular–SemiBold", sample: "AI suggestion · Demo — awaiting review", use: "Timestamps, badges, trace IDs" },
];

export function TypographySection() {
  return (
    <Section id="typography" title="Typography" intro="One family — Plus Jakarta Sans, with Inter as fallback. Use only these nine classes: each sets size, line height and weight together. Headings balance; prose stays within 68 characters per line. Trace IDs and codes use .code-id (tabular figures, slashed zero) so 0 reads differently from O.">
      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
        {TYPE_SCALE.map((t) => (
          <div key={t.cls} className="grid gap-2 p-4 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-6 sm:p-5">
            <div>
              <code className="rounded-xs bg-sunken px-1.5 py-0.5 font-mono text-caption text-fg">{t.cls}</code>
              <p className="mt-1 text-caption text-fg-secondary">{t.spec}</p>
            </div>
            <div className="min-w-0">
              <p className={`${t.cls} text-fg break-words`}>{t.sample}</p>
              <p className="mt-1 text-caption text-fg-secondary">{t.use}</p>
            </div>
          </div>
        ))}
      </div>
      <Alert tone="info" title="Rules">
        No uppercase eyebrow labels above headings, no gradient text, no display fonts in buttons or data. Form inputs use 16px on mobile to stop iOS zoom. Counts, dates and versions use tabular numerals (<code className="font-mono text-caption">tabular</code>); identifiers use <code className="font-mono text-caption">code-id</code> with a slashed zero.
      </Alert>
    </Section>
  );
}

const SPACING = [1, 2, 3, 4, 5, 6, 8, 12, 16];
const RADII: { cls: string; px: string; use: string }[] = [
  { cls: "rounded-xs", px: "6px", use: "Tiny chips, trace IDs" },
  { cls: "rounded-sm", px: "8px", use: "Buttons, inputs, menu items" },
  { cls: "rounded-md", px: "12px", use: "Popovers, menus, small cards" },
  { cls: "rounded-lg", px: "16px", use: "Cards, panels" },
  { cls: "rounded-xl", px: "20px", use: "Large feature panels" },
  { cls: "rounded-2xl", px: "24px", use: "Dialogs" },
  { cls: "rounded-full", px: "pill", use: "Avatars, filter chips, switch" },
];

export function SpacingSection() {
  return (
    <Section id="spacing" title="Spacing & radius" intro="A 4px-based scale. Tight inside groups (8–12), generous between sections (32–48). More space above a heading than below it. Radius grows with surface size; never nest rounded containers more than one level.">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card padding="lg">
          <h3 className="mb-4 text-h4 text-fg">Spacing scale</h3>
          <ul className="space-y-2.5">
            {SPACING.map((s) => (
              <li key={s} className="flex items-center gap-4">
                <code className="w-16 shrink-0 font-mono text-caption text-fg-secondary">p-{s}</code>
                <span className="h-3 rounded-xs bg-brand-solid" style={{ width: `${s * 4}px` }} aria-hidden />
                <span className="text-caption text-fg-secondary tabular">{s * 4}px</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card padding="lg">
          <h3 className="mb-4 text-h4 text-fg">Radius</h3>
          <ul className="grid gap-3 sm:grid-cols-2">
            {RADII.map((r) => (
              <li key={r.cls} className="flex items-center gap-3">
                <span className={`size-12 shrink-0 border border-border-strong bg-sunken ${r.cls}`} aria-hidden />
                <span>
                  <code className="block font-mono text-caption text-fg">{r.cls}</code>
                  <span className="block text-caption text-fg-secondary">{r.px} · {r.use}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </Section>
  );
}

export function ElevationSection() {
  return (
    <Section id="elevation" title="Elevation" intro="Soft, blue-tinted shadows with an offset. Higher layers mean higher surfaces: cards rest on the page, menus and dialogs float above it. Two glow tokens exist and are reserved: shadow-brand for the primary CTA and shadow-glow for active/selected states only.">
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {[
          ["shadow-xs", "Cards at rest"],
          ["shadow-sm", "Hovered or sticky cards"],
          ["shadow-md", "Hover-lifted cards, dropdowns, popovers"],
          ["shadow-lg", "Dialogs and sheets"],
          ["shadow-brand", "Primary CTA only"],
          ["shadow-glow", "Active/selected indicator only"],
        ].map(([cls, use]) => (
          <div key={cls} className={`rounded-lg border border-border bg-surface p-5 ${cls}`}>
            <code className="font-mono text-caption text-fg">{cls}</code>
            <p className="mt-1 text-small text-fg-secondary">{use}</p>
          </div>
        ))}
      </div>
      <div className="mt-6 rounded-xl border border-border bg-surface p-5">
        <h3 className="text-h4 text-fg">Liquid Glass — selective materials</h3>
        <p className="mt-1 max-w-[68ch] text-small text-fg-secondary">
          Glass lives only on the floating layer: headers and sidebar chrome, menus, dialogs, sheets, the theme switcher and large hero panels. Never on content cards, tables, forms or long text. Every surface has a rim, an inset highlight and an outline, falls back to a solid raised panel without backdrop-filter, and turns solid under <code className="font-mono text-caption">prefers-reduced-transparency</code>.
        </p>
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div className="glass rounded-lg p-4">
            <code className="font-mono text-caption text-fg">.glass-chip</code>
            <p className="mt-1 text-small text-fg-secondary">Theme switcher, sidebar, small floating controls</p>
          </div>
          <div className="glass rounded-lg p-4">
            <code className="font-mono text-caption text-fg">.glass-bar / .glass</code>
            <p className="mt-1 text-small text-fg-secondary">Sticky top bars and large floating panels</p>
          </div>
          <div className="glass-strong rounded-lg p-4">
            <code className="font-mono text-caption text-fg">.glass-strong</code>
            <p className="mt-1 text-small text-fg-secondary">Menus, popovers, dialogs, sheets, toasts</p>
          </div>
        </div>
        <p className="mt-4 text-caption text-fg-secondary">The atmospheric background is one fixed layer of four restrained blue radial glows behind the page (body::before), drifting on an 18s loop that pauses under reduced motion.</p>
      </div>
    </Section>
  );
}

export function MotionSection() {
  const [replay, setReplay] = useState(0);
  return (
    <Section id="motion" title="Motion" intro="Purposeful only. Icons 150–250ms, buttons 180–250ms, cards 200–300ms, dropdowns 180–250ms, dialogs 250–350ms, theme cross-fade 300–450ms, ambient drift 8–20s+. Every animation is switched off under prefers-reduced-motion.">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card padding="lg" className="space-y-4">
          <h3 className="text-h4 text-fg">Timing</h3>
          <ul className="space-y-2 text-small text-fg">
            <li><Kbd>150–250ms</Kbd> icon, hover, colour and active transitions</li>
            <li><Kbd>180–250ms</Kbd> buttons and dropdowns / popovers</li>
            <li><Kbd>200–300ms</Kbd> cards, hover lift, tabs, accordions</li>
            <li><Kbd>250–350ms</Kbd> dialogs and sheets (in 280–300ms, out 150–200ms)</li>
            <li><Kbd>360ms</Kbd> theme cross-fade (View Transitions API)</li>
            <li><Kbd>680–820ms</Kbd> hero entrance, staggered by 70–80ms steps</li>
            <li><Kbd>18s</Kbd> ambient background drift (transform only)</li>
          </ul>
          <p className="text-small text-fg-secondary">Easing: <code className="font-mono text-caption">--ease-out-expo</code> to enter, ease-in to exit, <code className="font-mono text-caption">--ease-spring</code> for pop. Only transform and opacity animate. Theme changes cross-fade through the View Transitions API when supported.</p>
        </Card>
        <Card padding="lg" className="flex flex-col items-start gap-4">
          <h3 className="text-h4 text-fg">Preview</h3>
          <div className="flex h-24 w-full items-center justify-center rounded-md border border-dashed border-border-strong bg-sunken">
            <div key={replay} className="rounded-md border border-border-ai bg-brand-subtle px-4 py-2 text-small font-medium text-fg shadow-md animate-pop-in">
              A popover appears like this
            </div>
          </div>
          <Button variant="secondary" onClick={() => setReplay((n) => n + 1)}>Replay animation</Button>
          <StateLabel>Uses animate-pop-in (200ms). Reduced motion turns it into an instant state change.</StateLabel>
        </Card>
      </div>
    </Section>
  );
}

const ICONS = [
  ["Lightbulb", Lightbulb],
  ["Library", Library],
  ["Shuffle", Shuffle],
  ["Waypoints", Waypoints],
  ["Scale", Scale],
  ["FlaskConical", FlaskConical],
  ["CircleCheck", CircleCheck],
  ["Sparkles", Sparkles],
  ["UsersRound", UsersRound],
] as const;

export function IconographySection() {
  return (
    <Section id="iconography" title="Iconography" intro="Lucide icons only, drawn at a consistent 1.75 stroke. 16px inline with small text, 20px in navigation and buttons, 24px in empty states. No emoji as product icons.">
      <div className="grid grid-cols-3 gap-4 sm:grid-cols-5 lg:grid-cols-9">
        {ICONS.map(([name, Icon]) => (
          <div key={name} className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface p-4">
            <Icon className="size-6 text-fg" aria-hidden />
            <code className="font-mono text-caption text-fg-secondary">{name}</code>
          </div>
        ))}
      </div>
      <Card padding="lg" className="mt-6 flex flex-wrap items-center gap-6">
        <span className="flex items-center gap-1.5 text-small text-fg"><Lightbulb className="size-4 text-brand" aria-hidden /> 16px inline</span>
        <span className="flex items-center gap-2 text-body text-fg"><Library className="size-5 text-fg-secondary" aria-hidden /> 20px with controls</span>
        <span className="flex items-center gap-2 text-body text-fg"><FlaskConical className="size-6 text-brand" aria-hidden /> 24px in empty states</span>
      </Card>
    </Section>
  );
}
