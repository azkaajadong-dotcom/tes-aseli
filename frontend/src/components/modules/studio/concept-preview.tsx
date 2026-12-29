"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { CircleDot, Cog, Info, Layers, Shapes, Timer, TriangleAlert, type LucideIcon } from "lucide-react";
import type { Concept, ConceptAttribute } from "@/lib/store/types";
import { cn } from "@/lib/utils";
import { PREVIEW_NOTE } from "./studio-helpers";

/* ------------------------------------------------------------------ */
/* Deterministic helpers                                               */
/* ------------------------------------------------------------------ */

/** FNV-1a hash — stable across server and client, so the preview never flickers. */
function hashString(input: string) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export type AttributeRole = "mechanism" | "materials" | "upkeep" | "weak" | "other";

/** Maps an attribute label to the schematic role it plays. */
export function attributeRole(label: string): AttributeRole {
  const l = label.toLowerCase();
  if (/(mechanism|how it works|core|approach|principle)/.test(l)) return "mechanism";
  if (/(material|component|part|made)/.test(l)) return "materials";
  if (/(upkeep|daily|maintenance|routine|care|refill|clean)/.test(l)) return "upkeep";
  if (/(weak|risk|limit|drawback|trade-?off|challenge)/.test(l)) return "weak";
  return "other";
}

const BLOCK_STYLES: Record<AttributeRole, { icon: LucideIcon; box: string; tile: string; label: string }> = {
  mechanism: {
    icon: Cog,
    box: "border-border-strong bg-surface",
    tile: "bg-brand-soft text-brand-soft-fg",
    label: "text-fg-secondary",
  },
  materials: {
    icon: Layers,
    box: "border-tint-mint bg-tint-mint-subtle",
    tile: "bg-tint-mint text-tint-mint-fg",
    label: "text-tint-mint-fg",
  },
  upkeep: {
    icon: Timer,
    box: "border-tint-peach bg-tint-peach-subtle",
    tile: "bg-tint-peach text-tint-peach-fg",
    label: "text-tint-peach-fg",
  },
  weak: {
    icon: TriangleAlert,
    box: "border-warning-border bg-warning-soft",
    tile: "bg-surface text-warning",
    label: "text-warning",
  },
  other: {
    icon: CircleDot,
    box: "border-border bg-surface",
    tile: "bg-sunken text-fg-secondary",
    label: "text-fg-secondary",
  },
};

interface RoleBlock {
  role: AttributeRole;
  attr: ConceptAttribute;
  index: number;
}

function splitAttributes(attributes: ConceptAttribute[]) {
  const used = new Set<number>();
  const pick = (role: AttributeRole): RoleBlock | null => {
    const index = attributes.findIndex((a, i) => !used.has(i) && attributeRole(a.label) === role);
    if (index < 0) return null;
    used.add(index);
    return { role, attr: attributes[index], index };
  };
  const mechanism = pick("mechanism");
  const materials = pick("materials");
  const upkeep = pick("upkeep");
  const weak = pick("weak");
  const others: RoleBlock[] = attributes
    .map((attr, index) => ({ role: "other" as const, attr, index }))
    .filter((block) => !used.has(block.index));
  return { mechanism, materials, upkeep, weak, others };
}

/* ------------------------------------------------------------------ */
/* Abstract schematic glyph                                            */
/* ------------------------------------------------------------------ */

/**
 * Deterministic abstract mark derived from the concept's attributes:
 * material layers become concentric frames, the mechanism becomes the core,
 * upkeep becomes a row of ticks, the weak point becomes a warning notch, and
 * the orbit node marks the concept's place in the lineage.
 */
function ConceptGlyph({ concept, className }: { concept: Concept; className?: string }) {
  const seed = hashString(
    [concept.traceId, concept.title, ...concept.attributes.map((a) => `${a.label}:${a.value}`)].join("|"),
  );
  const roles = new Set(concept.attributes.map((a) => attributeRole(a.label)));
  const hasAny = concept.attributes.length > 0;
  const hasMaterials = roles.has("materials");
  const hasUpkeep = roles.has("upkeep");
  const hasWeak = roles.has("weak");

  const layers = hasMaterials ? 2 + (seed % 2) : hasAny ? 1 : 0;
  const ticks = hasUpkeep ? 3 + ((seed >>> 2) % 3) : 0;
  const orbitAngle = (((seed >>> 4) % 12) * Math.PI) / 6;
  const orbitX = 60 + 48 * Math.cos(orbitAngle);
  const orbitY = 60 + 48 * Math.sin(orbitAngle);
  const lavenderCore = ((seed >>> 8) % 2) === 1 && hasAny;

  const tickStart = 60 - ((ticks - 1) * 10) / 2;

  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false" className={className}>
      {/* Orbit connector + node — where this concept sits in the lineage */}
      <line
        x1="60"
        y1="60"
        x2={orbitX}
        y2={orbitY}
        className="stroke-border-control"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <circle cx={orbitX} cy={orbitY} r="4.5" className="fill-tint-peach stroke-tint-peach-fg" strokeWidth="1.5" />

      {/* Material layers */}
      {Array.from({ length: layers }, (_, i) => {
        const r = 47 - i * 6;
        return (
          <rect
            key={i}
            x={60 - r}
            y={60 - r}
            width={r * 2}
            height={r * 2}
            rx={12 + r * 0.26}
            fill="none"
            className={i === 0 ? "stroke-border-control" : "stroke-tint-lavender-fg"}
            strokeWidth={i === 0 ? 1.5 : 1.25}
            strokeOpacity={i === 0 ? 1 : 0.55}
          />
        );
      })}

      {/* Core — the mechanism, or an empty shell when nothing is described yet */}
      {hasAny ? (
        <>
          <rect x="41" y="41" width="38" height="38" rx="12" className={lavenderCore ? "fill-tint-lavender" : "fill-tint-sky"} />
          <rect x="50" y="50" width="20" height="20" rx="6" className="fill-surface" />
          <circle cx="60" cy="60" r="4" className="fill-brand" />
        </>
      ) : (
        <>
          <rect x="41" y="41" width="38" height="38" rx="12" className="fill-surface stroke-border-strong" strokeWidth="1.5" />
          <rect x="50" y="50" width="20" height="20" rx="6" className="fill-sunken" />
          <circle cx="60" cy="60" r="3" className="fill-border-control" />
        </>
      )}

      {/* Upkeep ticks */}
      {Array.from({ length: ticks }, (_, i) => (
        <circle key={i} cx={tickStart + i * 10} cy={112} r="2.4" className="fill-tint-peach-fg" />
      ))}

      {/* Weak-point notch */}
      {hasWeak ? (
        <g>
          <path d="M103 9 L114 28 L92 28 Z" className="fill-warning-soft stroke-warning" strokeWidth="1.6" strokeLinejoin="round" />
          <line x1="103" y1="15.5" x2="103" y2="21" className="stroke-warning" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="103" cy="24.5" r="1.15" className="fill-warning" />
        </g>
      ) : null}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Preview panel                                                       */
/* ------------------------------------------------------------------ */

/**
 * "Conceptual preview" — a deterministic abstract schematic built from the concept's
 * attributes, always captioned "Conceptual preview — not a prototype." The graphic is
 * decorative (aria-hidden); the real attribute values are listed in the Attributes section.
 */
export function ConceptPreview({ concept, className }: { concept: Concept; className?: string }) {
  const t = useTranslations("App.Studio.preview");
  const patternId = `preview-dots-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const { mechanism, materials, upkeep, weak, others } = splitAttributes(concept.attributes);
  const pairCount = (materials ? 1 : 0) + (upkeep ? 1 : 0);
  const storedNote = concept.previewNote?.trim();
  const caption = storedNote && storedNote !== PREVIEW_NOTE ? storedNote : t("caption");

  const blocks: { key: string; role: AttributeRole; attr: ConceptAttribute; span: boolean }[] = [];
  if (mechanism) blocks.push({ key: `m-${mechanism.index}`, role: "mechanism", attr: mechanism.attr, span: true });
  if (materials) blocks.push({ key: `mat-${materials.index}`, role: "materials", attr: materials.attr, span: pairCount === 1 });
  if (upkeep) blocks.push({ key: `up-${upkeep.index}`, role: "upkeep", attr: upkeep.attr, span: pairCount === 1 });
  if (weak) blocks.push({ key: `w-${weak.index}`, role: "weak", attr: weak.attr, span: true });
  others.forEach((block, i) => {
    const lastOdd = i === others.length - 1 && others.length % 2 === 1;
    blocks.push({ key: `o-${block.index}`, role: "other", attr: block.attr, span: lastOdd });
  });

  return (
    <figure className={cn("m-0 space-y-3", className)}>
      <div
        aria-hidden="true"
        className="@container relative overflow-hidden rounded-md border border-border bg-sunken p-3 @md:p-4"
      >
        {/* Dotted schematic canvas */}
        <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" focusable="false">
          <defs>
            <pattern id={patternId} width="16" height="16" patternUnits="userSpaceOnUse">
              <circle cx="1.5" cy="1.5" r="1" className="fill-border" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${patternId})`} />
        </svg>

        <div className="relative grid gap-3 @md:grid-cols-[104px_minmax(0,1fr)] @md:items-start @md:gap-4">
          <div className="flex items-center gap-3 @md:block">
            <ConceptGlyph concept={concept} className="size-14 shrink-0 @md:h-auto @md:w-full" />
            <p className="text-caption text-fg-secondary @md:hidden">
              {t("schematic", { traceId: concept.traceId })}
            </p>
          </div>

          {blocks.length ? (
            <div className="grid gap-2 @sm:grid-cols-2">
              {blocks.map((block) => {
                const style = BLOCK_STYLES[block.role];
                return (
                  <div
                    key={block.key}
                    className={cn(
                      "flex items-start gap-2.5 rounded-sm border p-2.5",
                      style.box,
                      block.span && "@sm:col-span-2",
                    )}
                  >
                    <span className={cn("grid size-7 shrink-0 place-items-center rounded-xs", style.tile)}>
                      <style.icon className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className={cn("text-caption font-semibold", style.label)}>{block.attr.label}</p>
                      <p className="mt-0.5 text-small font-medium text-fg">{block.attr.value}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="rounded-sm border border-border bg-surface p-3 text-small text-fg-secondary">
              {t("noAttributes")}
            </p>
          )}
        </div>
      </div>

      <figcaption className="flex items-start gap-1.5 text-caption text-fg-secondary">
        <Info className="mt-px size-3.5 shrink-0" aria-hidden />
        <span>
          {caption}
          <span className="hidden @md:inline"> {t("builtFrom")}</span>
        </span>
      </figcaption>
    </figure>
  );
}

/** Section heading + preview, used inside the main concept panel. */
export function ConceptPreviewSection({ concept, id, className }: { concept: Concept; id: string; className?: string }) {
  const t = useTranslations("App.Studio.preview");
  return (
    <section aria-labelledby={id} className={cn("border-t border-border p-4 sm:p-5", className)}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 id={id} className="flex items-center gap-2 text-h4 text-fg">
          <Shapes className="size-4 text-brand" aria-hidden />
          {t("heading")}
        </h4>
        <span className="text-caption text-fg-secondary">{t("note")}</span>
      </div>
      <ConceptPreview concept={concept} />
    </section>
  );
}
