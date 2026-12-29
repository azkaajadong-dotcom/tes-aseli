# Next.js 16.5 conventions for KARSAVENA (from bundled docs)

Doc paths are relative to node_modules/next/dist/docs/.

## Caching, prefetching & tooling (Next 16.5)

All doc paths below are relative to `C:/Users/Hp/Documents/codingday1/karsavena/node_modules/next/dist/docs/`. Current config (`C:/Users/Hp/Documents/codingday1/karsavena/next.config.ts`) is valid for 16.5.3.

### 1. What `cacheComponents: true` changes

**1.1 The model.** With `cacheComponents: true`, Partial Prerendering is the only rendering model for App Router pages, and `use cache` / `cacheLife` / `cacheTag` become available (`app/api-reference/config/next-config-js/cacheComponents.md`, `app/getting-started/caching.md`). Route segment exports `dynamic`, `revalidate`, `fetchCache`, `dynamicParams`, and `runtime` (even `'nodejs'`) must be removed or the build errors; Node runtime only (`app/guides/migrating-to-cache-components.md`). `generateStaticParams` must return at least one param—`[]` is a build error (`messages/empty-generate-static-params.md`); omitting it entirely is allowed. Next.js validates in dev that every route produces a static shell and an instant navigation; validation is `'warning'` level (dev overlay only, "the build is unaffected") unless you change it (`app/api-reference/file-conventions/route-segment-config/instant.md`). The same doc: `instant = false` on a server page/layout opts that segment out (it cannot be exported from a `'use client'` module).

**1.2 (a) Client pages reading `localStorage` after mount—no error, if render stays deterministic.** Client Components are server-rendered during prerender (`messages/blocking-prerender-current-time-client.md`). Reading `localStorage` in `useEffect` (e.g. a Zustand `persist` `onRehydrateStorage` → `hasHydrated` flag → skeleton) never runs during prerender and builds fine. Rules from the docs:
- Do not read it during render: a lazy initializer `useState(() => localStorage.getItem(...))` runs on the server (`messages/blocking-prerender-random-client.md` gotchas; `app/guides/preventing-flash-before-hydration.md` §Syncing with React state guards with `typeof window === 'undefined'`). Different server/client initial values cause a hydration error (`preventing-flash-before-hydration.md` §Client-only state).
- If a component's first browser render cannot match server HTML, the documented tool is `use(browser())` inside `<Suspense>` (`app/guides/single-page-applications.md#rendering-components-only-in-the-browser`; recommended for `localStorage` in `messages/blocking-prerender-client-hook.md`):

```tsx
'use client'
import { use, useState } from 'react'
import { browser } from 'react-dom'

function StudioInner() {
  use(browser())                       // suspends to the fallback during prerender
  const [draft, setDraft] = useState(() => localStorage.getItem('draft') ?? '')
  // ...
}
export default function StudioPage() {
  return <Suspense fallback={<StudioSkeleton />}><StudioInner /></Suspense>
}
```
- If the client-only value must be visible before React loads, use an inline script + `suppressHydrationWarning` (`preventing-flash-before-hydration.md`).

**1.3 (b) Dynamic routes like `/projects/[projectId]/studio` with no `generateStaticParams`.** Params are then runtime data (`app/api-reference/file-conventions/dynamic-routes.md#with-cache-components`). What fails:
- Server page `await params` at top level outside `<Suspense>` → **build error** "runtime data during prerendering" (`messages/blocking-prerender-runtime.md`; older name `messages/blocking-route.md`: "Uncached data was accessed outside of `<Suspense>`").
- **Client Component calling `useParams()` (or `usePathname`, `useSelectedLayoutSegment(s)`) during render outside `<Suspense>` → build fails** ("URL data in a Client Component outside of Suspense", `messages/blocking-prerender-client-hook.md`, `app/api-reference/functions/use-params.md#cache-components`).
- **The biggest trap for this app:** a sidebar/nav in the `(app)` layout that calls `usePathname()` for active-link styling "suspends on any page below it that has an unknown dynamic param… otherwise, the build fails" (`app/api-reference/functions/use-pathname.md#cache-components`, `migrating-to-cache-components.md` §Await params inside Suspense). Wrap only the active-indicator leaf in `<Suspense fallback={null}>` (`messages/blocking-prerender-client-hook.md` §Push the hook read down to the leaf).
- A `'use client'` page that reads none of those hooks during render (only `useEffect`/event handlers) builds fine and prerenders its skeleton as static HTML.
- Caution: `instant = false` does **not** clear `Date`/`Math.random`/crypto prerender errors (`migrating-to-cache-components.md`), and the client-hook error doc explicitly says it is "rarely the right answer" for hooks.

Minimal correct pattern for a client-only studio page (boundary must be an *ancestor* of the hook caller):

```tsx
// src/app/(app)/projects/[projectId]/studio/page.tsx
'use client'
import { Suspense } from 'react'
export default function Page() {
  return <Suspense fallback={<StudioSkeleton />}><Studio /></Suspense>
}
// studio.tsx ('use client')
import { useParams } from 'next/navigation'
export function Studio() {
  const { projectId } = useParams<{ projectId: string }>()
  // ...reads the Zustand store (hydration is the store's own concern)
}
```
Alternatives: (i) server `page.tsx` rendering `<Suspense fallback={…}><Studio /></Suspense>`—this is what lets you export `instant`/`prefetch` (`instant.md` §Client Component pages); (ii) `generateStaticParams` returning a placeholder such as `[{ projectId: '__placeholder__' }]` makes `useParams()` resolve at prerender with no Suspense (`use-params.md`), but it must live in a server module and only validates that placeholder path; all real ids are still served at request time (`migrating-to-cache-components.md`, `messages/empty-generate-static-params.md`). `loading.tsx` also acts as page-level fallback (`dynamic-routes.md`).

**1.4 (c) `useSearchParams`.** On any prerendered route it needs a `<Suspense>` boundary or the build fails; it triggers on *every* prerendered route, unlike `useParams` (`messages/blocking-prerender-client-hook.md`, `app/api-reference/functions/use-search-params.md#prerendering`). Under Cache Components, when the rest of the route is prerendered (true for this fully static app), that boundary is **client-side rendered only**—do not rely on it to keep a component out of the server render; use `use(browser())` instead. On soft navigations the hook resolves synchronously (`app/guides/instant-navigation.md`).

**1.5 (d) Root layout + next-themes.** The docs' own "Themes" pattern is exactly what next-themes does: `<html lang="en" suppressHydrationWarning>` plus an inline `<script dangerouslySetInnerHTML>` in `<head>` that reads storage and sets the attribute before paint (`app/guides/preventing-flash-before-hydration.md` §Themes). Do **not** read `cookies()`/`headers()` in the root layout to decide the theme: under Cache Components that "forces blocking every segment under the layout" (same doc, §Storing the theme in a cookie). ThemeProvider is a Client Component rendered from the server layout; that is fine. Note the dev-only Strict Mode caveat: React resets `<html>` attributes on the dev remount, so the script's attribute is re-applied in a `useLayoutEffect` (same doc, §Re-applying attributes in development). Also: inline scripts need a nonce under a strict CSP.

**1.6 (e) `Date` / `Math.random` during prerender—yes, there is a hard rule.** With Cache Components, `Date.now()`, `new Date()`, `Date()`, `Math.random()`, `crypto.randomUUID()` during prerender are errors for both Server and Client Components; `instant = false` does **not** clear them (`app/getting-started/caching.md#random-values-and-timestamps`, `messages/blocking-prerender-current-time-client.md` §"Why instant = false doesn't clear this error"). Client Component rules:
- `useState(() => Date.now())` runs during render and fails (`blocking-prerender-current-time-client.md`).
- Fixes: move into `useEffect` (initialise to a deterministic placeholder, wrap `setState` in `startTransition` to avoid flashing an outer Suspense fallback) or an event handler; or put `<Suspense>` above the component; on the server use `await io()` + `<Suspense>` or `'use cache'`; `performance.now()` is exempt for telemetry.
- Fallbacks in `<Suspense>`, `loading.tsx`, `error.tsx`, `not-found.tsx`, `global-error.tsx` must be deterministic too (`blocking-prerender-current-time-client.md` gotchas; `blocking-prerender-random-client.md`).
- Practical impact here: relative-time labels ("2h ago") and timestamps generated in render fail; generate ids in event handlers (e.g. Zustand actions), not during render.

**1.7 State is preserved across navigations (Activity).** Cache Components keeps up to 3 recently visited routes mounted but hidden with `display: none`; effects clean up and re-run, state and DOM survive (`cacheComponents.md` §Navigation with Activity, `app/guides/preserving-ui-state.md`). For a client-heavy app with Radix menus / `cmdk` dialogs, open popovers reappear when navigating back unless reset in a `useLayoutEffect` cleanup; `useRouter().bfcacheId` can reset a subtree (`preserving-ui-state.md`).

### 2. Recommendation: keep `cacheComponents: true` and `partialPrefetching: true`

Reasons: new App Router apps ship with both on by default, leaving `partialPrefetching` unset warns, and "both features will be enabled everywhere in the next major release, and the options will be removed" (`app/getting-started/caching.md`, `partialPrefetching.md`). For this app the cost is small and mechanical: wrap `useParams`/`usePathname`/`useSearchParams` reads in `<Suspense>`, keep render deterministic, and be aware of Activity. Bonus: a soft navigation into a `'use client'` page "behaves like a single-page app transition, with no server render at navigation time, which makes it instant" (`instant-navigation.md` §Client Component Pages), so there is no server data to optimize anyway. If dev-overlay noise from instant insights bothers you, set `experimental.instantInsights.validationLevel: 'manual-warning'` instead of disabling the feature (`instant.md` §Configuring validation defaults).

If you set `cacheComponents: false` you must also remove `partialPrefetching` (it "throws at config validation" without `cacheComponents`, `partialPrefetching.md`). You then get the previous model (`app/guides/caching-without-cache-components.md`): `dynamic`/`revalidate`/`fetchCache` exports return, `useParams`/`usePathname` no longer fail the build on dynamic routes, no `Date`/random prerender errors, no Activity state preservation (routes unmount), no instant-navigation validation, `useSearchParams` still needs Suspense on static pages in production builds, and you will have to redo the migration later. Only choose this if you explicitly want route-unmount semantics or zero validation.

### 3. `partialPrefetching: true`

Default `<Link>` prefetches one shared per-route **App Shell** (static + URL-independent cached output; session data from cookies/headers included) instead of per-link prefetches; `<Link prefetch={true}>` opts into **per-link prefetching** that also resolves `params`/`searchParams` at a cost of one server invocation per link (`app/api-reference/config/next-config-js/partialPrefetching.md`, `app/guides/adopting-partial-prefetching.md`). It imposes **no required page exports**; optional per-segment `export const prefetch = 'auto' | 'partial' | 'force-disabled'` overrides the default and cannot be exported from Client Components (`app/api-reference/file-conventions/route-segment-config/prefetch.md`). Insights ("URL data outside of Suspense", "Dynamic data during prefetching") are dev-only and "never block the build" (`adopting-partial-prefetching.md`). Prefetching only runs in production, not `next dev` (`instant.md`, `adopting-partial-prefetching.md`). Keep it; for this local-first app leave links at the default (no `prefetch={true}`) since URL data is read client-side anyway.

### 4. Dev tooling

- **Two `next dev` in one project—blocked.** `next dev` writes PID, port, and URL to `.next/dev/lock`; a second `next dev` prints the existing server's URL and PID "along with a command to stop it" (`app/guides/ai-agents/index.md` line 162). A lockfile also prevents multiple `next build` instances (`app/guides/upgrading/version-16.md` §Concurrent dev and build). The `experimental.lockDistDir` opt-out was removed in 16.5.0 (`version-16.md` table).
- **`next build` while `next dev` runs—supported.** `next dev` outputs to `.next/dev` and `next build` to `.next`, "enabling concurrent execution" (`version-16.md`; `app/api-reference/cli/next.md`). Do not delete or move `.next` while dev is running: it holds dev state and caches (`.next/dev/cache/turbopack`, `turbopackFileSystemCache.md`), and dev has to rebuild it (`app/guides/building.md`).
- **Isolated production build:** configure a separate `distDir` (`app/api-reference/config/next-config-js/distDir.md`; `building.md`). There is no `--dist-dir` flag on `next build`, so make it env-driven in `next.config.ts` (env is loaded before config validation, `building.md` step 1):

```ts
const nextConfig: NextConfig = { distDir: process.env.NEXT_DIST_DIR || ".next", /* ... */ }
// NEXT_DIST_DIR=build npm run build && NEXT_DIST_DIR=build npm run start
```
`distDir` must stay inside the workspace/app and outside `public`/`static` (`distDir.md`).
- Debugging: `next build --debug-prerender` and `--debug-build-paths="src/app/(app)/projects/**"` (`cli/next.md`). Turbopack does not type-check; run `next typegen && tsc --noEmit` (`cli/next.md` §next typegen, `app/api-reference/turbopack.md`).
- DevTools "Disable Cache" or a hard refresh makes `next dev` bypass caches and **skips Instant Navigation validation** for that request (`messages/cache-bypass-in-dev.md`).

### 5. Instant navigation & view transitions (brief)

Instant-navigation validation (dev overlay, Navigation Inspector in DevTools, `instant()` from `@next/playwright`, `instant` export) is covered in §1.1/1.3; it requires `cacheComponents` (`app/guides/instant-navigation.md`). View transitions need **no config** in 16.5: React 19.3's `<ViewTransition>` from `react`, `<Link transitionTypes={['nav-forward']}>`, and CSS `::view-transition-*`; browser back/forward (`popstate`) and `router.back()` do not animate; add `::view-transition { pointer-events: none }` and a `prefers-reduced-motion` block (`app/guides/view-transitions.md`; `experimental.viewTransition` was removed in 16.3.0, `version-16.md`).

### 6. Turbopack notes (Tailwind v4, client-only libs)

- Tailwind rule is correct; docs omit `as` (`'*.css': { loaders: ['@tailwindcss/turbopack'] }`, `app/getting-started/css.md`), and `as: '*.css'` on a `'*.css'` rule is a documented no-op that keeps `.module.css` as CSS Modules (`turbopack.md` line 202). Only `--webpack` needs `@tailwindcss/postcss` + `postcss.config.mjs` (`css.md`). Global CSS uses `@import 'tailwindcss';`.
- No config is needed for `@xyflow/react`, `recharts`, etc. If a library touches `window`/`document` at module import time, `use(browser())` is not enough (the module is still imported during prerender); use `next/dynamic(() => import(...), { ssr: false })` **inside a Client Component**—`ssr: false` is not supported in Server Components (`single-page-applications.md`, `app/guides/lazy-loading.md`).
- Turbopack analyzes barrel imports automatically; `optimizePackageImports` is unnecessary (`app/guides/local-development.md`). Still import only the icons/components you use (same doc, "Icon libraries").
- Dev-speed options for heavy client libs: `experimental.turbopackLazyDynamicImports` (compile client dynamic-import targets when the browser first requests them) and `turbopackLazyDynamicImportsSSR` (compile when server rendering first reaches them); both dev-only, default `false`. Filesystem caches are already on by default (`turbopackFileSystemCache.md`). `turbopack.root` is only for monorepos/linked packages.

## Routing & rendering (Next 16.5)

All doc paths below are relative to `C:/Users/Hp/Documents/codingday1/karsavena/node_modules/next/dist/docs/`. Your `next.config.ts` sets `cacheComponents: true` + `partialPrefetching: true`; rules specific to that are tagged **[CC]**.

**1. `params` and `searchParams` are Promises.** Await them in async Server Component pages; `searchParams` is a plain object (`string | string[] | undefined`), not `URLSearchParams`.—`app/api-reference/file-conventions/page.md`
```tsx
export default async function Page(props: PageProps<'/projects/[projectId]/studio'>) {
  const { projectId } = await props.params
}
```

**2. `PageProps<'/route'>` and `LayoutProps<'/route'>` are global helpers** generated by `next dev` / `next build` / `next typegen` (no import). The route literal excludes route groups: `app/(app)/projects/[projectId]/studio/page.tsx` → `PageProps<'/projects/[projectId]/studio'>`. Static routes resolve `params` to `{}`. `LayoutProps` types `children` plus parallel slots. `src/app/layout.tsx` already uses `LayoutProps<"/">`.—`app/api-reference/file-conventions/page.md#page-props-helper`, `app/api-reference/file-conventions/layout.md#layout-props-helper`

**3. Client Component pages cannot be `async`.** Read the promise with React `use(params)`, or use `useParams()`.—`app/api-reference/file-conventions/dynamic-routes.md#in-client-components`, `messages/no-async-client-component.md`
```tsx
'use client'
import { use } from 'react'
export default function StudioPage({ params }: PageProps<'/projects/[projectId]/studio'>) {
  const { projectId } = use(params)
}
```

**4. Layout rules.** Root layout is mandatory and must render `<html>`/`<body>`; don't hand-write `<head>` tags (use Metadata API). Layouts don't re-render on navigation, so they never receive `searchParams` and can't read the pathname; read those inside Client Components with `usePathname` / `useSearchParams`.—`app/api-reference/file-conventions/layout.md#root-layout`, `#query-params`, `#pathname`

**5. Route groups.** `(marketing)`, `(auth)`, `(app)` are omitted from the URL and from `PageProps` literals; identical URLs across groups error; navigating between *different root layouts* causes a full page load. With your single `src/app/layout.tsx` root, the three groups share one root layout (fonts, `ThemeProvider`) and navigate client-side.—`app/api-reference/file-conventions/route-groups.md`

**6. [CC] Dynamic segments without `generateStaticParams` are runtime data.** Param access must sit under a `<Suspense>` boundary. Never `await params` at the top of a layout; pass the promise down or use `loading.tsx` as page-level fallback.—`app/api-reference/file-conventions/dynamic-routes.md#with-cache-components`, `app/getting-started/caching.md#maximizing-the-static-shell`

**7. [CC] `/projects/[projectId]/studio` is a fallback param route.** Any `useParams()`, `use(params)` or `usePathname()` inside a Client Component there suspends during prerender; the boundary must be *above* the hook call ("a boundary returned by the component is too late") or the build fails. Add `app/(app)/projects/[projectId]/studio/loading.tsx` (it is a Suspense boundary), or wrap the client view in `<Suspense>` from the server `page.tsx`.—`app/api-reference/functions/use-params.md#cache-components`, `messages/blocking-prerender-client-hook.md`, `app/api-reference/file-conventions/loading.md`

**8. `error.tsx` must be a Client Component (`'use client'` required), default export, props `{ error: unknown; retry: () => void }`.** The 16.5 prop is `retry` (stable in 16.3; `unstable_retry` was 16.2). `reset` is still in the types (`node_modules/next/dist/client/components/error-boundary.d.ts`: `{ error, reset, retry }`) but the docs say prefer `retry()`: it re-fetches and re-renders, while `reset()` only clears error state without re-fetching. `error` is `unknown` (client-thrown values pass as-is; server errors arrive with a generic message plus `digest`). It does not catch the same segment's `layout.tsx`/`template.tsx` errors or event-handler errors.—`app/api-reference/file-conventions/error.md#props`
```tsx
'use client'
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  return <button onClick={() => retry()}>Try again</button>
}
```

**9. `global-error.tsx`** sits at the app root, needs `'use client'`, renders its own `<html>`/`<body>`, replaces the root layout, and does not support `metadata`/`generateMetadata` (use React `<title>`); it doesn't inherit `globals.css` or your theme class.—`app/api-reference/file-conventions/error.md#global-error`

**10. `loading.tsx`** default-exports a component taking no props and wraps `page.js` plus nested layouts in `<Suspense>`; it sits below `layout.js`, `template.js`, `error.js`. [CC] it is a regular Suspense boundary (`export default function Loading() { return <Skeleton /> }`).—`app/api-reference/file-conventions/loading.md`

**11. `not-found.tsx`** default-exports a component taking no props. Root `app/not-found.tsx` also handles unmatched URLs and may export `metadata`; keep it a Server Component using `<Link>`, since its Client Component imports ship with every page. [CC] `notFound()` after streaming starts returns HTTP 200 plus `<meta name="robots" content="noindex">`.—`app/api-reference/file-conventions/not-found.md`, `app/api-reference/functions/not-found.md`

**12. `template.tsx`** default-exports `{ children }`; it remounts when its own segment changes (resets client state, re-runs effects) but not on search-param-only changes. `default.tsx` is only for parallel-route slots.—`app/api-reference/file-conventions/template.md`, `default.md`

**13. Per-segment hierarchy** is `layout.js` → `template.js` → `error.js` → `loading.js` → `not-found.js` → `page.js` (or nested layout).—`app/getting-started/project-structure.md#component-hierarchy`

**14. `'use client'` is a module-graph boundary** at the top of a file, before imports. Everything it imports and renders joins the client bundle; props from a Server Component to a Client Component must be serializable (no functions). Server Components can be passed as `children` into Client Components.—`app/api-reference/directives/use-client.md`, `app/getting-started/server-and-client-components.md`

**15. Context providers** (`next-themes`, Zustand helpers) must be Client Components; render them inside `<body>` wrapping `{children}`, not around `<html>`.—`app/getting-started/server-and-client-components.md#context-providers`

**16. Client-only libraries** (`@xyflow/react`, Recharts, cmdk) must be imported only inside `'use client'` modules; to use a third-party component from a Server Component, re-export it from your own `'use client'` file.—`app/getting-started/server-and-client-components.md#third-party-components`

**17. `next/dynamic` with `ssr: false` is not allowed in Server Components** ("`ssr: false` option is not supported in Server Components… move it into a Client Component"). Put it in a client wrapper; with `ssr: false` or `loading`, `next/dynamic` adds its own Suspense boundary. Alternative in React 19.3: `import { browser } from 'react-dom'` then `use(browser())` in a Client Component inside `<Suspense>` renders browser-only without lazy loading; `ssr: false` additionally skips importing the module on the server (needed for libraries touching `window` at import).—`app/guides/lazy-loading.md#skipping-ssr`, `app/guides/single-page-applications.md#rendering-components-only-in-the-browser`

**18. Client Components are still server-rendered/prerendered on first load.** `localStorage`, `window`, `Date`, or persisted Zustand state read during render causes hydration errors. For the persisted-store skeleton: render a deterministic skeleton until an effect/store hydration flag flips.—`app/getting-started/server-and-client-components.md#on-the-client-first-load`, `messages/react-hydration-error.md`

**19. `usePathname()`** returns a `string`, takes no args. [CC] it suspends on routes whose dynamic params aren't in `generateStaticParams`—even if the calling component is static. A sidebar/nav in `(app)/layout.tsx` that calls `usePathname` will suspend on `/projects/[projectId]/studio`; wrap the active-link piece in `<Suspense>` so the rest of the layout still prerenders.—`app/api-reference/functions/use-pathname.md#cache-components`, `messages/blocking-prerender-client-hook.md`

**20. `useParams()`** returns an already-resolved object, `useParams<{ projectId: string }>()`; `{}` on static routes. [CC] same Suspense requirement as rule 19.—`app/api-reference/functions/use-params.md`

**21. `useSearchParams()`** returns a read-only `URLSearchParams`; not supported in Server Components. [CC] calling it outside Suspense on a prerendered route fails with "Next.js encountered URL data in a Client Component outside of Suspense" (`messages/blocking-prerender-client-hook.md`); on a classic production build the error is `messages/missing-suspense-with-csr-bailout.md`. Dev renders on demand, so it may appear to work until build. Wrap the smallest subtree in `<Suspense>`, or pass the page's `searchParams` promise down and `use()` it inside Suspense.—`app/api-reference/functions/use-search-params.md#prerendering`

**22. `useRouter` comes from `next/navigation`** (never `next/router`): `push(href, { scroll, transitionTypes })`, `replace(href, { scroll, transitionTypes })`, `back()`, `forward()`, `refresh()`, `prefetch(href, { kind, onInvalidate })`, plus `bfcacheId`. `pathname`, `query`, and `router.events` were removed; use `usePathname`/`useSearchParams`. New in 16.5: `prefetch` `kind` is `'auto' | 'shell' | 'full' | 'prefetch' | 'navigation'`. Never pass unsanitized URLs to `push`/`replace`.—`app/api-reference/functions/use-router.md`

**23. `redirect()` / `notFound()`.** `redirect()` may be called in a Client Component during render (SSR does a real redirect) but not in event handlers—use `router.push` there; it throws `NEXT_REDIRECT`, so keep it outside `try/catch`. `notFound()` is documented for Server Components, Server Functions and Route Handlers; call it in the render path (an un-awaited promise renders nothing).—`app/api-reference/functions/redirect.md`, `app/api-reference/functions/not-found.md`

**24. `<Link>` App Router props:** `href`, `replace`, `scroll`, `prefetch`, `onNavigate`, `transitionTypes`. `shallow`, `locale`, and `as` are Pages-only. `prefetch` accepts `false | "auto" | "shell" | "prefetch" | "navigation" | true | null` (16.5 added `"shell"`, `"prefetch"`, `"navigation"`). With `partialPrefetching: true`, the default (`"auto"`) prefetches only the route's App Shell; `prefetch={true}` also resolves `params`/`searchParams` for that link. Prefetching runs in production only. Use plain `<a>` for downloads/Route Handlers.—`app/api-reference/components/link.md#prefetch`

**25. `metadata` / `generateMetadata` exports are Server-Component-only.** You cannot export them from a `'use client'` page, nor export both from one segment. Pattern: keep `page.tsx` a Server Component that exports metadata and renders the client view.—`app/getting-started/metadata-and-og-images.md`, `app/api-reference/functions/generate-metadata.md#why-generatemetadata-is-server-component-only`
```tsx
// app/(app)/projects/[projectId]/studio/page.tsx
import type { Metadata } from 'next'
import StudioView from './studio-view'
export const metadata: Metadata = { title: 'Studio' }
export default function Page() { return <StudioView /> }
```

**26. [CC] metadata on dynamic routes.** `generateMetadata` reading params/searchParams or uncached data on an otherwise-static route errors (`messages/next-prerender-dynamic-metadata.md`). For `/projects/[projectId]/studio`, keep `export const metadata` static—project names live in localStorage anyway.—`app/api-reference/functions/generate-metadata.md`, `messages/next-prerender-dynamic-metadata.md`

**27. `next/font/google` + Tailwind v4 CSS variables.** Named exports use underscores (`Plus_Jakarta_Sans`, `Inter`); call at module scope, pass `subsets: ['latin']` and `variable: '--font-...'`, put `.variable` classes on `<html>`, and map them in `@theme inline`.—`app/getting-started/fonts.md`, `app/api-reference/components/font.md#with-tailwind-css`
```tsx
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta', display: 'swap' })
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' })
<html lang="en" className={`${jakarta.variable} ${inter.variable}`}>
```
```css
@theme inline { --font-sans: var(--font-jakarta); --font-body: var(--font-inter); }
```

**28. Tailwind v4 + Turbopack.** `@import "tailwindcss"` in `globals.css` plus `turbopack.rules['*.css'].loaders = ['@tailwindcss/turbopack']` is the documented setup and is already in your `next.config.ts` (the docs don't show your extra `as: "*.css"`; harmless). Webpack/Rspack builds would use `@tailwindcss/postcss` + `postcss.config.mjs` instead. Keep Tailwind imports in the root layout.—`app/getting-started/css.md#tailwind-css`, `#ordering-and-merging`

**29. Removed/renamed APIs in 16 that matter here.** Under [CC]: `dynamic`, `dynamicParams`, `revalidate`, `fetchCache` route-segment configs are removed; `experimental_ppr` / `experimental.ppr` removed; `runtime` export unsupported. Also: sync `params`/`searchParams` access fully removed; `middleware.ts` → `proxy.ts`; `next lint` removed; `export const instant` throws in a Client Component—put `export const instant = false` on the server `page.tsx` and keep the UI in a client file.—`app/api-reference/file-conventions/route-segment-config/index.md`, `app/guides/upgrading/version-16.md`, `app/api-reference/file-conventions/route-segment-config/instant.md`

**30. Top errors for this app** (`messages/`):

| Error doc | Trigger | Fix |
|---|---|---|
| `blocking-prerender-client-hook.md` | `usePathname` / `useParams` / `useSearchParams` / `useSelectedLayoutSegment(s)` outside Suspense during prerender [CC] | Wrap the hook-reading component in `<Suspense>` with a layout-matching fallback; `loading.tsx` for a page |
| `blocking-route.md` | Awaiting `params`/`searchParams`, `cookies()`, `headers()`, uncached fetch in a Server Component without Suspense | Move the read into a child under `<Suspense>`, add `loading.tsx`, or `"use cache"` |
| `missing-suspense-with-csr-bailout.md` | `useSearchParams` in a statically prerendered page during production build | Wrap in `<Suspense>` (or `await connection()` in a server page) |
| `blocking-prerender-current-time-client.md`, `blocking-prerender-random-client.md`, `blocking-prerender-crypto-client.md` | `Date.now()` / `new Date()`, `Math.random()`, `crypto.randomUUID()` during Client Component render, including `useState(() => …)` initializers | Deterministic placeholder, set real value in `useEffect` wrapped in `startTransition` (or compute in the event handler)—relevant to local-first ID/date generation |
| `react-hydration-error.md` | `localStorage`/`window`/time in render, `typeof window` branches, invalid nesting | Deterministic first render; `suppressHydrationWarning` (one level); `use(browser())` inside Suspense; `dynamic(..., { ssr: false })` in a client wrapper |
| `no-async-client-component.md` | `async` Client Component | Remove `async`; use `use()`/hooks |
| `react-client-hook-in-server-component.md` | `useState`/`useEffect` in a Server Component | Add `'use client'` |
| `next-prerender-sync-params.md`, `sync-dynamic-apis.md` | `params.projectId` / `searchParams.q` read synchronously | `await params` (server) or `use(params)` (client) |
| `next-prerender-dynamic-metadata.md` | Uncached/runtime data in `generateMetadata` on a static route [CC] | Static `metadata` or `"use cache"` in `generateMetadata` |
| `google-fonts-missing-subsets.md` | Preloading a Google font without `subsets` | Add `subsets: ['latin']` |
| `instant-shell-url-data.md` (insight) | Server page reads `params`/`searchParams` outside Suspense with partialPrefetching | Wrap in Suspense so the App Shell stays reusable across links |
| `instant-link-prefetch-partial.md` (insight) | `<Link prefetch={true}>` to a segment that opted out of partial prefetching | Use default prefetch, or `export const prefetch = 'partial'` |