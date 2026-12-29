# KARSAVENA — Post-Deployment Report

Status: **NOT DEPLOYED YET** — no production URLs exist at the time of writing.
This report records the actual state; it must be updated after the owner
completes the cloud provisioning in `DEPLOYMENT.md`.

## Current status

| Item | Status |
|---|---|
| Frontend production URL | **Not available** (Vercel not authenticated / no project yet) |
| Backend production URL | **Not available** (Vercel not authenticated / no project yet) |
| Vercel project names | Not created — planned: `karsavena-backend` (root `backend/`), `karsavena-frontend` (root `frontend/`) |
| Supabase project status | **Not created** — Supabase CLI/MCP not authenticated; planned name `karsavena`, region `ap-southeast-1`, Postgres 17 |
| GitHub repository | `azkaajadong-dotcom/KARSAVENA` (public, default branch `main`). GitHub CLI authenticated as `azkaajadong-dotcom`. Restructured tree (`backend/`, `frontend/`) is **uncommitted** in the local working tree |
| Deployment branch | `main` (planned) |
| Database migration status | Local Supabase: 40/40 migrations applied, no schema drift, 34 tables with RLS enabled+forced. **Hosted production: not migrated — awaits explicit owner approval** |
| Authentication status | Verified locally (register/login/logout/session reload/protected route; cookies `HttpOnly; SameSite=Lax`). Not yet verified on a production URL |
| API availability | Verified locally through the BFF (`/api/backend/*`). No production URL yet |
| AI integration status | Not connected to a live provider (no `NEXROUTER_API_KEY`). Error path verified: AI routes return `502 AI_UNAVAILABLE`, UI shows the error without changing data |
| Smoke tests | Local: workflows 21/21 passed; smoke subset (desktop-1440 light) 2/2 passed after CSP change; full smoke (8/8) passed earlier in the integration phase. Production smoke: **not run** (no production URL) |
| Remaining issues | See below |
| Required manual actions | See below |

## Required manual actions (owner)

1. **Supabase**: `supabase login`; create project `karsavena` (region `ap-southeast-1`, Postgres 17); configure Auth (Site URL, redirect URLs, email provider, no anonymous sign-in); copy the project URL, publishable key and service-role key into a password manager (not chat).
2. **Approve production migrations** after reviewing `PRODUCTION_DATABASE_CHECKLIST.md` §7; then run `supabase db push --linked`.
3. **Vercel**: authorize Vercel (OAuth or `vercel login`); create `karsavena-backend` (root `backend/`) and `karsavena-frontend` (root `frontend/`) from `main`; add env vars from `PRODUCTION_ENVIRONMENT.md`; deploy backend first, then set `KARSAVENA_BACKEND_URL` on the frontend to the backend production URL and deploy.
4. **GitHub**: instruct the agent (or commit yourself) to commit and push the restructured `backend/` + `frontend/` tree to `main` — no force push, no history rewrite. Only `.env.example` files are included; no secrets.
5. **AI (optional)**: provide `NEXROUTER_API_KEY`, model IDs and `NEXROUTER_PRICING` to enable AI; otherwise AI stays in the honest "AI unavailable" error path.

## Remaining issues

- Production database has not been migrated (approval gate).
- No preview or production deployment exists yet (no Vercel access).
- Live NexRouter success paths are unverified (no provider credentials); backend integration tests cover them with a local mock provider.
- The two Vercel projects are planned but not created.

## How this report will be completed

After provisioning, record the actual verified values (only after fetching the
URLs): frontend production URL, backend production URL, Vercel project names,
Supabase project status, migration result, auth/API/AI status, smoke test
results, and any remaining issues.
