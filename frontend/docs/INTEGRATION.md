# KARSAVENA — Frontend ↔ Backend Integration

This frontend is the primary KARSAVENA UI and is now connected to the KARSAVENA
backend API. The backend is the source of truth for authentication, projects,
ideas, references, elements, concepts, decisions, lineage, evaluations,
evidence, assumptions, blueprints, collaboration and AI results.

## Architecture

```
Browser (Next.js frontend, same origin)
   │  fetch /api/backend/<path>   (credentials: same-origin; Supabase SSR session cookie)
   ▼
Frontend BFF route handler        src/app/api/backend/[...path]/route.ts
   │  KARSAVENA_BACKEND_URL (server-only) + path allowlist (GET/POST/PATCH/DELETE)
   │  forwards Cookie, Accept, Content-Type, Idempotency-Key, X-Forwarded-For
   │  re-emits Set-Cookie, Retry-After, Cache-Control; preserves status + body
   ▼
Backend Next.js API (Supabase SSR session, RLS, Zod, services)
   ▼
Supabase Postgres + Auth
```

- **BFF proxy** (`src/app/api/backend/[...path]/route.ts`): only the backend API
  roots are reachable (auth, projects, ideas, analyses, references, elements,
  concepts, decisions, evaluations, evaluation-criteria, evidence, assumptions,
  blueprints, comments). No arbitrary URL is accepted. Cookies stay first-party.
- **API client** (`src/lib/api/client.ts`): `apiFetch`, `postWithIdempotency`,
  typed `ApiError` (status, code, message, details), envelope parsing
  (`{ data }`, `{ data, meta }`), 401 → unauthenticated event, 422/429 detail
  preservation.
- **Endpoints** (`src/lib/api/endpoints.ts`): one typed function per backend
  endpoint. **Domain services** (`src/lib/api/services.ts`) load the project
  aggregate. **Adapters** (`src/lib/api/adapters.ts`) map backend DTOs to the
  frontend domain types (and request bodies).
- **Store** (`src/lib/store/store.ts`): an in-memory cache of server data
  (never persisted). Every mutation calls the API then refreshes the project
  aggregate. `localStorage` keeps only non-sensitive UI preferences
  (`karsavena-preferences`), the reference board layout and the theme.
- **Auth** (`src/lib/store/hydrator.tsx`): verifies the session through
  `GET /api/backend/auth/me`. The BFF sets a non-sensitive
  `karsavena-session-hint` cookie while a session may exist so anonymous
  visitors do not trigger a 401 probe. Any 401 returns the user to `/sign-in`.
  Session cookies are the Supabase SSR cookies hardened by the backend to
  `HttpOnly; SameSite=Lax` (`Secure` in production); the app never reads the
  token from JavaScript or stores it in `localStorage`.

## Environment

`frontend/.env.local` (git-ignored):

| Variable | Purpose |
|---|---|
| `KARSAVENA_BACKEND_URL` | Server-only base URL of the backend API, e.g. `http://127.0.0.1:3100` for local development. Never exposed to the browser. |

The browser never receives Supabase service-role keys, the NexRouter API key
or any backend secret.

## Running locally

```bash
# 1. Supabase local stack (from the backend repo)
cd backend && supabase start

# 2. Backend (port 3100)
cd backend && pnpm install && pnpm dev --port 3100

# 3. Frontend (port 3000)
cd frontend && npm install && npm run dev -- --port 3000
```

Open `http://localhost:3000`. Sign up with an email and password (the backend
creates the Supabase user and session). The dev helper `/dev/seed` signs in a
dedicated test account (`e2e@karsavena.test`) and creates a starter project —
it is a test helper and is not linked from the product UI.

AI features require `NEXROUTER_API_KEY` and model configuration in the backend
environment (`backend/.env.local`, see `.env.example`). Without credentials the
AI endpoints answer `502 AI_UNAVAILABLE` and the UI shows the error without
changing project data.

## What is connected

| Area | Backend endpoints |
|---|---|
| Auth | `/api/auth/{register,login,logout,me,profile}` |
| Projects | `/api/projects`, `/api/projects/[id]`, members `/members` |
| Ideas | `/api/projects/[id]/ideas`, `/api/ideas/[id]`, `/versions` |
| AI analyses | `/api/ideas/[id]/{analysis,problem-identification,dna}`, `/api/analyses/[id]/reviews` |
| References | `/api/projects/[id]/references`, `/api/references/[id]`, `/decision`, `/references/discover`, `/references/[id]/extractions`, `/references/[id]/elements` |
| Elements | `/api/elements/[id]`, `/reviews`, `/transformations`, `/api/projects/[id]/elements` |
| Concepts | `/api/ideas/[id]/concepts`, `/concepts/generate`, `/api/concepts/[id]`, `/branches`, `/decisions`, `/selection`, `/reviews`, `/evaluations/suggest`, `/api/projects/[id]/concepts/compare` |
| Lineage | `/api/projects/[id]/lineage`, `/lineage/path` |
| Evaluation | criteria, evaluations (+`/compare`), evidence (+`/decision`), assumptions (+`/validation`) |
| Blueprints | `/api/projects/[id]/blueprints`, `/api/blueprints/[id]` |
| Collaboration | comments, activity, contributors, activity summary |
| Assistant | `/api/projects/[id]/assistant` (Idempotency-Key) |

AI requests send an `Idempotency-Key` generated per logical user action. Every
AI result stays a proposal and waits for a human review/approval endpoint.

## Local-only / not connected (honestly labelled in the UI)

- **Community** — a local demo preview with sample entries; nothing is posted
  to the server.
- **Notifications** — local device notifications only; notification
  preferences are device-local.
- **Invitations by email** — the backend adds an existing account by `userId`;
  the team UI does this and sends no email.
- **Researcher role** — not in the backend; removed from the frontend.
- **Social sign-in, password recovery** — not offered by the backend.
- **Test plans and risk register** — no backend storage; the UI shows
  "not connected" notices instead of faking persistence.
- **Cross-project search** — client-side over loaded projects only.
- **Age group / guardian consent / extended profile fields** — device-local
  only, never sent to the server.

## Testing

```bash
npm run typecheck
npm run lint
npm run build
npm run test:e2e          # Playwright against a running frontend + backend
```

E2E tests create accounts through the public API (`e2e/helpers.ts`), use
documentation-range `X-Forwarded-For` IPs to stay isolated from the per-IP auth
rate limit, and reuse one worker account (`e2e/fixtures.ts`). AI flows are
exercised for their error path (no provider credentials → 502 → honest UI
error) and never fabricate results.
