# KARSAVENA — Production Environment Variables

Audited 2026-12-29 against the actual source code (`process.env.*` usage,
`src/lib/env/*`, `src/app/api/backend/[...path]/route.ts`, `next.config.ts`).
No secret value is reproduced here.

The repository holds **two Vercel projects** from one Git repository:

| Vercel project | Root directory | Framework | Package manager | Node |
|---|---|---|---|---|
| `karsavena-backend` | `backend/` | Next.js 16 | pnpm 12 (`pnpm-lock.yaml`, `packageManager: pnpm@12.29.0`) | 26.x |
| `karsavena-frontend` | `frontend/` | Next.js 16 | npm 10 (`package-lock.json`, `packageManager: npm@10.9.2`) | 26.x |

`engines.node` is `26.x` in both `package.json` files (the version Vercel
maps to the latest Node 26 release). The backend additionally pins the exact
dev runtime `26.15.1` via `devEngines.runtime`.

---

## 1. Backend (`karsavena-backend`)

All variables below are **server-only**. None carries a `NEXT_PUBLIC_` prefix
except the two Supabase public values, which are safe in the browser by design
(but are never sent to *this* project's browser: the frontend never talks to
the backend's Supabase directly).

| Variable | Used by | Environment | Secret? | Notes |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `src/lib/env/public.ts`, `src/proxy.ts` | All (Production, Preview, Development) | No | Hosted Supabase project URL (`https://<ref>.supabase.co`). **Required.** |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `src/lib/env/public.ts`, `src/proxy.ts` | All | No | Supabase publishable/anon key (RLS-protected). **Required.** |
| `SUPABASE_SERVICE_ROLE_KEY` | `src/lib/env/server.ts`, `src/lib/supabase/admin.ts`, rate-limit HMAC fallback | Production, Preview (never `NEXT_PUBLIC_`) | **Yes** | Bypasses RLS. Required for AI usage logging, idempotency ledger and quota RPCs. **Never** expose to the browser. |
| `HTTP_RATE_LIMIT_PEPPER` | `src/lib/security/rate-limit.ts` | Production, Preview | **Yes** | HMAC key for rate-limit subject digests. Falls back to `SUPABASE_SERVICE_ROLE_KEY` when unset. Generate a long random value. |
| `NEXROUTER_API_KEY` | `src/lib/nexrouter/config.ts` | Production (Preview optional) | **Yes** | Provider key. Without it AI routes answer `502 AI_UNAVAILABLE` (handled by the UI). Used as account `"default"` when `NEXROUTER_ACCOUNTS` is unset. |
| `NEXROUTER_ACCOUNTS` | `src/lib/nexrouter/config.ts` | Optional | **Yes** | JSON array `[{"id":"primary","apiKey":"…","enabled":true}]`. Phase A records account identity only; failover is OFF. Authoritative when set (legacy key ignored for routing). IDs are opaque labels (never PII/secrets). Add third-party accounts only with explicit operator approval. |
| `NEXROUTER_BASE_URL` | `src/lib/env/server.ts` | All | No | Defaults to `https://api.nexrouter.ai/v1`. |
| `NEXROUTER_MODEL` | `src/lib/env/server.ts` | Optional | No | Single-model fallback when tiers are unset. |
| `NEXROUTER_MODEL_FAST` / `_BALANCED` / `_REASONING` | `src/lib/nexrouter/models.ts` | Production (needed for AI) | No | Tier model IDs chosen by the owner from the NexRouter dashboard. `_BALANCED` is used by every task by default. |
| `NEXROUTER_MODEL_ECONOMY` / `_STANDARD` | `src/lib/nexrouter/models.ts` | Optional | No | Legacy tier aliases (fast / balanced). |
| `NEXROUTER_MODEL_IDEA_ANALYSIS` | `models.ts` | Optional | No | Task-specific override. |
| `NEXROUTER_MODEL_PROBLEM_IDENTIFICATION` | `models.ts` | Optional | No | Task-specific override. |
| `NEXROUTER_MODEL_IDEA_DNA` | `models.ts` | Optional | No | Task-specific override. |
| `NEXROUTER_MODEL_REFERENCE_EXTRACTION` | `models.ts` | Optional | No | Task-specific override. |
| `NEXROUTER_MODEL_REFERENCE_DISCOVERY` | `models.ts` | Optional | No | Task-specific override. |
| `NEXROUTER_MODEL_ELEMENT_TRANSFORMATION` | `models.ts` | Optional | No | Task-specific override. |
| `NEXROUTER_MODEL_CONCEPT_GENERATION` | `models.ts` | Optional | No | Task-specific override. |
| `NEXROUTER_MODEL_CONCEPT_COMPARISON` | `models.ts` | Optional | No | Task-specific override. |
| `NEXROUTER_MODEL_BLUEPRINT_GENERATION` | `models.ts` | Optional | No | Task-specific override. |
| `NEXROUTER_MODEL_EVALUATION_SUGGESTION` | `models.ts` | Optional | No | Task-specific override. |
| `NEXROUTER_MODEL_ASSISTANT` | `models.ts` | Optional | No | Task-specific override. |
| `NEXROUTER_FALLBACK_MODEL` | `models.ts` | Optional | No | Used at most once per request on a retryable failure. |
| `NEXROUTER_MODEL_CAPABILITIES` | `src/lib/nexrouter/models.ts` | Production (if custom models) | No | JSON capability map. Unknown models use conservative defaults. |
| `NEXROUTER_PRICING` | `src/lib/nexrouter/pricing.ts` | Production (needed for AI) | No | JSON pricing table. **AI preflight refuses to call an unpriced model** (`AI_UNAVAILABLE`). |
| `NEXROUTER_TIMEOUT_MS` | `src/lib/env/server.ts` | Optional | No | Default 60000. |
| `NEXROUTER_MAX_RETRIES` | `src/lib/env/server.ts` | Optional | No | Default 2 (0–5). |
| `AI_REQUEST_DEADLINE_MS` | `server.ts` | Optional | No | Default 180000. |
| `AI_RESERVATION_MARGIN_SECONDS` | `server.ts` | Optional | No | Default 30. |
| `AI_IDEMPOTENCY_TTL_SECONDS` | `server.ts` | Optional | No | Default 86400. |
| `AI_BUDGET_USER_DAILY_USD` | `server.ts` | Optional | No | Default 5 (estimated cost). |
| `AI_BUDGET_PROJECT_DAILY_USD` | `server.ts` | Optional | No | Default 20. |
| `AI_QUOTA_USER_DAILY` | `server.ts` | Optional | No | Default 50. |
| `AI_QUOTA_PROJECT_DAILY` | `server.ts` | Optional | No | Default 200. |
| `AI_QUOTA_CONCURRENT` | `server.ts` | Optional | No | Default 2. |
| `AI_MAX_INPUT_CHARS` | `server.ts` | Optional | No | Default 60000. |
| `AI_MAX_OUTPUT_TOKENS_FAST` | `server.ts` | Optional | No | Default 512. |
| `AI_MAX_OUTPUT_TOKENS_BALANCED` | `server.ts` | Optional | No | Default 4096. |
| `AI_MAX_OUTPUT_TOKENS_REASONING` | `server.ts` | Optional | No | Default 4096. |
| `AI_CONTEXT_MAX_CHARS` | `server.ts` | Optional | No | Default 20000. |
| `HTTP_RATE_LIMIT_AUTH_ACCOUNT_MAX` | `server.ts` | Optional | No | Default 10. |
| `HTTP_RATE_LIMIT_AUTH_ACCOUNT_WINDOW_SECONDS` | `server.ts` | Optional | No | Default 900. |
| `HTTP_RATE_LIMIT_AUTH_IP_MAX` | `server.ts` | Optional | No | Default 300. |
| `HTTP_RATE_LIMIT_AUTH_IP_WINDOW_SECONDS` | `server.ts` | Optional | No | Default 900. |
| `HTTP_RATE_LIMIT_AI_MAX` | `server.ts` | Optional | No | Default 60. |
| `HTTP_RATE_LIMIT_AI_WINDOW_SECONDS` | `server.ts` | Optional | No | Default 60. |
| `KARSAVENA_SITE_URL` | `src/lib/auth/site-url.ts` | Production, Preview, Development | No — **server-only** | Public origin of the web app used to build emailed confirmation and password-reset links (e.g. `https://karsavena.my.id`). **Required in production** (the backend refuses to send links without it); defaults to `http://127.0.0.1:3000` outside production. Add `<origin>/auth/confirm` and `<origin>/reset-password` to the Supabase Auth redirect allow-list. |
| `SESSION_COOKIE_SECURE` | `src/lib/supabase/cookie-options.ts` | Optional (do **not** set in production) | No | Overrides the `Secure` flag. Default in production is `Secure` (true). Only set `false` for a local production build over plain `http://127.0.0.1`. |
| `NODE_ENV` | Next.js, cookie options, logger | Set by Vercel automatically | No | `production` on Vercel builds. |

**Test-only / build-only variables** (not needed on Vercel):

| Variable | Used by | Notes |
|---|---|---|
| `SUPABASE_URL` | `tests/integration/api-harness.ts` | Overrides local Supabase URL (default `http://127.0.0.1:54321`). |
| `SUPABASE_PUBLISHABLE_KEY` | `tests/integration/api-harness.ts` | Overrides test key. |
| `TEST_DATABASE_URL` | `tests/integration/*` | Direct Postgres URL for the **local** test database only. Never set on Vercel. |
| `KARSAVENA_REQUIRE_DB` | `vitest` integration tests | `1` fails instead of skipping when the DB is unavailable. |

---

## 2. Frontend (`karsavena-frontend`)

| Variable | Used by | Environment | Secret? | Notes |
|---|---|---|---|---|
| `NEXT_PUBLIC_CONTACT_EMAIL` | `src/components/marketing/info-pages.tsx` (Contact) | Production, Preview, Development | No (public) | Real, monitored support mailbox shown on `/contact`. When unset the page keeps an honest placeholder. |
| `KARSAVENA_BACKEND_URL` | `src/app/api/backend/[...path]/route.ts` | Production, Preview, Development | No — but **server-only** (no `NEXT_PUBLIC_`) | Base URL of the backend API, used only by the BFF proxy. **Production**: the backend Vercel project's production URL. **Preview**: a stable backend preview/staging URL — never the production database by accident. |
| `NODE_ENV` | Next.js / CSP (`next.config.ts` adds `'unsafe-eval'` only in development) | Set by Vercel | No | `production` on Vercel. |
| `E2E_BASE_URL` | `playwright.config.ts`, `e2e/fixtures.ts` | Local/CI only | No | Playwright target URL. |
| `E2E_VIEWPORTS`, `E2E_THEMES` | `e2e/smoke.spec.ts` | Local/CI only | No | Test matrix knobs. |

The frontend has **no** Supabase key, **no** AI provider key and **no**
service-role key. The browser talks only to the same-origin BFF
(`/api/backend/*`).

---

## 3. Vercel configuration checklist

For each project (Settings → Environment Variables):

- [ ] `karsavena-backend` — Production: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `HTTP_RATE_LIMIT_PEPPER`, `NEXROUTER_API_KEY`, `NEXROUTER_PRICING`, at least `NEXROUTER_MODEL_BALANCED` (or `NEXROUTER_MODEL`), optional `NEXROUTER_MODEL_CAPABILITIES`.
- [ ] `karsavena-backend` — Preview: point at a **separate** Supabase project (staging) or at minimum a separate branch database; never reuse Production secrets by accident. (Vercel Preview env variables are separate from Production.)
- [ ] `karsavena-backend` — `KARSAVENA_SITE_URL` = frontend production origin (e.g. `https://karsavena.my.id`); add `/auth/confirm` and `/reset-password` to the Supabase Auth redirect allow-list.
- [ ] `karsavena-backend` — `SESSION_COOKIE_SECURE` **unset** (defaults to Secure in production).
- [ ] `karsavena-frontend` — Production: `KARSAVENA_BACKEND_URL` = backend production URL.
- [ ] `karsavena-frontend` — Preview: `KARSAVENA_BACKEND_URL` = backend preview URL (or a dedicated staging backend). Do not point preview at the production backend if a separate backend preview exists.
- [ ] `karsavena-frontend` — no `/dev/seed` route exists; verify `GET /dev/seed` returns **404** after deploy.
- [ ] Node.js version: `26.x` (project setting; `engines.node` in `package.json` also enforces it).
- [ ] Root Directory: `backend` for the backend project, `frontend` for the frontend project.
- [ ] Install / Build:
  - backend: `pnpm install --frozen-lockfile` → `pnpm build`
  - frontend: `npm ci` → `npm run build`
- [ ] No secret value is committed to GitHub (`*.env*` ignored; only `*.env.example` files are tracked).

No environment variable value is written in this document or in the
repository.
