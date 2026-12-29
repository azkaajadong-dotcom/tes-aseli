import Link from "next/link";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * KARSAVENA mark — the "futuristic blue K" from the 2026 logo sheet.
 *
 * Six interlocking shapes form a ribbon-like K: a light stem, a mid-blue upper arm
 * with a curled beak, a deep-blue block and light foot at the lower left, a deep
 * hill with a valley wall, and a light arch sweeping to the lower-right tip.
 * Geometry lives in a 371 × 366 tile grid (measured from the logo sheet).
 * `variant="tile"` puts the glyph on the gradient app tile; `variant="bare"` draws
 * it in currentColor. Gradient ids are fixed because every instance draws the same tile.
 */
export const GLYPH_VIEWBOX = "71 69 272 239";

export const GLYPH_PATHS: { d: string; fill: string }[] = [
  { fill: "#0a58f0", d: "M71 198 L78 198 C96 198 110 210 121 230 L121 233 L71 284 Z" },
  {
    fill: "#5aacfe",
    d: "M142 208 C151 198 165 192 184 192 L210 192 C228 192 244 200 256 212 C265 220 272 229 278 238 C294 253 318 274 343 302 Q345 304 340 304 L283 304 C275 296 266 288 257 280 C246 270 236 260 228 252 C223 247 219 243 216 241 C210 233 204 225 196 218 C188 211 176 207 166 204 C158 202 149 203 142 208 Z",
  },
  {
    fill: "#5aacfe",
    d: "M123 231 L125 233 L125 294 C125 301 118 308 110 308 L89 308 C79 308 71 300 71 289 C71 286 72 284 74 281 L119 233 C120 231 122 231 123 231 Z",
  },
  {
    fill: "#0a58f0",
    d: "M124 241 C124 231 129 220 137 213 C144 207 154 205 164 205 C179 205 191 214 201 226 C208 234 214 241 221 247 C214 243 206 242 198 243 C190 244 184 246 179 251 L121 302 C123 297 124 292 124 287 Z",
  },
  { fill: "#5aacfe", d: "M71 97 C71 79 86 69 101 69 L123 69 L123 140 C123 166 104 186 71 194 Z" },
  {
    fill: "#2f83fa",
    d: "M245 70 L315 70 Q318 70 318 73 L213 174 C208 180 200 185 180 185 C160 185 136 172 130 154 C137 153 144 152 151 150 L245 70 Z",
  },
];

export function KarsavenaGlyph({ className, mono }: { className?: string; mono?: string }) {
  return (
    <g className={className}>
      {GLYPH_PATHS.map((p) => (
        <path key={p.fill + p.d.slice(0, 12)} d={p.d} fill={mono ?? p.fill} />
      ))}
    </g>
  );
}

export interface BrandMarkProps {
  className?: string;
  title?: string;
  /** "tile" = gradient rounded square (default), "bare" = glyph in currentColor. */
  variant?: "tile" | "bare";
}

export function BrandMark({ className, title, variant = "tile" }: BrandMarkProps) {
  const a11y = title ? { role: "img" as const, "aria-label": title } : { "aria-hidden": true as const };
  if (variant === "bare") {
    return (
      <svg viewBox={GLYPH_VIEWBOX} className={cn("h-8 w-auto shrink-0 text-brand", className)} {...a11y}>
        <KarsavenaGlyph mono="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 371 366" className={cn("h-8 w-auto shrink-0", className)} {...a11y}>
      <defs>
        <linearGradient id="kv-tile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0C45D7" />
          <stop offset="0.5" stopColor="#02134D" />
          <stop offset="1" stopColor="#010E39" />
        </linearGradient>
        <radialGradient id="kv-tile-glow" cx="0.18" cy="0.14" r="0.85">
          <stop offset="0" stopColor="#2F7BFF" stopOpacity="0.55" />
          <stop offset="1" stopColor="#2F7BFF" stopOpacity="0" />
        </radialGradient>
        <clipPath id="kv-tile-round">
          <rect width="371" height="366" rx="86" />
        </clipPath>
      </defs>
      <g clipPath="url(#kv-tile-round)">
        <rect width="371" height="366" fill="url(#kv-tile)" />
        <rect width="371" height="366" fill="url(#kv-tile-glow)" />
      </g>
      <rect x="1" y="1" width="369" height="364" rx="85" fill="none" stroke="#FFFFFF" strokeOpacity="0.14" strokeWidth="2" />
      <KarsavenaGlyph />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("text-h4 font-bold tracking-[0.06em] text-fg", className)}>KARSAVENA</span>
  );
}

export function BrandLink({
  href = "/",
  collapsed,
  className,
  markClassName,
  wordmarkClassName,
}: {
  href?: string;
  collapsed?: boolean;
  className?: string;
  markClassName?: string;
  wordmarkClassName?: string;
}) {
  const t = useTranslations("Common");
  return (
    <Link
      href={href}
      className={cn(
        "flex min-w-0 items-center gap-2.5 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className,
      )}
      aria-label={t("home")}
    >
      <BrandMark className={markClassName} />
      {collapsed ? null : <Wordmark className={wordmarkClassName} />}
    </Link>
  );
}
