# KARSAVENA

**AI-powered creative evolution & innovation platform** — from raw ideas to traceable innovation.

KARSAVENA helps students, creators and small teams turn an early idea into a structured, evaluated, tested and documented innovation concept — and shows how every step happened. Its central idea is **traceable creative evolution**: where an idea came from, which references influenced it, what was extracted and transformed, which decisions people made (and why), what evidence supports it, and how it evolved.

## Quick start

This frontend is connected to the KARSAVENA backend API through a same-origin
BFF proxy (`/api/backend/*`). See [`docs/INTEGRATION.md`](docs/INTEGRATION.md)
for the architecture, the full endpoint map and the honest list of local-only
surfaces.

```bash
# 1. Start the local Supabase stack and the backend (see backend/README.md)
# 2. Configure the backend URL (server-only):
echo "KARSAVENA_BACKEND_URL=http://127.0.0.1:3100" > .env.local

npm install
npm run dev          # http://localhost:3000
```

Use **Sign up** / **Sign in** on the landing page — accounts and projects are
stored in the backend (Supabase Auth + Postgres). Only non-sensitive UI
preferences (theme, sidebar, board layout) are kept in the browser. There is no
dev/seed route in the production build: E2E tests create their own throwaway
accounts through the public API (see `e2e/helpers.ts`).

```bash
npm run build        # production build (42 routes)
npm run start        # serve the production build
npm run typecheck    # next typegen && tsc --noEmit
npm run lint         # eslint
npm run test:e2e     # Playwright: smoke (9 viewports × 2 themes), axe, workflows
```

## What is inside

| Area | Where |
|---|---|
| Living design system (tokens, type, components) | `/design-system` · `DESIGN.md` · `src/app/globals.css` |
| Product brief (PRD) and implementation plan | `docs/PRD.md` · `docs/PLAN.md` · `docs/NEXT16-NOTES.md` |
| UI primitives (41 components) | `src/components/ui/` |
| Domain components (provenance, trace IDs, Evolution Track…) | `src/components/domain/` |
| App shell, workspace, command search | `src/components/layout/` |
| Six innovation modules | `src/components/modules/{idea,references,studio,lineage,evaluation,testing,blueprint}/` |
| Server-backed store, derived lineage | `src/lib/store/` |
| API client, endpoints, adapters, BFF proxy | `src/lib/api/` · `src/app/api/backend/` |
| Integration notes | `docs/INTEGRATION.md` |
| Marketing site, auth, account, community | `src/components/marketing/`, `src/components/modules/{auth,account,community,team,dashboard}/` |
| E2E tests and screenshot helper | `e2e/` · `scripts/shot.mjs` |

## Pages

**Public:** `/` landing · `/about` · `/how-it-works` · `/features` · `/showcase` · `/faq` · `/contact` · `/privacy` · `/terms`
**Auth:** `/sign-in` · `/sign-up` (age-aware onboarding) · `/forgot-password`
**App:** `/dashboard` · `/projects` · `/projects/new` · `/community` · `/community/[entryId]` · `/profile` · `/notifications` · `/settings` · `/search`
**Project workspace:** `/projects/[id]` overview · `/idea` · `/references` · `/references/board` · `/studio` · `/studio/compare` · `/lineage` · `/evaluation` · `/testing` · `/blueprint` · `/team`
**Module shortcuts:** `/studio` · `/discover` · `/lineage` · `/evaluation` · `/blueprint` (open the module for the current project)

## Honesty rules (built into the product)

- **AI output is never applied automatically.** Every suggestion is a proposal (dashed outline, “AI suggestion”) from the backend AI service that a person accepts, edits or dismisses. Applying one creates a new version.
- **Evidence is labeled and never blended.** Measured results, user feedback, AI assumptions and estimates are shown separately — no scores, ratings or success rates.
- **No invented sources.** Unknown licenses, authors and URLs stay “Not provided” / “Unknown”. Viewing and reuse permissions are separate fields.
- **Lineage comes from data.** Every edge in the Creative Lineage graph is derived from stored project fields (`src/lib/store/derive.ts`); nothing is drawn that the project doesn't record.
- **Sample data is labeled.** The community demo entries and personas are illustrative and tagged *Sample* everywhere.
- **The AI is the backend service.** AI requests go through the backend AI infrastructure with idempotency keys, quotas and provenance. The browser holds no provider API key.
- **Unsupported features are stated.** Community is a labelled local demo; email invitations, the Researcher role, social sign-in, password recovery, test plans and the risk register are not connected and say so in the interface.

## Tech

Next.js 16.5 (App Router, Cache Components, Turbopack) · React 19 · TypeScript · Tailwind CSS 4 (semantic tokens only) · Radix UI primitives via `radix-ui` · lucide-react · next-intl (English + Indonesian, cookie locale, no routing) · Zustand + Immer (in-memory server cache; UI preferences in localStorage) · React Flow (`@xyflow/react`) for Creative Lineage · Recharts · React Hook Form + Zod · next-themes · cmdk · sonner · Playwright + axe-core.

## Languages

English is the default and the source language; Indonesian is available from the language menu next to the theme switcher in the marketing and auth headers and in **Settings → Appearance**. The choice is stored in the `karsavena-locale` cookie (one year) and the URL never changes. `<html lang>`, page metadata follow the chosen language. Messages live in `messages/en.json` and `messages/id.json`; components only reference keys (`useTranslations`). The root layout reads the cookie, so it exports `instant = false` (Next 16 Cache Components blocks a cookie read in the root layout otherwise). User-written and AI-generated content is never translated.

## Design language (2026 redesign)

- **Brand mark — the futuristic blue K:** six interlocking ribbon shapes on a gradient tile (`#0C45D7 → #02134D → #010E39`), traced from the logo sheet in `design/logo-source/`. SVG files in `public/brand/`, favicon at `src/app/icon.svg`, documented at `/design-system#brand`.
- **Palette:** one coherent neutral scale with a single electric-blue accent `#1677E8` — light canvas `#F7F9FC`, surfaces `#FFFFFF`, soft blues `#EAF2FF` / `#DCEBFF`; dark foundations `#080E1A` / `#0B1424` / `#101B2D`. Tokens live in `src/app/globals.css` (`--k-*`); components use semantic utilities only (no raw hex).
- **Atmosphere:** one fixed, theme-aware layer of four restrained blue radial glows behind the page (`body::before`), drifting on an 18s transform loop, paused under reduced motion.
- **Liquid Glass — selective:** `.glass-bar`, `.glass-side`, `.glass-strong`, `.glass-chip`, `.glass` are used only on the floating layer (headers, sidebar, menus, dialogs, sheets, theme switcher, the hero preview). Solid fallback without `backdrop-filter` and under `prefers-reduced-transparency`.
- **Motion:** one authored entrance (`.k-rise` / `.k-reveal` with `--k-delay` stagger), 150–300ms interaction feedback, blue-tinted shadows, active nav glow + indicator bar, View Transitions theme cross-fade. Everything disabled under `prefers-reduced-motion`.
- **Details:** `text-hero` (60px) and `text-display` (40px) for hero hierarchy, `.tabular` for counts, `.code-id` for trace IDs (tabular figures + slashed zero so 0 reads differently from O).

See `docs/NEXT16-NOTES.md` for the version-specific Next.js conventions this codebase follows (Suspense around URL hooks, no `Date`/`Math.random` in render, static metadata in server `page.tsx`).
