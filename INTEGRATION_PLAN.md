# KARSAVENA — Frontend ↔ Backend Integration Plan

Audited 2026-12-29 against the actual source of both repositories in this workspace.

- **Frontend:** `frontend/` — Next.js 16.5.3, React 19.3.1, Tailwind 4, Zustand+Immer (persisted to `localStorage["karsavena:v1"]`), next-intl, next-themes, React Flow, Recharts, Playwright. `src/lib/store/` + `src/lib/ai/demo-provider.ts` hold all data and the offline rule-based "demo" AI. No server calls exist anywhere in the app.
- **Backend:** `backend/` — Next.js 16.5.3, Supabase SSR Auth, PostgreSQL with RLS (40 migrations, `0001`–`0040`), Zod-4 route handlers under `src/app/api/`, services/repositories, centralized NexRouter AI service with idempotency, quotas and budgets. Backend typecheck, lint, 419 unit tests and production build pass; integration tests pass when the local Supabase stack is running (a local stack is running at `127.0.0.1:54321` / `54322`).

The backend is a complete API + business-logic layer with its own minimal internal UI. The frontend is a complete local-first UI. The job is to make the frontend a real client of the backend without discarding either.

---

## 1. Current frontend state

- Single Zustand store (`useAppStore`) persisted to `localStorage` under `karsavena:v1`; `session`, `users`, `projects` (one large aggregate per project), `community`, `notifications`, `preferences` are all local.
- Local session: `startLocalSession({name, ageGroup, guardianConsent})` mints a fake user id. No password, no server.
- Sample workspace ("Cool Cart") is created in-browser by `src/lib/store/seed.ts` and flagged `isSample`.
- `src/lib/ai/demo-provider.ts` is a deterministic rule-based generator implementing `AIProvider` (analyzeIdea, suggestReferences, classifyReference, extractElements, remix, whatIf, crossIndustry, evaluateConcept, draftBlueprintSection, assistant). Every AI surface is labelled "demo".
- Domain model (`src/lib/store/types.ts`): `Project` aggregate containing `idea`, `ideaVersions`, `analyses`, `references`, `elements`, `transformations`, `concepts`, `decisions`, `tests`, `evidence`, `evaluations`, `risks`, `outcomes`, `blueprint`, `activity`, `comments`, `members`, `invitations`. Every artifact has a human-readable `traceId` (`REF-01`, `C-02`, `DEC-03`).
- Derived data: `src/lib/store/derive.ts` (Evolution Track stages, review queue, gap detector, counts, lineage graph `buildLineage`, contribution map).
- Roles: owner/admin/editor/**researcher**/viewer with a capability matrix in `src/lib/store/permissions.ts`. A "view as role" UI preview (`viewAsRole`) exists.
- Pages: marketing + auth (`/sign-in`, `/sign-up`, `/forgot-password`), `/dashboard`, `/projects`, `/projects/new`, project workspace (`/projects/[projectId]/{idea,references,references/board,studio,studio/compare,lineage,evaluation,testing,blueprint,team}`), `/community`, `/profile`, `/notifications`, `/settings`, `/search`, `/studio|/discover|/lineage|/evaluation|/blueprint` module launchers, `/dev/seed` (test helper).
- E2E: `e2e/smoke.spec.ts` (all routes render, no overflow/console errors, axe), `e2e/workflows.spec.ts` (sign-up, project→idea→analysis, references→extract, studio remix, lineage, evaluation, testing, blueprint). `e2e/helpers.ts` seeds via `/dev/seed`.

## 2. Current backend state

Complete, contract-stable API (see `backend/docs/api.md`, 40 migrations). Response envelopes: `{data}`, `{data, meta:{page,pageSize,total,totalPages}}`, `{error:{code,message,details?}}`; every response `Cache-Control: private, no-store`. Statuses: 401 `UNAUTHENTICATED`, 403 `FORBIDDEN`, 404 `NOT_FOUND` (also non-member), 409 `CONFLICT`, 422 `VALIDATION_ERROR`, 429 `RATE_LIMITED` (+`Retry-After`, `details.retryAfterSeconds`), 502 `AI_UNAVAILABLE`/`AI_INVALID_OUTPUT`, 503 `AUTH_UNAVAILABLE`, 500 `INTERNAL_ERROR`.

Auth: Supabase SSR cookies, `POST /api/auth/register` (`email`, `password`, `displayName?`; strict), `POST /api/auth/login` (`email`,`password`), `POST /api/auth/logout` (204), `GET /api/auth/me` (`{user, profile}`), `PATCH /api/auth/profile` (`displayName?`, `avatarUrl?`). `proxy.ts` refreshes the session; cookies are `HttpOnly; SameSite=Lax` (Secure in production) via `sessionCookieOptions()` in `backend/src/lib/supabase/cookie-options.ts` (the app does not read the token from JS or localStorage). Rate limits: per-IP and per-account (hash only) on login/register, per-user on AI routes.

Data endpoints (all require session; RLS-enforced; non-member → 404):

| Area | Endpoints |
|---|---|
| Projects | `GET/POST /api/projects`; `GET/PATCH/DELETE /api/projects/[id]`; members `GET/POST /api/projects/[id]/members`, `PATCH/DELETE /api/projects/[id]/members/[userId]` (add by `userId` + role admin/editor/viewer) |
| Ideas | `GET/POST /api/projects/[id]/ideas`; `GET/PATCH/DELETE /api/ideas/[id]`; `GET /api/ideas/[id]/versions`, `GET /api/ideas/[id]/versions/[versionId]` (trigger-written, immutable) |
| AI analyses | `POST/GET /api/ideas/[id]/analysis`, `/problem-identification`, `/dna`; `POST/GET /api/analyses/[id]/reviews` (`accepted|rejected|revision_requested` + rationale) |
| References | `GET/POST /api/projects/[id]/references`; `GET/PATCH/DELETE /api/references/[id]`; `POST /api/references/[id]/decision` (`approve|reject`); `POST/GET /api/projects/[id]/references/discover` (leads only); `POST/GET /api/references/[id]/extractions` (grounded AI elements) |
| Elements | `GET /api/projects/[id]/elements` (`usableOnly`), `GET/POST /api/references/[id]/elements`, `GET/PATCH/DELETE /api/elements/[id]`, `POST/GET /api/elements/[id]/reviews`, `POST/GET /api/elements/[id]/transformations` |
| Concepts | `GET/POST /api/ideas/[id]/concepts`, `GET/PATCH/DELETE /api/concepts/[id]`, `POST /api/ideas/[id]/concepts/generate`, `GET/POST /api/concepts/[id]/branches`, `DELETE /api/concepts/[id]/branches/[branchId]`, `POST /api/projects/[id]/concepts/compare`, `POST/GET /api/concepts/[id]/decisions`, `POST /api/concepts/[id]/selection`, `POST/GET /api/concepts/[id]/reviews`, `POST/GET /api/concepts/[id]/evaluations/suggest`, `GET /api/projects/[id]/decisions` |
| Lineage | `GET /api/projects/[id]/lineage` (nodes+edges, `truncated`), `GET /api/projects/[id]/lineage/path?from&to` |
| Evaluation | criteria `GET/POST /api/projects/[id]/evaluation-criteria`, `PATCH/DELETE /api/evaluation-criteria/[id]`; evaluations `GET/POST /api/projects/[id]/evaluations`, `GET/PATCH/DELETE /api/evaluations/[id]`, `GET /api/projects/[id]/evaluations/compare?conceptIds=a,b`; evidence `GET/POST /api/projects/[id]/evidence`, `GET/PATCH/DELETE /api/evidence/[id]`, `POST /api/evidence/[id]/decision` (`verify|dispute|reset`); assumptions `GET/POST /api/projects/[id]/assumptions`, `PATCH/DELETE /api/assumptions/[id]`, `POST /api/assumptions/[id]/validation` (`unverified|supported|refuted|inconclusive` + rationale) |
| Blueprints | `GET/POST /api/projects/[id]/blueprints` (immutable snapshot per call, optional `includeNarrative` requires `Idempotency-Key`), `GET /api/blueprints/[id]` |
| Collaboration | `GET/POST /api/projects/[id]/comments`, `PATCH/DELETE /api/comments/[id]`, `GET /api/projects/[id]/activity`, `/contributors`, `/activity/summary` |
| Assistant | `POST/GET /api/projects/[id]/assistant` (Idempotency-Key required; validated citations, limitations, confidence) |

AI routes require `Idempotency-Key` (8–200 chars `[A-Za-z0-9._:-]`), enforce per-user/per-project quotas, per-user HTTP rate limit and estimated-cost budgets. AI origin content (`ai_suggestion` / `ai_prediction`) is never auto-approved: human approval endpoints exist for references (`decision`), concepts & elements (`reviews`), analyses (`analyses/[id]/reviews`), evidence (`decision`), assumptions (`validation`).

Database: 34 tables, RLS enabled+forced, `private.*` helpers, triggers for immutable ideas versions, decisions, lineage nodes/edges, activity logs, content approvals, server timestamps. Roles: `owner > admin > editor > viewer` only.

## 3. Feature → backend mapping

| Frontend feature | Backend capability | Status |
|---|---|---|
| Register / login / logout / session / profile (name) | `/api/auth/*` | Fully supported |
| Email/password reset, social login, email confirmation UI | none (confirm handled by HTTP 403 on login) | Not supported |
| Age group, guardian consent, bio, location, skills, interests, handle, discoverable | none (profiles: `display_name`, `avatar_url`) | Not supported (locally only, not sent) |
| Projects list/create/edit/archive/delete | `/api/projects*` | Fully supported (name/description/status; tint/kind/visibility derived; no visibility field) |
| Project members roles owner/admin/editor/viewer | `/api/projects/[id]/members*` | Supported; **Researcher role unsupported** (removed from frontend) |
| Email invitations | none — add member by `userId` | Not supported (UI replaced by add-by-user-id) |
| Idea fields rawIdea / problem / targetUsers | `ideas.raw_idea / problem_description / target_users` (+ required `title`) | Fully supported |
| Idea expectedOutcome / limitations | none | Not supported (kept out of server payload; marked in UI) |
| Idea immutable version history | `/api/ideas/[id]/versions` (trigger) | Fully supported (note/changeSummary not writable) |
| Idea analysis (AI) | `POST/GET /api/ideas/[id]/analysis` | Fully supported (different output shape) |
| Problem identification, Idea DNA | `/problem-identification`, `/dna` | Fully supported |
| Per-insight accept/dismiss | per-analysis review run (`analyses/[id]/reviews`) | Partial — review is per analysis run, not per insight |
| Reference CRUD + approval | `/references*`, `/references/[id]/decision` | Supported (title, sourceType, URL, author, publication, publishedAt, summary, relevanceExplanation) |
| Reference category/domain/tags/license(viewing/reuse/attribution)/notes/board position | none | Not supported (category↔`sourceType`; description↔`summary`; notes↔`relevanceExplanation`; license/tags/domain/board not persisted) |
| Smart Reference Discovery (AI leads) | `/projects/[id]/references/discover` | Fully supported (leads only, no invented sources) |
| Element extraction (AI, grounded) | `/references/[id]/extractions` | Fully supported (needs reference text or summary) |
| Extracted elements CRUD + approval | `/references/[id]/elements`, `/elements/[id]`, `/elements/[id]/reviews` | Fully supported |
| Transformation opportunities (AI) | `/elements/[id]/transformations` | Supported (runs are read-only; no concept created) |
| Manual transformations / remix engine / what-if / cross-industry (demo) | partial: `POST /ideas/[id]/concepts/generate` (AI alternatives) | Partial — generation via instructions; no stored transformation entity |
| Concept CRUD | `/ideas/[id]/concepts`, `/concepts/[id]` | Supported (title, description, differences, benefits, limitations, nextSteps, status, parentConceptId) |
| Concept attributes / votes / version history / branch names | none | Not supported (attributes derived from the four text columns; votes & history removed; branch name stored as `branchReason`) |
| Concept branching | `/concepts/[id]/branches`, `DELETE .../branches/[branchId]` | Fully supported |
| Concept comparison | `/projects/[id]/concepts/compare` | Supported (2–5 stored fields, `POST`) |
| Decisions (append-only) + selection | `/concepts/[id]/decisions`, `/concepts/[id]/selection`, `/projects/[id]/decisions` | Supported (outcomes: selected/rejected/needs_revision/alternative_chosen/null — frontend outcomes mapped) |
| Creative Lineage graph + path | `/projects/[id]/lineage`, `/lineage/path` | Fully supported (read-only; backend node/edge vocabulary) |
| Evaluations / criteria / evidence / assumptions | Phase 6 endpoints | Supported (classification vocabulary differs: `verified_fact|user_provided|assumption|ai_prediction`; qualitative assessments & numeric metric have no columns) |
| Testing plans (hypothesis, method, success criteria, participants, dates) | none | Not supported |
| Risk register | none | Not supported |
| AI evaluation suggestions | `/concepts/[id]/evaluations/suggest` | Fully supported (ai_prediction rows, immutable) |
| Blueprint (editable sections, versions, export) | `/projects/[id]/blueprints`, `/blueprints/[id]` | Partial — immutable snapshot versions + optional AI narrative; section editing not persisted; export is client-side |
| Comments | `/projects/[id]/comments`, `/comments/[id]` | Fully supported (threaded, author/mod target types) |
| Activity history, contributors | `/activity`, `/contributors`, `/activity/summary` | Fully supported (trigger-written) |
| Contextual AI assistant | `/projects/[id]/assistant` | Fully supported (citations, limitations, confidence, history) |
| Notifications inbox | none | Not supported (activity is the indicator surface) |
| Notification preferences | none | Not supported (local UI preference only) |
| Community feed / showcase / feedback / reports / saves | none | Not supported (kept as clearly-labelled local demo preview) |
| Cross-project search | none | Partial — client-side over loaded projects; no server search endpoint |
| File upload | none | Not supported |
| Account deletion / data export | none (profile update only) | Not supported |

## 4. Frontend → Backend type mapping (adapters in `frontend/src/lib/api/adapters.ts`)

- `UserProfile` ← `AuthUserView` + `Profile` (+ members list for other users: `{id, displayName, avatarUrl}`). `name`=`displayName`, `handle` derived from name/id (display only), `email` from auth user (self), `avatarTint`=`tintFor(id)`, unsupported fields default empty.
- `Project` ← `ProjectWithRole` + members + ideas + references + elements + concepts + decisions + evaluations + evidence + assumptions + criteria + blueprints + analyses + activity + comments. `title`=`name`, `summary`=`description ?? ""`, `archived`=`status==="archived"`, `isSample`=false, `visibility`=`members.length>1?"team":"private"`, `kind` likewise, `tint`=`tintFor(id)`.
- `IdeaFields` ← primary idea (`rawIdea`, `problem`=`problemDescription`, `targetUsers`). `expectedOutcome`/`limitations` are not sent.
- `IdeaVersion` ← `IdeaVersion` (`version`=`versionNumber`, `authorId`=`createdBy`, `note`=`changeSummary`).
- `Reference` ← `Reference`: `description`=`summary ?? ""`, `category` derived from `sourceType` (known category value) else `"other"`, `domain`="", `tags`=[], `source`={name:publication, url:sourceUrl, author, publishedAt}, `license`={viewing:"unknown",reuse:"unknown"} (never inferred), `origin` human/ai, `review` from `status` (approved→accepted, rejected→dismissed, suggested→proposed), `addedBy`=`createdBy`, `addedAt`=`createdAt`, `traceId`=`id`.
- `ExtractedElement` ← `ExtractedElement`: `name`=`label`, `kind` mapped from `elementType`, `description`=`content`, `review` from origin+approvedBy (+ latest review decision), `traceId`=`id`.
- `Concept` ← `Concept`: `summary`=`description`, `attributes` = rows for differences/benefits/limitations/nextSteps, `parentId`=`parentConceptId`, `branch` from branch record / `"main"`, `status` derived (selected/rejected/parked/proposed/exploring), `review` from origin+approvedBy(+reviews), `votes`=[], `version`=1, `history`=[].
- `Transformation` ← `element_transformation_runs` (read-only lineage summary) — not user-creatable; manual "combine" creates a concept only.
- `Decision` ← `Decision`: `subject`={type:"concept", id:conceptId} (or project when null), `outcome` mapped (`selected→selected`, `rejected→rejected`, `needs_revision→changed-direction`, `alternative_chosen→approved`, null→`parked`), `alternativeIds`=[], `evidenceIds`=[], `decidedBy`, `decidedAt`, `traceId`=`id`.
- `Evidence` ← `EvidenceRecord`: `basis` from `provenance`/`evidenceType` — `verificationStatus`/`provenance` never upgraded silently; mapping: `evidenceType==="measurement"`→measured, `user_test`→user-feedback, else basis from `provenance` text markers or `estimate`; `stance` mapped (`supports→supports`, `contradicts→challenges`, `mixed/unclear→neutral`), `conceptIds`=[conceptId]. `range`, `metric` and `quote` have no columns → shown as summary text only.
- `EvaluationEntry` ← `Evaluation`: `category` from `evaluationType` (`feasibility→feasibility`, `user_feedback→desirability`, `testing→viability`… see adapter), `assessment` qualitative derived from `validationOutcome`/`score`? **No**: assessment is only shown for human rows when derivable; AI `ai_prediction` rows are displayed as AI predictions, never as human assessments. `basis` from `dataClassification` (`verified_fact→measured`, `user_provided→user-feedback`? no — mapped explicitly, see adapter). Unsupported qualitative fields remain `not-assessed`.
- `Blueprint` ← latest `Blueprint` version: sections built from `content.snapshot` (deterministic facts) plus `content.narrative` when present; `versions` = all versions; `title`; editable sections not persisted.
- `Member` ← `ProjectMemberView`; `Invitation` unsupported.
- `ActivityEvent` ← `ActivityEntry` (`action`→verb, `metadata.title/label`→summary).
- `Comment` ← `Comment` (`targetType`→`EntityRef.type`).
- `LineageNode`/`LineageEdge` (frontend graph) ← backend `LineageNode`/`LineageEdge`: kind mapping `REFERENCE→source`, `EXTRACTED_ELEMENT→element`, `TRANSFORMATION→transformation`, `CONCEPT→concept`, `DECISION→decision`, `EVIDENCE→evidence`, `OUTCOME→outcome` (blueprint), `ANALYSIS→transformation`? — analyses/RAW_IDEA are shown as their own kinds or attached; edges mapped `EXTRACTED_FROM→extracted-from`, `TRANSFORMED_INTO→input-to/produced`, `DERIVED_FROM→remixed-from/branched-from`, `INSPIRED_BY→branched-from`, `SELECTED_AS→decided`, `VALIDATED_BY→about`, `CONTRIBUTED_TO→contributed`; `approvalStatus` → origin/status.
- `UserProfile.id`/`Project.id`/all ids: backend UUIDs only. Frontend `traceId` is populated with the real backend UUID (short display in `TraceId`), never a fabricated `REF-01` sequence.

## 5. Data-structure differences (key ones)

1. Frontend is one aggregate per project; backend is normalized per-entity endpoints — the frontend aggregate is rebuilt from the API on load and after each mutation (`refreshProject`).
2. Frontend `traceId` sequences do not exist backend — replaced by real UUIDs (displayed shortened).
3. Frontend roles include `researcher`; backend only owner/admin/editor/viewer — removed from frontend permissions/UI.
4. Frontend concept `attributes[]`, `votes`, `history`, `branch` name; backend has `differences/benefits/limitations/nextSteps`, `parentConceptId`, `concept_branches.branch_reason`.
5. Frontend `evidence.basis` (4 values) vs backend `data_classification` (4 values, different vocabulary) and `evidence_records.evidence_type/stance/provenance`.
6. Frontend test plans & risks have no backend tables.
7. Frontend `IdeaFields.expectedOutcome/limitations` absent backend.
8. Frontend reference license/category/tags/domain absent backend.
9. Frontend blueprint is an editable document with versions; backend blueprint is an immutable snapshot (plus optional AI narrative).
10. Frontend decisions have subject/alternatives/evidence refs; backend decisions attach to a concept only (note field + outcome).
11. Frontend `origin: "human"|"ai"` vs backend `human|ai_suggestion`; `review.status` maps to status/origin/approvedBy + append-only ledgers.
12. Frontend `member.userId` string ids vs backend UUIDs.
13. Frontend `Comment.resolved`, `Invitation`, `Notification`, `CommunityEntry`, `TestPlan`, `Risk`, `Outcome`, `Transformation` have no or partial backend backing.

## 6. Features not supported by the backend (must not be faked)

- Community feed/showcase/feedback/reports/saves → stays a **local demo preview** (sample content only), clearly labelled "not connected to the server — local demo".
- Notifications inbox → local activity-derived? No — keep local demo notifications for sample content only; explain server-side notifications are not available. Notification preference toggles stay device-only and are labelled as such.
- Email invitations → replaced with "Add member by user ID" (real backend).
- Researcher role → removed.
- Test plan management, Risk register → backend has no tables: UI keeps its forms but actions report "Not connected yet — no backend storage", no fake persistence. (Alternative: hide action buttons with a clear notice; no fake success.)
- File upload, social login, password recovery → clearly "Not available" (existing UI already says not connected for social; forgot password remains explanatory).
- Age group / guardian consent / extended profile → local-only, never sent; clearly labelled.
- Cross-project search → client-side over loaded projects only.

## 7. Security risks & controls

- Never expose `SUPABASE_SERVICE_ROLE_KEY` / `NEXROUTER_*` to the frontend. Frontend only talks to the BFF; BFF uses `KARSAVENA_BACKEND_URL` server-only.
- Session cookies are Supabase SSR cookies hardened to `HttpOnly; SameSite=Lax` (Secure in production); BFF forwards `Cookie` and re-emits `Set-Cookie` (preserving attributes) so they stay first-party. No auth token is stored in JS/localStorage by the app.
- No service-role Supabase access from the browser; no direct Supabase DB calls; RLS stays authoritative.
- Authorization is enforced by the backend; `viewAsRole` is only a UI preview. 403/404 handled per contract (404 non-member no-leak). Role never trusted from client state for access decisions.
- No `any`; strict Zod-validated request bodies; adapters only send fields the backend schema accepts (never `ownerId`, `createdBy`, `projectId` from route, approval actors, timestamps, provenance).
- Idempotency-Key per AI request, stable per user action (retry reuses the key; new action new key).
- Do not log secrets/credentials; BFF does not echo backend internals; error envelope message+details preserved.
- Destructive actions keep confirm dialogs; no destructive auto-mutations.

## 8. Integration architecture

```
Browser (Next.js frontend, same-origin)
   │  fetch /api/backend/<path>  (credentials: same-origin; Supabase SSR session cookie)
   ▼
Frontend BFF route handler  src/app/api/backend/[...path]/route.ts
   │  KARSAVENA_BACKEND_URL (server-only env) + path allowlist (GET/POST/PATCH/DELETE)
   │  forwards Cookie, Accept, Content-Type, Idempotency-Key, X-Forwarded-For
   │  returns upstream status/body + Set-Cookie / Retry-After / Cache-Control
   ▼
Backend Next.js API (Supabase SSR session verification, RLS, Zod, services)
   ▼
Supabase Postgres + Auth (local stack / hosted project)
```

- **Centralized client** `frontend/src/lib/api/client.ts`: bearer-free cookie fetch through `/api/backend`, typed `ApiError` (`status`, `code`, `message`, `details`), envelope parsing (`data`, `meta`), `apiFetch`, `postWithIdempotency`, `isUnauthorized`, status handling (401→session expired event, 403/404/409/422/429/503 messages preserved, 422 details flattened).
- **Endpoints module** `frontend/src/lib/api/endpoints.ts`: typed functions per endpoint and domain.
- **Adapters** `frontend/src/lib/api/adapters.ts`: backend DTO → frontend domain types (and request mappers), pure functions only.
- **Backend URL config**: `KARSAVENA_BACKEND_URL` in `frontend/.env.local` (default `http://127.0.0.1:3100` for local dev). Backend runs on `3100` (or any port); frontend on `3000`.
- **Auth flow**: `GET /api/backend/auth/me` on mount → session; login `POST /api/backend/auth/login`; register `POST /api/backend/auth/register` (handle `requiresEmailConfirmation`); logout `POST /api/backend/auth/logout`; profile `PATCH /api/backend/auth/profile`.
- **Server state**: `frontend/src/lib/server-state/` hooks (`useProjectData(projectId)` loads the aggregate, `useMutation` pattern) + store holds server-derived cache in memory (`projects`, `users`, `currentUser`, `session`) **never persisted**. `localStorage` keeps only UI preferences (sidebar, assistant panel toggle, theme handled by next-themes, locale cookie) — business data is removed from persistence. Old `karsavena:v1` data is left untouched (not auto-imported, not deleted).
- **Loading/error states**: the existing `WorkspaceSkeleton`, `ErrorState`, `EmptyState` components are reused for loading/error/empty per module.
- **Idempotency**: `newIdempotencyKey()` generated per user action and reused on retry of the same action; double-submit guarded by busy state.

## 9. Implementation order

1. **Foundation**: BFF route, API client, error envelope, env docs, auth client; remove local session; session bootstrap + route protection; sign-in/sign-up/logout/profile; UI prefs-only persistence; old-local-data safety.
2. **Projects**: list, create (project + primary idea), edit (`name`/`description`), archive/restore, delete; dashboard.
3. **Aggregate loader & adapters** for the workspace; map members/roles (owner/admin/editor/viewer); `refreshProject`.
4. **Idea Intelligence**: idea editor (rawIdea/problem/targetUsers), versions, AI analysis/problem-identification/DNA runs + review workflow.
5. **References**: CRUD, decision approve/reject, discovery leads, extraction, element CRUD/reviews, transformation opportunities.
6. **Studio**: concepts CRUD/list, AI generation, branches, compare, decisions, selection, reviews, evaluation suggestions.
7. **Creative Lineage**: backend graph maps into React Flow graph, path tracing, node inspector, comments.
8. **Evaluation & Testing**: criteria, evaluations, evidence (+decision), assumptions (+validation), AI suggestions, comparison; tests/risks marked not-connected.
9. **Blueprint**: immutable versions, snapshot sections, AI narrative generation, export.
10. **Team & Collaboration**: members add/role/remove by userId, comments, activity, contributors, activity summary.
11. **Assistant**: backend assistant with citations/limitations/history.
12. **Unsupported features**: community local demo, notifications local, search client-side, invitations removed/replaced, forgot password/social marked not supported, sample seeding gated to demo.
13. **E2E & QA**: update Playwright helpers/tests to the real backend (test account via seeded Supabase + API), run typecheck/lint/build/e2e, backend tests.
14. **Documentation & final report**: `INTEGRATION_PLAN.md`, `frontend/docs/INTEGRATION.md` (env + run instructions), final report.

## 10. Testing plan

- **Backend**: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `KARSAVENA_REQUIRE_DB=1 TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:db:required` (no destructive reset unless confirmed against the local test DB).
- **Frontend**: `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test:e2e` (Playwright Chromium) with the backend and BFF running.
- **E2E coverage** (adapt existing + add): registration + login + session persistence after reload + logout; project create/update/delete; idea save → version → AI analysis gated by availability; reference create → decision → element; concept create → AI generation (when AI configured) or graceful AI-unavailable state; lineage; evaluation/evidence; blueprint; collaboration; unauthorized redirect/403/404 handling; unsupported-feature notices; responsive layout, light/dark, empty/error states.
- **Manual API smoke** against local backend (`/api/auth/register`, login, project CRUD, etc.) with curl to verify envelope/cookie handling through the BFF.
- Live NexRouter calls cannot be verified without credentials: AI routes are exercised for error handling (preflight → 502 `AI_UNAVAILABLE`) and the UI shows the backend message; no fake AI results.

---

## 11. Implementation status (verified 2026-12-29)

### Done

- **BFF proxy** `frontend/src/app/api/backend/[...path]/route.ts`: allowlisted
  backend roots, forwards cookies and important headers, re-emits `Set-Cookie`
  and `Retry-After`, preserves status/body, `no-store`. A non-sensitive
  `karsavena-session-hint` cookie lets the client skip `/auth/me` when no
  session exists (removes the 401 console noise on public pages).
- **API layer**: `client.ts` (typed `ApiError`, envelope parsing, 422/429 detail
  preservation, `postWithIdempotency`), `endpoints.ts` (one typed function per
  endpoint), `services.ts` (aggregate loader), `adapters.ts` (DTO ↔ domain).
- **Store**: server data is an in-memory cache; `localStorage` keeps only UI
  preferences (`karsavena-preferences`), board layout and theme. Old
  `karsavena:v1` data is untouched. Session bootstrap verifies through
  `/api/backend/auth/me`; 401 → `/sign-in?next=…`.
- **All nine modules** wired to backend endpoints (projects, idea intelligence,
  references/elements, studio, lineage, evaluation/evidence/assumptions,
  blueprint, team/collaboration, assistant). AI calls send `Idempotency-Key`
  and keep results as proposals awaiting human review.
- **Roles**: owner/admin/editor/viewer only; Researcher removed.
- **Unsupported features** honestly labelled: community is a local demo with
  sample entries (restored via `createSampleCommunity`), notifications are
  device-local, email invitations replaced by add-by-user-id, test plans and
  risk register show "not connected", social sign-in removed from sign-in,
  password recovery states it is not connected, age/guardian data stays
  device-local.
- **Copy**: stale "local preview / offline demo assistant / no server" strings
  corrected in both `messages/en.json` and `messages/id.json` (privacy policy,
  terms, settings, team, lineage, studio, references, evaluation, assistant,
  footer, landing, legal).
- **Bug fixes found during E2E**: evidence form never submitted because the
  schema required `testId` with no default (fixed); blueprint view referenced
  a non-existent `App.Blueprint.bp.generate.*` i18n namespace (flattened to the
  existing `bp.*` keys); privacy list length mismatch after copy rewrite;
  landing showcase badges overflowed 2px at 768px (wrapped).
- **E2E**: rewritten for the backend-backed app — worker-scoped account via
  `e2e/fixtures.ts` + API registration (`e2e/helpers.ts`), project routes built
  from real backend UUIDs (`e2e/routes.ts`), `smoke.spec.ts` (per theme/viewport
  render + axe) and `workflows.spec.ts` (auth, project CRUD, idea version +
  AI-unavailable error, references, studio decision/branch, evaluation,
  evidence, blueprint + export, team add-by-user-id, assistant error, theme,
  role preview, community demo, mobile nav, language).
- **Docs**: `frontend/docs/INTEGRATION.md`, README updated.

### Verification results

- Backend: `pnpm typecheck` ✅, `pnpm lint` ✅, `pnpm test` → 419 passed / 201
  skipped (DB integration tests skipped without `KARSAVENA_REQUIRE_DB=1`).
- Frontend: `npm run typecheck` ✅, `npm run lint` → 0 errors (warnings only),
  `npm run build` ✅.
- Frontend E2E: `workflows.spec.ts` 19/19 passed; `smoke.spec.ts` per-viewport
  render + axe passed for desktop-1440 light and the split full run (see final
  report for the exact numbers).

### Not verified in this environment

- Live AI provider calls (no `NEXROUTER_API_KEY` configured): AI endpoints
  return `502 AI_UNAVAILABLE`, which the UI handles; success paths are covered
  by the backend's own integration tests with a mock provider.
- Backend DB integration tests (`pnpm test:db:required`) were not re-run in
  this session.
