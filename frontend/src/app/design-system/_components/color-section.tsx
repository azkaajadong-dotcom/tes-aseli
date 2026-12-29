"use client";

import { Scale } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { COLOR_GROUPS, type ColorToken, type TokenPreview } from "./color-data";
import { Section } from "./section-shell";

function Swatch({ preview }: { preview: TokenPreview }) {
  switch (preview.kind) {
    case "surface":
      return <div className={cn("h-full w-full rounded-sm border border-border", preview.className)} />;

    case "text":
      return (
        <div
          aria-hidden
          className={cn(
            "flex h-full w-full items-center justify-center gap-2 overflow-hidden rounded-sm border border-border px-3",
            preview.surface ?? "bg-surface",
          )}
        >
          {preview.className.includes("fg-muted") ? (
            // Decorative-only token: shown at large-text size (24px+) where 3:1 is the AA threshold, and labelled.
            <span className={cn("text-h1", preview.className)}>Aa — decorative only</span>
          ) : (
            <>
              <span className={cn("text-h4", preview.className)}>Aa</span>
              <span className={cn("truncate text-small", preview.className)}>Sample text</span>
            </>
          )}
        </div>
      );

    case "solid":
      return (
        <div
          className={cn(
            "flex h-full w-full items-center justify-center rounded-sm border border-border text-small font-semibold",
            preview.bg,
            preview.fg,
          )}
        >
          {preview.label}
        </div>
      );

    case "soft":
      return (
        <div
          className={cn(
            "flex h-full w-full items-center justify-center rounded-sm border px-2 text-small font-semibold",
            preview.bg,
            preview.fg,
            preview.border ?? "border-transparent",
            preview.dashed && "border-dashed",
          )}
        >
          <span className="truncate">{preview.label}</span>
        </div>
      );

    case "border":
      return (
        <div className="flex h-full w-full items-center justify-center rounded-sm bg-surface p-3">
          <div
            className={cn(
              "h-full w-full rounded-sm border-2 bg-surface",
              preview.border,
              preview.dashed && "border-dashed",
            )}
          />
        </div>
      );

    case "ring":
      return (
        <div className="flex h-full w-full items-center justify-center rounded-sm bg-surface">
          <span className="rounded-sm border border-border-control bg-surface px-3 py-1 text-small font-medium text-fg outline-2 outline-offset-2 outline-ring">
            Focused
          </span>
        </div>
      );
  }
}

function TokenCard({ token }: { token: ColorToken }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-md border border-border bg-surface">
      <div className="flex h-20 items-center justify-center border-b border-border bg-canvas p-3">
        <Swatch preview={token.preview} />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <code className="font-mono text-caption font-semibold text-fg">{token.utility}</code>
          <code className="font-mono text-caption text-fg-secondary">{token.cssVar}</code>
        </div>
        <p className="text-small text-fg-secondary">{token.usage}</p>
        <dl className="mt-auto grid grid-cols-2 gap-2 border-t border-border pt-2">
          <div className="min-w-0">
            <dt className="text-caption text-fg-secondary">Light</dt>
            <dd className="tabular font-mono text-caption break-words text-fg">{token.light}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-caption text-fg-secondary">Dark</dt>
            <dd className="tabular font-mono text-caption break-words text-fg">{token.dark}</dd>
          </div>
        </dl>
      </div>
    </li>
  );
}

export function ColorSection() {
  return (
    <Section
      id="color"
      title="Color"
      intro="Semantic utilities only — Tailwind's default palette is removed, so a class like bg-blue-500 produces nothing. Every swatch below uses the live utility, so switching the theme in the top bar updates the swatches and the page together. Hex values are copied from src/app/globals.css."
    >
      <div className="flex flex-col gap-6">
        <Alert tone="info" icon={Scale} title="How the palette meets contrast">
          <ul className="flex flex-col gap-2">
            <li>
              <strong className="font-semibold text-fg">Secondary text.</strong> The brief&apos;s #64748B is 4.51:1 on the
              canvas but 4.22:1 on soft blue (#EAF2FF), so secondary text uses #5B6779 (5.09:1 on #EAF2FF, 4.74:1 on
              #DCEBFF, 5.44:1 on canvas). #74818D stays as{" "}
              <code className="font-mono text-caption">text-fg-muted</code> for disabled and decorative use only.
            </li>
            <li>
              <strong className="font-semibold text-fg">Primary button.</strong> The brief&apos;s #1677E8 is 4.34:1 with
              white text, so the fill uses #1470DE (4.77:1 with white) and #1677E8 stays the focus-ring blue. Dark
              mode keeps #1673DE with white text.
            </li>
          </ul>
        </Alert>

        <div className="rounded-lg border border-border bg-surface p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 className="text-h4 text-fg">Color distribution (light)</h3>
            <span className="text-caption text-fg-secondary">Blue-family accents are supporting colors only</span>
          </div>
          <div
            role="img"
            aria-label="Approximate distribution: 65 percent neutral, 25 percent blue, 10 percent blue-family accents"
            className="mt-3 flex h-3 overflow-hidden rounded-full border border-border"
          >
            <span className="w-[65%] bg-sunken" />
            <span className="w-[25%] bg-brand-solid" />
            <span className="w-[10%] bg-tint-lavender" />
          </div>
          <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-caption text-fg-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block size-2.5 rounded-full bg-sunken ring-1 ring-border" />
              ≈65% neutral
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block size-2.5 rounded-full bg-brand-solid" />
              ≈25% blue
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block size-2.5 rounded-full bg-tint-lavender" />
              ≈10% blue-family accents
            </span>
          </div>
          <p className="mt-3 max-w-[68ch] text-small text-fg-secondary">
            <strong className="font-semibold text-fg">Dark-mode rule:</strong> category hues stay in the blue family —
            no pastel pink, peach or mint as prominent accents. Every{" "}
            <code className="font-mono text-caption">tint-*</code> token remaps to a deep blue-family value
            automatically, so use the tokens and never hardcode a color.
          </p>
        </div>

        <div className="flex flex-col gap-8">
          {COLOR_GROUPS.map((group) => (
            <div key={group.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="text-h3 text-fg">{group.title}</h3>
                <span className="tabular text-caption text-fg-secondary">{group.tokens.length} tokens</span>
              </div>
              <p className="mt-1 max-w-[68ch] text-small text-fg-secondary">{group.description}</p>
              <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {group.tokens.map((token) => (
                  <TokenCard key={token.utility} token={token} />
                ))}
              </ul>
              {group.id === "surfaces" ? (
                <p className="mt-3 max-w-[68ch] text-small text-fg-secondary">
                  Global-only tokens without utilities:{" "}
                  <code className="font-mono text-caption text-fg">--k-selection</code> #B6D3FF / #1F4F8C for{" "}
                  <code className="font-mono text-caption text-fg">::selection</code>, and{" "}
                  <code className="font-mono text-caption text-fg">--k-scrollbar</code> #C3D0E0 / #2E4568 for the
                  scrollbar thumb.
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
