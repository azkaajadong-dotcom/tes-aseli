# KARSAVENA — Design System (source of truth)

> Figma is not usable as the source of truth for this project (Starter plan, View seat, 20 read calls/month, no existing file).
> **Code is the source of truth:** tokens live in `src/app/globals.css`, components in `src/components`, and the living style guide renders at **`/design-system`**.
> Brief: `KARSAVENA.txt` (PRD). Product context: `PRODUCT.md`. Next.js 16.5 rules: `docs/NEXT16-NOTES.md`.

---

## 1. Point of view

KARSAVENA is a **working tool** (Operate mode) wrapped by a **calm, credible marketing site** (Persuade mode).
The product must feel like Linear's clarity + Notion's document calm + Heptabase's visual thinking — never like a generic AI dashboard.

**Signature move — the provenance language.** Every artifact shows where it came from, and that vocabulary is identical on every screen:

| Mark | Meaning | Visual |
|---|---|---|
| `TraceId` chip (`REF-03`, `EL-07`, `TR-02`, `C-04`, `DEC-01`, `T-02`, `EV-05`, `R-01`, `O-01`, `IS-04`) | A traceable artifact. Clicking it opens that node in Creative Lineage. | small mono text, sunken chip |
| **Human** | Written or decided by a person | solid outline, `PenLine` icon, author avatar |
| **AI proposal** | Produced by the AI (offline demo provider today) — not yet approved | **dashed** `border-ai` outline + `brand-subtle` background + `Sparkles` icon + "AI suggestion · Demo" |
| **Accepted** | An AI proposal a person approved | solid outline, `BadgeCheck` icon + "Accepted by {name}" |
| **Measured** | Evidence measured in a real test | `Ruler` icon |
| **User feedback** | What testers or users said | `MessageSquareQuote` icon |
| **AI assumption** | AI-generated reasoning, unverified | `Sparkles` icon + dashed outline |
| **Estimate** | Unverified estimate by a person | `CircleDashed` icon |
| **Sample** | Seeded illustrative data, not real research / people | `FlaskConical` icon + "Sample" |

Rules: **dashed = not yet confirmed by a person; solid = confirmed.** Never rely on color alone — every mark has an icon and a text label.

**Brand mark:** the futuristic blue K — six interlocking shapes (light stem, mid-blue upper arm with a curled beak, deep-blue block and light foot, deep hill with a valley wall, light arch sweeping to the lower-right tip) on a gradient tile (#0C45D7 → #02134D → #010E39). Reference sheet in `design/logo-source/`; SVG files in `public/brand/`; favicon at `src/app/icon.svg`; documented at `/design-system#brand`.

The second signature element is the **Evolution Track** (Raw Idea → Analysis → References → Extraction → Transformation → Alternatives → Decisions → Testing → Iteration → Blueprint). Stage progress is *derived from stored project data*, never set by hand.

## 2. Color

Redesign palette (2026-12). Use **semantic utilities only** — Tailwind's default palette is removed (`bg-blue-500` does not exist). Never write raw hex in components.

| Utility | Light | Dark | Use for |
|---|---|---|---|
| `bg-canvas` | #F7F9FC | #0B1424 | page background (above the ambient layer) |
| `bg-chrome` | #EEF4FF | #080E1A | secondary neutral layer, footer, quiet sections |
| `bg-surface` | #FFFFFF | #101B2D | cards, panels, inputs |
| `bg-raised` | #FFFFFF | #16243A | solid elevated surfaces (glass replaces most overlays) |
| `bg-sunken` | #EEF3F9 | #0C1626 | wells, table headers, skeletons, chips |
| `bg-hover` / `bg-hover-raised` / `bg-hover-chrome` | #EDF2F9 / #E9EFF8 / #E2ECFF | #172640 / #1E2F49 / #111E33 | hover on canvas / menus / sidebar |
| `bg-selected` | #DCEBFF | #123A6B | current nav item, selected rows/nodes |
| `text-fg` | #111827 | #FFFFFF | primary text |
| `text-fg-secondary` | #5B6779 | #A9B8CC | secondary text — AA on every surface (≥4.7:1) |
| `text-fg-muted` | #74818D | #7489A5 | **disabled + decorative only** (fails AA for body text) |
| `text-brand` | #146BD4 | #4CA3FF | links, icons, indicators |
| `bg-brand-solid` + `text-on-brand` | #1470DE | #1673DE | primary buttons, CTA gradient base (.cta-blue) |
| `bg-brand-soft` + `text-brand-soft-fg` | #DCEBFF / #17509C | #123A6B / #BBDCFF | active nav, soft buttons, brand badges |
| `bg-brand-subtle` | #EAF2FF | #0E1D33 | AI proposal background, info wells |
| `border-border` | #E3E9F2 | #22344F | dividers, card outlines |
| `border-border-strong` | #CFD9E6 | #2E4568 | hover outlines |
| `border-border-control` | #74879E | #5C7290 | input/checkbox/switch boundaries (≥3:1) |
| `border-border-ai` | #6FAEEE | #2F6AA8 | dashed AI-proposal outline |
| `ring` | #1677E8 | #1677E8 | focus rings (electric blue) |
| `success / warning / danger / info` (+ `-soft`, `-border`, `danger-solid`) | | | **status only**, always with icon + text |
| `tint-{sky,lavender,mint,peach,pink}` (+ `-subtle`, `-fg`) | cool blue-family (#DCEBFF, #E0E7FF, #D2EEF3, #DDE6F2, #E4E9F8) | deep blue-family | category coding — ≈10% of the UI |

**Accent:** one electric blue `#1677E8` (rings, glow, graph highlights). Primary fills use `#1470DE` light / `#1673DE` dark because `#1677E8` with white text is 4.34:1.
**Dark rule:** category hues stay in the blue family — no pastel pink/peach/mint as prominent accents. `tint-*` tokens remap automatically.
**Contrast deviations documented:** secondary text #5B6779 (brief's #64748B is 4.22:1 on #EAF2FF); primary fill #1470DE.

**Blue-tinted shadows:** `shadow-xs/sm/md/lg` are blue-tinted; `shadow-brand` (primary CTA) and `shadow-glow` (active state only) are the two glow tokens. Glow is reserved for active / selected / hover-lift of primary controls — never on every component.

## 3. Typography

Plus Jakarta Sans (variable, self-hosted via `next/font`), fallback Inter. One family for everything.
Use **only** these classes (they set size, line-height and weight together):

| Class | Size / line | Weight | Use |
|---|---|---|---|
| `text-display` | 36/44 | 700 | landing hero only |
| `text-h1` | 28/36 | 700 | page titles |
| `text-h2` | 22/30 | 600 | section titles |
| `text-h3` | 18/26 | 600 | card group titles, dialog titles |
| `text-h4` | 16/24 | 600 | card titles |
| `text-body` | 14/22 | 400 | default body |
| `text-small` | 13/20 | 400–600 | meta, labels, buttons-sm |
| `text-caption` | 12/16 | 400–600 | timestamps, badges, trace IDs |

- Weights: 400 body, 500 for UI labels, 600 for emphasis/buttons, 700 headings only.
- Mobile page titles drop one step (`text-h2 md:text-h1`). The landing hero uses `text-[1.875rem] leading-[2.375rem] md:text-display`.
- Prose measure: `max-w-[68ch]`. Use `tabular` class for counts, dates, versions.
- **Form inputs use 16px on mobile** (`text-base md:text-body`) to prevent iOS zoom.
- No uppercase eyebrow/kicker labels above headings. No gradient text.

## 4. Spacing, radius, elevation, layout

- **Spacing scale (4px base): 4, 8, 12, 16, 20, 24, 32, 48, 64** → Tailwind steps `1, 2, 3, 4, 5, 6, 8, 12, 16`. Do not use other steps (no `p-7`, `gap-10`, `mt-14`…) except `0.5` (2px) / `1.5` (6px) for hairline optical alignment inside small controls.
- Tight inside groups (8–12), generous between sections (32–48). More space above a heading than below it.
- **Radius:** `rounded-sm` 8 (buttons, inputs, chips, menu items) · `rounded-md` 12 (small cards, popovers, menus) · `rounded-lg` 16 (cards, panels) · `rounded-xl` 20 (large feature panels) · `rounded-2xl` 24 (dialogs) · `rounded-full` (pills, avatars). Do not nest rounded containers more than one level.
- **Elevation:** `shadow-xs` cards · `shadow-sm` hover/sticky bars · `shadow-md` dropdowns/popovers · `shadow-lg` dialogs/sheets. Shadows are soft with offset; no colored glows, no hard offset shadows.
- **App shell:** sidebar 248px (collapsible to a 64px rail at ≥lg), topbar 68px, content padding 32px desktop / 24px tablet / 16px mobile, content max width 1400px (graph/board pages are full-bleed).
- **Breakpoints:** mobile < 768 · tablet 768–1023 · desktop ≥ 1024 (sidebar appears at `lg`). Test at 360, 390, 430, 768, 820, 1280, 1366, 1440, 1920.
- 12-column grid with 24px gutter on desktop (`grid-cols-12 gap-6`); collapse intentionally on tablet/mobile, never just shrink.

## 5. Components (src/components/ui)

All interactive components ship **default, hover, focus-visible, active, disabled, loading, error** states.

- **Buttons:** `primary` (one per view region), `secondary` (outlined), `soft` (brand tint, for AI/assistive actions), `ghost`, `destructive`, `link`. Sizes `sm` 32px, `md` 40px (default), `lg` 44px. On touch devices every control is ≥44px (`pointer-coarse:min-h-11`). Icon-only buttons are `IconButton` and **require** a `label` (aria-label + tooltip).
- **Forms:** every control sits in a `Field` with a visible label, optional description, and an inline error under the control (`aria-describedby`, `aria-invalid`). Required fields say "Required"; never placeholder-only labels. Validate with Zod + React Hook Form; show errors on blur/submit, not on every keystroke.
- **Overlays:** Dialog for interruptions that need protected focus (confirmations, recording a decision). Prefer inline editing, popovers and sheets otherwise. All overlays are portaled (never clipped), close on Esc, restore focus.
- **Feedback:** `toast` (sonner) for success/undo; `Alert` inline for persistent conditions (full border + tint + leading icon — never a colored bar down one side); `Skeleton` for loading (no centered spinners in content); `EmptyState` that teaches the next step; `ErrorState` with retry.
- **Icons:** Lucide only, stroke 1.75 (set globally). 16px inline, 20px navigation, 20–24px empty states. Never emoji.

## 6. Background, Liquid Glass, motion

**Ambient background.** `body::before` paints one fixed layer of four layered radial glows (blue-family, theme-aware via `--k-ambient-1..4`) behind all content and drifts slowly (18s, transform only; paused under reduced motion). Pages must not paint an opaque `bg-canvas` over it — use translucent surfaces or none. Never add per-section blurred blobs except the single CTA card gradient.

**Liquid Glass — selective.** Classes in `globals.css`:
- `.glass-bar` — sticky top bars of marketing, auth, design system and the app topbar.
- `.glass-side` — app sidebar (left edge).
- `.glass-strong` — menus, popovers, select lists, dialogs, sheets, toasts (heavier wash, 26px blur).
- `.glass-chip` — the theme segmented control in headers (`ThemeSelect tone="glass"`).
- `.glass` — large floating panels only (landing product preview).

Never glass: content cards, tables, forms, long text, glass on glass. Every glass surface has a 1px rim, inset top highlight and an outline so it stays distinguishable; `@supports not (backdrop-filter)` and `prefers-reduced-transparency` fall back to `bg-raised`.

**Motion.** One authored entrance: `.k-rise` / `.k-reveal` with `--k-delay` stagger (hero badge → headline → copy → CTAs; product preview; auth hero). Interaction: 200–300ms hover lift + shadow on cards (`-translate-y-0.5`), active nav gets soft glow + 3px indicator bar, icon `group-active:scale-95`. Popovers 200ms, dialogs 280ms, sheets 300ms, theme cross-fade 360ms. Transform/opacity only. All disabled under `prefers-reduced-motion`.

**Typographic details:** `.code-id` — trace IDs / codes use tabular figures with slashed zero (`font-feature-settings: "zero"`) so 0 reads differently from O. `.tabular` for counts. Use `/design-system#brand` for the logo system, `#color` for tokens.

## 7. Accessibility (WCAG 2.2 AA target)

- Text ≥4.5:1, large text and UI boundaries ≥3:1 (verified values above). Visible 2px focus ring on everything.
- Landmarks: `header`, `nav[aria-label]`, `main#main-content`, `aside`, `footer`; "Skip to content" link first in tab order.
- One `h1` per page; heading levels in order.
- Every status uses icon + text (never color alone). Live regions for async results (`aria-live="polite"`).
- Graphs ship an equivalent list/table view; charts have text summaries.
- Touch targets 44×44 on touch devices; 8px minimum gap between adjacent targets.

## 8. Content & honesty rules (non-negotiable)

- No fake user numbers, testimonials, logos, scores, success rates, or "trusted by" claims.
- AI output is always labeled ("AI suggestion · Demo provider"), always reviewable (Accept / Edit / Dismiss), never auto-applied, never overwrites user text. Applying it creates a new version.
- Sample data is labeled "Sample" everywhere it appears (project banner, persona chips, community cards).
- Never invent source URLs, authors or licenses. Unknown stays "Not provided" / "Unknown".
- Generated visuals are "Conceptual preview — not a prototype".
- Local preview honesty: accounts, invitations, emails and uploads are simulated locally and say so.
- Copy is plain and specific: buttons name their action ("Record decision", not "Submit"); errors say what happened and how to recover.

## 9. Anti-patterns (refuse)

Generic AI-dashboard look · hero-metric tiles (big number + tiny label) · gradient text · decorative glassmorphism/blur · colored side-bars on rounded cards · nested cards · identical icon-title-text card grids as page structure · eyebrow labels above headings · emoji icons · excessive pills/rounded containers · animations that delay actions · modals as the first idea · random pastel combinations · raw hex in components.

## 10. Code conventions

- `src/components/ui/*` primitives · `src/components/layout/*` shells · `src/components/domain/*` shared KARSAVENA components · `src/components/modules/<module>/*` module-specific UI.
- `cn()` from `@/lib/utils` for class merging (knows the custom text scale).
- Data: `useAppStore` (`@/lib/store`) — local-first Zustand store persisted to localStorage. Read with selectors; mutate only through store actions.
- AI: `@/lib/ai` demo provider — deterministic, offline, labeled. No network calls.
- Next 16.5: read `docs/NEXT16-NOTES.md`. Key rules: hooks reading URL data (`usePathname`, `useParams`, `useSearchParams`) must be under `<Suspense>`; never call `Date.now()`, `new Date()`, `Math.random()` or `crypto.randomUUID()` during render (use `<RelativeTime>` / event handlers); `metadata` only from server `page.tsx`, which renders a client `*-view.tsx`.
