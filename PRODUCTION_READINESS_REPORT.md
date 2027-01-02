# KARSAVENA — Production Readiness Report

Date: 2026-12-29
Scope: audit and local production hardening after the frontend↔backend
integration. Cloud provisioning (Supabase project, Vercel projects) and the
production database migration are **not yet executed** — they require owner
authentication (see §7 Blockers).

---

## 1. Deployment architecture

Two Vercel projects from the same GitHub repository (`azkaajadong-dotcom/KARSAVENA`),
each with its own root directory:

```
                    ┌────────────────────────────────────────────────┐
  Browser ─────────▶│  Vercel Project: karsavena-frontend            │
  (HTTPS)           │  root: frontend/   (Next.js 16, npm 10)        │
                    │  /api/backend/*  → BFF proxy route handler     │
                    │  KARSAVENA_BACKEND_URL (server-only)           │
                    └───────────────────────┬────────────────────────┘
                                            │ HTTPS + forwarded cookies
                                            ▼
                    ┌────────────────────────────────────────────────┐
                    │  Vercel Project: karsavena-backend             │
                    │  root: backend/    (Next.js 16, pnpm 12)       │
                    │  /api/* route handlers + internal UI           │
                    │  NEXT_PUBLIC_SUPABASE_URL / KEY,               │
                    │  SUPABASE_SERVICE_ROLE_KEY, NEXROUTER_*        │
                    └───────────────────────┬────────────────────────┘
                                            │ Supabase JS (RLS as user)
                                            ▼
                    ┌────────────────────────────────────────────────┐
                    │  Supabase hosted project (Postgres 17 + Auth)  │
                    │  40 migrations → 34 tables, RLS forced         │
                    └────────────────────────────────────────────────┘
```

- Browser never talks to Supabase or the AI provider directly; the frontend
  only calls the same-origin BFF (`/api/backend/*`), which proxies to the
  backend with the session cookies.
- Frontend deployment must be created **after** the backend is deployed so
  `KARSAVENA_BACKEND_URL` points at the real backend URL.
- Recommended provisioning order: Supabase project → migrations (approval
  gate) → backend Vercel project + env → frontend Vercel project + env →
  verification.

## 2. Application readiness

| Check | Result |
|---|---|
| Backend `pnpm typecheck` | ✅ pass |
| Backend `pnpm lint` | ✅ pass |
| Backend `pnpm build` | ✅ pass |
| Backend `pnpm test` (unit) | ✅ 623 passed, 1 skipped |
| Backend DB integration tests (`KARSAVENA_REQUIRE_DB=1`, local Supabase, `TEST_DATABASE_URL` loaded) | ✅ 31 files / 282 tests passed, 1 skipped |
| Frontend `npm run typecheck` | ✅ pass |
| Frontend `npm run lint` | ✅ 0 errors (118 warnings) |
| Frontend `npm run build` | ✅ pass |
| Frontend E2E `workflows.spec.ts` | ✅ 21/21 passed |
| Frontend E2E `smoke.spec.ts` (desktop-1440 light after CSP change) | ✅ 2/2 passed |
| Frontend clean install (`npm ci` from `package-lock.json`) | ✅ pass |
| Frontend production server hydration under strict CSP | ✅ verified (sign-up form interactive, no console errors) |
| Backend lockfile (`pnpm install --frozen-lockfile`) | ✅ in sync |
| Database types vs schema | ✅ in sync (34 tables) |
| `supabase migration list` (local) | ✅ all 40 applied |
| `supabase db diff` (local) | ✅ no schema changes |

## 3. Database readiness

- 40 migrations, additive only; **no** `drop table`, `truncate` or
  `drop schema`; no seed data (`supabase/seed.sql` intentionally empty).
- 34 public tables, all with RLS **enabled and forced**; 77 policies.
- PostgreSQL 17 required; no extensions beyond core `gen_random_uuid()`.
- Full audit in `PRODUCTION_DATABASE_CHECKLIST.md`.
- **Production migration has NOT been run** — approval gate in §7.

## 4. Security review (fixed in this phase)

| Finding | Status |
|---|---|
| Supabase session cookies were not `HttpOnly` | **Fixed** — `sessionCookieOptions()` in `backend/src/lib/supabase/cookie-options.ts` sets `httpOnly: true`, `sameSite: "lax"`, `path: "/"`, and `secure: true` when `NODE_ENV=production` (override `SESSION_COOKIE_SECURE` for local http). Applied in `createSupabaseServerClient()` and `src/proxy.ts`. Verified: login → `Set-Cookie: … HttpOnly; SameSite=lax`; login/session/reload/logout flow passes. No browser Supabase client exists, so HttpOnly is safe. |
| BFF forwarded browser-supplied `X-Forwarded-For` verbatim (spoofable per-IP rate-limit bucket on a public backend) | **Fixed** — on Vercel (`VERCEL=1`) the BFF forwards the platform-set `x-real-ip` (fallback: first `x-forwarded-for` entry) instead of the raw header; local/E2E behavior unchanged. |
| `/dev/seed` auto-created a known test account (`e2e@karsavena.test`) on any backend | **Fixed** — `/dev/seed` (and its hardcoded test credentials) was removed from the app entirely; no seed route exists in the production build. E2E tests register throwaway accounts via the public API. |
| Frontend had no security headers | **Fixed** — `frontend/next.config.ts` adds `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, CSP (`'unsafe-eval'` only in dev for React). `poweredByHeader: false`. Verified on production build. |
| Backend CSP blocked React dev `eval` (internal UI) | **Fixed** — same dev-only `'unsafe-eval'`; production CSP unchanged/strict. |
| Session-hint cookie lacked `Secure` in production | **Fixed** — `Secure` added when `NODE_ENV=production`. |
| Session-hint detection missed chunked Supabase cookies (`…auth-token.0`) | **Fixed** — regex matches optional `.N` chunks in BFF and store. |
| `.env.example` ignored by frontend `.gitignore` | **Fixed** — `!.env.example` added. |
| Secrets in source | ✅ none found (`sk-`, JWT, service-role scans clean). |
| Service-role key in browser | ✅ never sent to frontend; frontend has no Supabase env at all. |

## 5. Infrastructure readiness

- **Deployment config**: no `vercel.json` needed; Next.js auto-detected.
  - backend: root `backend/`, install `pnpm install --frozen-lockfile`, build `pnpm build`, Node `26.x`.
  - frontend: root `frontend/`, install `npm ci`, build `npm run build`, Node `26.x`.
- **Package manager ambiguity resolved**: frontend previously had both
  `package-lock.json` (original) and an extra `pnpm-lock.yaml`; the pnpm
  lockfile was removed and `packageManager: npm@10.9.2` set. `npm ci` verified.
- **Node**: both `package.json` `engines.node = "26.x"` (Vercel maps `26.x` to
  the latest Node 26; Node 26.15.1 is current LTS).
- **Environment variables**: complete audit in `PRODUCTION_ENVIRONMENT.md`.
  New: `SESSION_COOKIE_SECURE` (optional), frontend `.env.example` added.
  (`KARSAVENA_ENABLE_DEV_SEED` was removed together with the `/dev/seed`
  route.)
- **Git**: working tree contains the restructured `backend/` + `frontend/`
  as uncommitted changes (356 changed entries). `git add -n .` shows only
  `.env.example` files (no secrets). **Not committed or pushed** — awaiting
  your instruction (Section E: no commit without instruction).

## 6. User experience

Verified via E2E against the real backend: auth flows, project CRUD, idea
versioning, references, studio, evaluation, evidence, blueprint, team,
assistant error path, theme, role preview, community demo, mobile nav,
language. Loading/empty/error states exist across modules (earlier
integration work). Responsive smoke + axe (WCAG 2.2 AA) pass for
mobile-390 / tablet-768 / desktop-1440 in light and dark.

## 7. Blockers (require owner action)

| # | Blocker | What is needed |
|---|---|---|
| 1 | **Supabase cloud authentication** | The Supabase CLI/MCP has no login. Owner must run `supabase login` (or authorize the MCP OAuth link) and then create the `karsavena` project (region `ap-southeast-1`, Postgres 17) and provide the project URL / publishable key / service-role key / DB password via a secret manager — not in chat. |
| 2 | **Vercel authentication** | No Vercel CLI login/token. Owner must authorize Vercel (OAuth link or `vercel login`), then create two projects (`karsavena-backend` root `backend/`, `karsavena-frontend` root `frontend/`) connected to `azkaajadong-dotcom/KARSAVENA` `main`, with the env vars in `PRODUCTION_ENVIRONMENT.md`. |
| 3 | **Production database migration approval** | Explicit owner approval required before `supabase db push --linked` (40 migrations, additive, empty project — see `PRODUCTION_DATABASE_CHECKLIST.md` §7). |
| 4 | **GitHub commit/push** | The restructured tree is uncommitted. Owner instruction needed to commit to `main` (or a branch) so Vercel can build it. The remote `main` currently holds the old root layout (backend only). |
| 5 | **AI provider credentials** | `NEXROUTER_API_KEY`, model IDs and `NEXROUTER_PRICING` must be supplied by the owner to enable AI in production; otherwise AI routes return `502 AI_UNAVAILABLE` (handled honestly by the UI). |

## 8. Definition-of-done status

| Criterion | Status |
|---|---|
| 1. Supabase production project | ⛔ NOT COMPLETED — needs owner auth |
| 2. Production DB ready & migrated | ⛔ NOT COMPLETED — audit done, migration awaits approval |
| 3. GitHub repo connected | ⚠️ PARTIAL — GitHub CLI authenticated, remote exists, restructured tree uncommitted |
| 4. Vercel projects exist | ⛔ NOT COMPLETED — needs owner auth |
| 5. Env vars configured | ⛔ NOT COMPLETED — audit + checklist done (`PRODUCTION_ENVIRONMENT.md`) |
| 6. Preview deployment | ⛔ NOT COMPLETED — needs Vercel + GitHub push |
| 7. Production migration approved & applied | ⛔ NOT COMPLETED — approval gate |
| 8. Frontend production deployed | ⛔ NOT COMPLETED |
| 9. Backend production deployed | ⛔ NOT COMPLETED |
| 10. Auth working online | ⛔ NOT COMPLETED (verified locally only) |
| 11. Frontend↔backend communication online | ⛔ NOT COMPLETED (BFF verified locally) |
| 12. Core workflows online | ⛔ NOT COMPLETED (verified locally) |
| 13. AI integration connected | ⛔ NOT COMPLETED — needs provider key; error path verified |
| 14. Production smoke tests | ⛔ NOT COMPLETED — cannot run without a production URL |
| 15. Production URL reachable | ⛔ NOT COMPLETED |
| 16. No known critical security issue | ✅ for the codebase (HttpOnly cookies, IP forwarding, dev-seed gate, CSP, no secrets) — re-verify after cloud config |

## 9. Exact next steps once access is granted

1. Owner: `supabase login` → create project `karsavena` (region `ap-southeast-1`).
2. Owner: approve the migration plan in `PRODUCTION_DATABASE_CHECKLIST.md` §7.
3. Agent/owner: `cd backend && supabase link --project-ref <ref> && supabase db push --linked --dry-run` then `supabase db push --linked`.
4. Owner: authorize Vercel → create `karsavena-backend` (root `backend/`) with backend env vars; deploy; note the production URL.
5. Create `karsavena-frontend` (root `frontend/`) with `KARSAVENA_BACKEND_URL=<backend production URL>`; deploy.
6. Commit + push the restructured tree to `main` (owner instruction) so Vercel builds it.
7. Run preview checks, then production smoke tests (`POST_DEPLOYMENT_REPORT.md`).
