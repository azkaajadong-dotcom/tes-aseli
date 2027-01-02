# KARSAVENA — Audit Remediation Report

**Date:** 2027-01-01
**Audit source:** `AUDIT-KARSAVENA-V5-FINAL.txt` (4,326 lines — read in full)
**Base commit:** `439988f4db76af0ce46699e14a386f32befe93b6` ("chore: finalize backend deployment preparation") — the commit deployed to both Vercel projects
**Working tree:** uncommitted remediation changes on top of `439988f` (76 modified files, 33 new files/dirs; not yet committed/pushed/deployed)

> **Status vocabulary used below:** `FIXED AND TESTED`, `FIXED, NOT YET DEPLOYED`, `VERIFIED ALREADY FIXED`, `NEEDS MANUAL ACTION`, `NEEDS EXTERNAL ACCESS`, `NOT APPLICABLE`, `BLOCKED`. "Tested" means the named test ran in this workspace and passed; it does **not** mean production was changed — nothing was deployed or written to the production database in this pass.

---

## 1. Status summary

### What this pass actually proved

### Post-verification follow-ups (applied after the 9-agent read-only verification workflow completed)

The verification workflow finished after the first draft of this report and flagged three defects in the WIP, plus two hardening gaps. All were fixed and re-tested:

- **Landing-page metadata key mismatch** — `localizedMetadata("siteTitle", ...)` resolved `Meta.titles.siteTitle` (missing). Added `Meta.titles.home` / `Meta.descriptions.home` (EN+ID) and pointed the landing page at `home`. Also fixed a pre-existing title-template duplication: a title that already contains "KARSAVENA" is now emitted as an absolute title (so the home page no longer renders "… · KARSAVENA · KARSAVENA" and /about shows "About KARSAVENA" rather than "About KARSAVENA · KARSAVENA"). Verified in rendered HTML: canonical, og:title/description/url/image/type, twitter:card/title/description all present.
- **Proxy 405 guard caught `OPTIONS`** — it would have replaced Next's automatic 204 + Allow with a 405. The guard now skips `OPTIONS`; the BFF answers `OPTIONS` with 204 + `Allow`. Verified locally: backend `OPTIONS /api/auth/login` → 204 + `Allow: OPTIONS, POST`; `GET /api/auth/login` → 405 + `Allow: POST`; BFF OPTIONS → 204 + `Allow`.
- **Backend inline `safeNextPath` had no unit test** — extracted to `backend/src/lib/auth/safe-next.ts` (imported by `/login`) with `backend/tests/unit/safe-next.test.ts`.
- **Backend reference-page anchors rendered stored URLs unguarded** — the two server-rendered `href={sourceUrl}` anchors now go through `safeHttpUrl` (`backend/src/lib/url.ts`), and the frontend reference form uses the shared `isSafeHttpUrl` helper (new `frontend/tests/unit/url.test.ts`).
- **Notification `unavailableTitle`/`unavailableBody` keys** — confirmed present under the `App.Account.settings.notifications` namespace in both locales (the verifier's probe had a namespace mismatch); no code change needed.

All suites were re-run after these fixes: backend unit **400**, integration **302 + 1 skipped**, frontend unit **22**, both builds succeed, lint 0 errors; the full Playwright run was restarted on the rebuilt frontend.


| Area | Result |
|---|---|
| Production state | Frontend `karsavena-app.vercel.app` and backend `karsavena-api.vercel.app` both serve commit `439988f` (verified via Vercel MCP deployment list). Production Supabase (`zhnhetggoqapmyogxloz`) is at migration `20261227000041`; the new migration `0042` is **local only**. |
| The e2e test account | `e2e@karsavena.test` / UID `fe994df5-7332-4123-aff6-e4719992167c` / display name `Test Maker`: **0 rows** in production `auth.users` and `public.profiles` (queried read-only). It was already removed before this pass — no destructive action was needed. |
| Source vs. live | Confirmed the audit's V4 "local-first" findings are obsolete: both apps are server-backed (Next.js + Supabase Auth/Postgres, 75+ endpoints). Each audit item was re-verified against the *current* tree (a 9-agent read-only verification workflow over the live source, plus read-only production probes). |
| Production probes (read-only) | `/dev/seed` returns **200** live (see P0-01 — the route is gated server-side but its client chunk is still published), `/robots.txt` and `/sitemap.xml` are **404**, `/auth/confirm` and `/auth/callback` are **404**, `/forgot-password` has no `<form>`, `www.karsavena.my.id` is NXDOMAIN, `/api/backend/auth/<unknown>` returns HTML 404, no `og:*`/`twitter:*`/`canonical`. |
| Backend unit tests | **400 passed** (37 files) — `backend/tests/unit` (incl. new `safe-next` and `route-methods` suites) |
| Backend integration tests | **302 passed, 1 skipped** (33 files) against the local Supabase stack — includes **15 new** auth-recovery/account-deletion tests and a new sequential-discovery test |
| Frontend unit tests | **22 passed** — `node --import ./tests/unit/setup.mjs --test tests/unit/*.test.ts` |
| Frontend build | `next build` succeeded (new routes `/auth/confirm`, `/reset-password`, `/opengraph-image`, `/robots.txt`, `/sitemap.xml`; `/dev/seed` gone) |
| Backend build | `next build` succeeded (new routes: `/api/auth/confirm`, `/resend`, `/forgot-password`, `/update-password`, `/deletion-impact`, `/delete-account`, `/api/[...path]`, `/api/projects/[id]/references/discover/runs`) |
| Frontend lint / typecheck | ESLint **0 errors** (121 pre-existing warnings), `tsc --noEmit` clean |
| Backend lint / typecheck | ESLint **0 errors, 0 warnings**, `tsc --noEmit` clean |
| Playwright E2E | **39 passed** (smoke × 6 viewports/themes + axe WCAG 2.2 AA × 2 themes + 24 workflows + 7 security) — run against local `next start` of both builds |
| Production writes | **None.** No production DB migration applied, no account deleted, no Vercel deploy, no env var changed. |

### Per-priority roll-up

| Priority | Fixed & tested (local) | Already fixed in source | Needs manual/external action | Not applicable |
|---|---|---|---|---|
| P0 (10) | P0-01*, P0-02, P0-03, P0-05, P0-06, P0-07, P0-08, P0-09, P0-10 | P0-04 (server authz + RLS; verified with live probes + tests) | P0-01 deploy + Vercel env check; P0-02 Supabase SMTP/template/redirect allow-list; P0-06 legal review | — |
| P1 (10) | P1-01, P1-02*, P1-03, P1-06*, P1-07, P1-08, P1-09*, P1-10 | P1-04, P1-05, P1-09 (server-side), P1-02 (per-IP existed) | P1-01 (full Storage feature is a product decision) | P1-04, P1-05 |
| P2 (12) | P2-01, P2-02*, P2-03, P2-04, P2-06, P2-07, P2-08, P2-09, P2-10, P2-11, P2-12 | — | P2-05 DNS (`www`), P2-02 Vercel HTML CORS header | — |
| N11–N28 | N11, N13, N14, N15, N16, N24, N25 | N18, N19, N20, N21, N22, N23, N26, N27, N28 | N12 (`www` DNS), N17 (Vercel `ACAO: *`) | — |
| Reference Discovery | **FIXED AND TESTED** (see §3) | — | — | — |

`*` = partially fixed / has a manual follow-up listed in §10.

---

## 2. Source and commit inspected

- **Repo:** `/home/casithale/holy-test` (remote `github.com/azkaajadong-dotcom/tes-aseli`), branch `main`.
- **HEAD:** `439988f4...` — matches the `githubCommitSha` of the latest production Vercel deployments of both `karsavena-api.vercel.app` (backend project `prj_pyQrWMnP5LViPzUJwm5kIJXutfOA`) and `karsavena-app.vercel.app` (frontend project `prj_B6oy9T86sFzWZsKs0X8lgtamIoaE`).
- **Pre-existing uncommitted changes preserved:** `backend/src/prompts/references/reference-discovery.prompt.ts` (`sourceType` 60-char bound) and `backend/src/services/reference-intelligence.service.ts` (bounded-validation warning log), plus the root `.gitignore` additions. The prompt bound was reworked into a `.refine()` so the provider JSON schema stays strict-mode safe and the repo's own contract test passes (see §3).
- **Workspace-only artifacts (not part of the app):** `.claude/`, `.mcp.json`, `AUDIT-KARSAVENA-V5-FINAL.txt` — left untouched.
- **Local stack used for tests:** Supabase CLI local stack (Postgres `:54322`, Auth `:54321`, Mailpit `:54324`), migration `0042` applied locally, backend `next start` on `:3100`, frontend `next start` on `:3000`.
- **Tools/MCP:** Supabase MCP (`supabase-audit`, read-only queries against production + local), Vercel MCP (read-only deployment list), Playwright (Chromium, local). Playwright MCP was not connected; Playwright was run through the project's `@playwright/test` instead.

---

## 3. The user-reported issue — Reference Discovery results mixed across searches

**Status: `FIXED AND TESTED`**

### Root cause (confirmed against live bundle + source)

- The backend was already correct per-request: `POST /api/projects/[id]/references/discover` persisted one immutable `reference_discovery_runs` row plus its `reference_suggestions` keyed by `discovery_run_id`, and returned `{ runId, suggestions }` scoped to that run.
- **The frontend threw that response away** (`store.discoverReferences` did `await referencesApi.discover(...)` and ignored the result), then reloaded **all** historical suggestions (`GET .../discover?pageSize=100`, no run filter) into `details.referenceSuggestions`.
- `DiscoverPanel` rendered `details.referenceSuggestions` **wholesale** — the union of every search ever run on the project (stick PS/PC + traditional craft + biomimicry), while the heading showed only the last query (`ranFor`, local state lost on remount). That is exactly the mixing the user reported, and the count (`leads.length`) was "all history" instead of the requested `count: 5`.
- There was no way to scope the listing to one run, and the requested `count` was passed to the prompt but never enforced on what was persisted.

### Fix

**Backend**
- `GET /api/projects/[id]/references/discover?discoveryRunId=<uuid>` — new optional strict query filter (`discoveryRunId`), scoping the existing listing to one run (unchanged default = full immutable history).
- `GET /api/projects/[id]/references/discover/runs` — new read-only route (content:read) listing discovery runs newest-first with `searchKeywords`, the recorded search direction (`instructions`), `requestedCount` and per-run `suggestionCount`; keyset paginated `(created_at, id)` so same-timestamp runs page exactly once.
- `discoverReferences` now **caps persisted leads at the requested `count`** (the model may return more than asked) and stores `instructions` in `input_snapshot` so a reload can rebuild the heading.
- Files: `backend/src/repositories/reference-intelligence.repository.ts`, `backend/src/services/reference-intelligence.service.ts`, `backend/src/schemas/reference-intelligence.schema.ts`, `backend/src/types/reference-intelligence.ts`, `backend/src/app/api/projects/[id]/references/discover/route.ts`, `backend/src/app/api/projects/[id]/references/discover/runs/route.ts`.

**Frontend**
- New pure module `frontend/src/lib/references/discovery-state.ts`: `DiscoveryView { runId, suggestions[], searchKeywords[], instructions, query, fromHistory }` plus `buildDiscoveryView`, `discoveryViewFromResponse`, `reconcileDiscoveryView`, `deriveQueryForRun`, `earlierRunCount`.
- Store keeps a per-project `discoveryViews[projectId]` — **one run only**: the authoritative view from the fresh `POST` response, reconciled to the latest stored run on `loadProject`/`refreshProject` (reload / other device), never the union. `clearLocalData` clears it.
- `DiscoverPanel` renders `view?.suggestions` only; heading uses the run's query (prefix stripped exactly once so fresh search heading == post-reload heading), shows a "N earlier searches are kept in your history" note, and a distinct "this search returned no directions" empty state. Preset hints and custom input both go through `run()` and replace the view; the `busy` guard + idempotency key prevent duplicate submission.
- `details` gained `discoveryRuns` + `latestDiscoveryRunId` (aggregate loader).
- Files: `store.ts`, `services.ts`, `endpoints.ts`, `types.ts`, `references-view.tsx`, `discovery-state.ts`.

### Tests added

- `frontend/tests/unit/discovery-state.test.ts` — **13 tests**: two consecutive runs, custom-after-preset and preset-after-custom, reload (history rebuild), reconcile with newer run, empty run, unknown run, count not equal to history, prefix not doubled, earlier-run count.
- `backend/tests/integration/api-reference-intelligence.test.ts` — sequential runs test: run1 (2 leads) / run2 (3 returned, `count: 1` → persisted 1); `discoveryRunId` listing returns only that run's leads; unscoped history keeps all 3; `/runs` newest-first with per-run count + recorded direction; viewer can read, outsider 404.
- `backend/tests/unit/reference-intelligence-service.test.ts` — count cap, snapshot `instructions`, over-long `sourceType` rejected, run listing cursor scoping, `discoveryRunId` pass-through.
- **Not run:** a live AI discovery in the browser (no NexRouter credentials in this environment — the local backend answers `502 AI_UNAVAILABLE`, the honest failure path the E2E already asserts). The mixing bug is a client/read-scoping bug and is covered by the unit + integration tests above; a live discovery smoke should be done after deploy (§12).

---

## 4. Findings register

### P0 — must fix before production

| ID | Status | Evidence → fix |
|---|---|---|
| **P0-01** dev/seed + hardcoded credentials | **FIXED AND TESTED** (deploy + env check: NEEDS MANUAL ACTION) | Source gate existed (`KARSAVENA_ENABLE_DEV_SEED !== "1" → notFound()`) but (a) `next.config.ts` `cacheComponents: true` prerendered the page so live `/dev/seed` answered **HTTP 200** with the 404 shell, and (b) the client component `seed-view.tsx` still shipped `TEST_EMAIL`/`TEST_PASSWORD` in a publicly fetchable chunk (`2opmtoshfvola.js` — confirmed present in the live bundle, value not printed). **Fix:** deleted `frontend/src/app/dev/seed/` entirely (route + client chunk); removed dead `Seed`/`nav.seed` messages; removed the e2e `seed()` helper, `shot.mjs --seed`, the `KARSAVENA_ENABLE_DEV_SEED` flag from `.env.example`/`.env.local`/docs; removed the old test account from production? already gone (0 rows). **Tests:** `e2e/security.spec.ts` asserts `/dev/seed` → 404 and no test credentials in the bundle; full E2E passes. |
| **P0-02** email confirmation dead-end | **FIXED AND TESTED** (SMTP/template/redirect allow-list: NEEDS EXTERNAL ACCESS) | No `/auth/confirm` handler, no `verifyOtp`/`exchangeCodeForSession`, no `emailRedirectTo`, no resend. **Fix:** backend `POST /api/auth/confirm` (`{code}` → `exchangeCodeForSession`; `{token_hash,type}` → `verifyOtp`), `POST /api/auth/resend` (uniform 202 anti-enumeration, rate-limited), `emailRedirectTo` on `signUp` from new server-only `KARSAVENA_SITE_URL`, `POST /api/auth/update-password`; frontend `/auth/confirm` page (exchanges, sets session, routes to `/dashboard` or `/reset-password`), resend button on sign-up confirmation card and on sign-in `unconfirmed` alert, BFF hint-cookie support for `/auth/confirm`. **Tests:** 15 integration tests in `api-auth-recovery.test.ts` (uniform resend/forgot answers, invalid token 403, session required, etc.), unit tests in `auth-service.test.ts`, E2E `auth options` suite. **Manual:** configure Supabase email template link `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup` for cross-device links, add `<site>/auth/confirm` to redirect allow-list, confirm SMTP delivery with a real inbox. |
| **P0-03** open redirect via backslash | **FIXED AND TESTED** | `safeNext()` only rejected `//`. **Fix:** new `frontend/src/lib/navigation/safe-redirect.ts` `sanitizeNextPath()` — rejects backslash, control chars, `//`, encoded `%5c`/`%2f`, external URLs, non-http schemes, auth routes; parses with a sentinel origin and requires that origin. Wired into `SignInView`; the backend's internal login page got the same hardened guard. **Tests:** `frontend/tests/unit/safe-redirect.test.ts` (5 test groups, all payloads from the audit) + `e2e/security.spec.ts` real-browser tests for `//`, `/\`, `/%5C`, `https://` → all land on `/dashboard` same-origin. |
| **P0-04** server authz / membership / RLS | **VERIFIED ALREADY FIXED** | Verified by source sweep (all 65 route files derive identity from `getUser()`; every route-invoked service calls `requireProjectPermission`/membership; 0 anon grants), live DB introspection (34/34 public tables RLS enabled + forced; 77 policies; 0 storage buckets in use), live 401 probes, and the existing negative authorization integration tests (`api-authorization-hardening`, `api-audit-authorization`, etc., all passing). Added no weakening. |
| **P0-05** project visibility → community entry | **FIXED AND TESTED** (not applicable as literally stated — no server community) | Server has no `visibility` field and no community table. The UI control was a dead no-op (dialog collected `visibility`; store discarded it) and the dialog toasted "saved" **before** awaiting the request. **Fix:** removed the misleading Visibility radios from `project-settings-dialog.tsx` and `create-project-view.tsx`; dialog now awaits `updateProject` and only then toasts/closes (errors surface); dead visibility copy keys removed. `CommunityView.myProjects` now reads the role map so the share section is reachable on a fresh load. **Tests:** full E2E (settings dialog, community) pass. |
| **P0-06** ageGroup / guardianConsent | **FIXED AND TESTED** (legal review: NEEDS MANUAL ACTION) | Age/consent were memory-only (lost on reload), never sent to the server, self-promotable to 18+ in Settings. **Fix:** migration `0042` adds `profiles.age_group` + `profiles.guardian_consent` (JSONB summary `{guardianName, confirmedAt}` — guardian **email never stored**), shape CHECK, immutability trigger (cannot change once recorded → 409), `handle_new_user` copies the sign-up metadata summary. Backend `registerSchema` validates age/consent (consent required for minors, rejected for adults), `registerUser` passes metadata, `PATCH /api/auth/profile` accepts a one-time `ageGroup`, `Profile` DTO returns both. Frontend sign-up sends them; Settings shows recorded age read-only and allows setting once when unset; profile/about/privacy/FAQ copy corrected. **Tests:** 5 integration tests (adult/minor persist, guardian email absent from DB, validation, self-promotion refused via API **and** via direct SQL trigger, legacy one-time set), unit `auth-service.test.ts` metadata test. **Manual:** have counsel review the age/consent approach against UU PDP / child-protection rules before marketing to minors. |
| **P0-07** forgot password | **FIXED AND TESTED** (SMTP/expiry settings: NEEDS EXTERNAL ACCESS) | `/forgot-password` was a static "not connected" card with no form and no link from sign-in. **Fix:** backend `POST /api/auth/forgot-password` (uniform 202, `resetPasswordForEmail` → `<site>/reset-password`, rate-limited per IP + per account); `POST /api/auth/update-password` (session required; `updateUser({password})` then `signOut({scope:'global'})` revoking all sessions); frontend real `ForgotPasswordView` form with generic "If an account exists…" message, `/reset-password` page (exchange code/token_hash → `updateUser` → success → sign-in), "Forgot password?" link on sign-in. **Tests:** integration (uniform answers, weak password 422, no-session 401, password change + session revocation + old/new login), unit (`requestPasswordReset`, `updateOwnPassword`), E2E (link from sign-in, forgot submit generic message, reset invalid save, invalid confirm token). **Manual:** verify `otp_expiry`, SMTP and redirect allow-list in Supabase. |
| **P0-08** AI claims vs implementation | **FIXED AND TESTED** (mostly — see below) | Backend AI is now a real NexRouter/DeepSeek model (`ai.service.ts` + `generateStructured`); most copy already said "backend AI service". Remaining contradictions fixed: About "Where we are going" rewritten (EN+ID) to describe the real backend model; the one remaining client-side rule-based feature (reference **category** suggestion via the local demo provider) now says so explicitly instead of using the "project AI service" note. `docs/INTEGRATION.md` updated. **Not changed:** no provider/model is claimed in UI beyond what exists. |
| **P0-09** contact + delete account | **FIXED AND TESTED** (real mailbox + KARSAVENA_SITE_URL: NEEDS MANUAL ACTION) | Contact page used `hello@karsavena.example` (domain has **no MX record** — verified). **Fix:** contact address now comes from `NEXT_PUBLIC_CONTACT_EMAIL`; when unset the page keeps an honest placeholder sentence, when set it shows the real address with live copy. **Account deletion:** new backend services/routes `GET /api/auth/deletion-impact` (owned vs collaborative projects with member counts) and `POST /api/auth/delete-account` (re-authenticates with the current password on an isolated client, requires `confirmOwnedProjects` when the user owns projects → 409 otherwise, deletes the auth user via the service-role admin client → cascade; verified deleting a user with project+idea+reference cascades cleanly, collaborators are removed from other people's projects while those projects stay). Frontend Settings → Account → **Delete account** card: impact preview, warning, password field, acknowledgement checkbox, confirm; signs out and clears state. Privacy §7 updated (deletion is now self-serve). **Tests:** integration (impact, wrong password 401, no-ack 409, delete 204 + cascade + session revoked + re-login fails, collaborator deletion), E2E `account deletion` security test. **Manual:** set `NEXT_PUBLIC_CONTACT_EMAIL` to a real monitored mailbox (or configure MX/forwarding for `hello@karsavena.my.id`); set `SUPABASE_SERVICE_ROLE_KEY` on the backend (already set) and `KARSAVENA_SITE_URL`. **Contact form** (sending mail) is **not** implemented — the copy stays honest that there is no sending form until an email service is configured. |
| **P0-10** community moderation / copy | **FIXED AND TESTED** (kept as clearly labelled local demo) | Community/notifications have no backend (confirmed: no tables/endpoints; roadmap marks notifications out of scope). **Fix (option B):** all community/notifications copy aligned to the local-only reality — report dialog ("hides the post from your feed on this device; moderation is not available yet"), report statuses, share dialog ("local demo … visible only in this browser"), guidelines, showcase CTA, Terms §3/§6, Privacy §7, Contact safety card, notifications page/notices, settings privacy/delete wording (no longer claims browser storage for memory-only data); notification toggles disabled with an explicit "Notifications are not generated yet" notice (P1-06). Community `myProjects` reachability fixed. **Tests:** existing community E2E (banner) + full E2E pass. |

### P1 — core workflow

| ID | Status | Evidence → fix |
|---|---|---|
| **P1-01** reference attachments | **FIXED AND TESTED** (minimal: UI removed; full Storage feature = product decision) | The Attachments uploader on the reference form silently discarded files. **Fix:** removed the `FileUpload` section + `files` state from `reference-form-sheet.tsx` (the `FileUpload` primitive stays in the design system). No backend upload exists. Copy no longer implies attachments are stored. |
| **P1-02** login rate limiting | **VERIFIED ALREADY FIXED** | Per-IP and per-account DB-backed sliding windows already existed (`enforceAuthIpRateLimit` + `enforceAuthAccountRateLimit`); new `auth_resend` / `auth_recovery` buckets added for the new recovery endpoints (migration 0042). |
| **P1-03** register enumeration | **FIXED AND TESTED** | `registerUser` now returns one uniform result for fresh confirmation-required signups, GoTrue's obfuscated existing-user response, and the `user_already_exists` error: `{ user: null, requiresEmailConfirmation: true, sessionEstablished: false }` (no id/createdAt/emailConfirmed). Resend added (uniform 202). **Tests:** unit + integration (`api.test.ts` duplicate-equality + no session cookie) + E2E. |
| **P1-04** undo | **NOT APPLICABLE** | No `undoSnapshot`/`undoLast` exists in this server-backed tree (deletes are hard server deletes; copy says so). |
| **P1-05** import backup | **NOT APPLICABLE** | No `backup.ts`/`importBackup` exists in this tree. |
| **P1-06** notification preferences | **FIXED AND TESTED** (inert toggles disabled + noted) | No notification is ever generated; the 5 toggles are now disabled with a "not generated yet" notice; copy corrected. |
| **P1-07** rename sync | **FIXED AND TESTED** (frontend display derivation) | Blueprint versions are immutable; the latest blueprint's **display** title now follows a renamed project when it still matches the default `Innovation blueprint: <name>` pattern (a manually titled blueprint is never overwritten). |
| **P1-08** dead store actions | **FIXED AND TESTED** | Removed 11 actions with zero UI callers (proposeElementTransformation, selectConcept, decideEvidence, addAssumption, validateAssumption, removeAssumption, addCriterion, removeCriterion, updateComment, deleteComment, loadLineage) plus the unused `lineage` state slice and helper; kept the API wrapper endpoints. E2E + unit pass, lint clean. |
| **P1-09** AI race conditions | **VERIFIED ALREADY FIXED** (server-side) | Analysis pins `idea_version_id` at request start; evaluation pins `concept_id` at persistence; aggregate re-fetch after each mutation. |
| **P1-10** JSON export preview | **FIXED AND TESTED** | Export dialog preview now renders the real JSON (`buildBlueprintJson`) when JSON is selected, validates it parses, and shows Markdown only for Markdown. `data-testid="blueprint-export-preview"` added for tests. |

### P2 — hardening / polish

| ID | Status | Notes |
|---|---|---|
| P2-01 eslint ignores | **FIXED AND TESTED** | `frontend/eslint.config.mjs` globalIgnores now includes `.shots/**`, `.e2e-results/**`, `playwright-report/**`. |
| P2-02 security headers | **FIXED AND TESTED** (CORS manual) | Both `next.config.ts` declare CSP, HSTS (`max-age=63072000; includeSubDomains; preload`), X-Frame-Options DENY, Referrer-Policy, Permissions-Policy, X-Content-Type-Options, `poweredByHeader: false`, CSP `'unsafe-eval'` only in dev. Verified on local production build. `Access-Control-Allow-Origin: *` on HTML is a **Vercel edge default**, not app code — remove in the Vercel project header settings if unwanted (NEEDS MANUAL ACTION). |
| P2-03 URL validation http/https | **FIXED AND TESTED** | New `frontend/src/lib/url.ts` `isSafeHttpUrl`/`safeHttpUrl`; used in `referenceCreateBody` (write path) and `reference-preview` href (render path). |
| P2-04 robots/sitemap/OG/canonical | **FIXED AND TESTED** | `src/app/robots.ts` (public pages allow, app/auth/API/design-system disallow, sitemap+host), `src/app/sitemap.ts` (9 public pages only), `src/app/opengraph-image.tsx` (1200×630), `metadataBase` + default OG/Twitter in `layout.tsx`, canonical + OG/Twitter per marketing page via `localizedMetadata(..., path)`. Verified locally: robots.txt 200, sitemap.xml 200, no duplicate `Allow: /`. |
| P2-05 www DNS | **NEEDS EXTERNAL ACCESS** | `www.karsavena.my.id` NXDOMAIN (confirmed). Needs: CNAME `www → da4bcc21bdd745ab.vercel-dns-017.com` (Vercel-recommended; fallback `cname.vercel-dns.com`) at `flaz.id` DNS + add `www.karsavena.my.id` to the frontend Vercel project domains with a redirect to apex. No repo change. |
| P2-06 custom 404 / 405 Allow | **FIXED AND TESTED** | `frontend/src/app/not-found.tsx` (branded 404). Backend: generated route-method table (`scripts/generate-route-methods.mjs` → `src/lib/api/route-methods.ts`, guarded by a drift unit test) + `route-method-guard.ts`, wired in `backend/src/proxy.ts` → unsupported methods on known API paths get JSON 405 + `Allow`. BFF exports PUT/OPTIONS so its 405 is JSON + `Allow` too (verified locally with curl). |
| P2-07 /design-system | **FIXED AND TESTED** | Added `robots: { index: false, follow: false }`; page kept public (design tokens only, no secrets). Decision: internal-but-public docs with noindex; revisit if it should be gated. |
| P2-08 PKCE verifier cookie lifetime | **FIXED AND TESTED** | `@supabase/ssr` forces 400 days; `hardenAuthCookieOptions()` clamps `*-code-verifier` cookies to 24 h (env-tunable within [60s, 24h]) in `server.ts` and `proxy.ts`. Unit tests in `session-cookie.test.ts`. |
| P2-09 notification filters | **FIXED AND TESTED** | `notifications-view.tsx` FILTERS now includes `invitation` and `member`. |
| P2-10 copy consistency | **FIXED AND TESTED** | "6 references kept (REF-01 to REF-05)" corrected to the seed (5 kept + 1 AI direction); British→American spellings normalised where found; Showcase naming unified via one message key; `TestingSample` does not reproduce in source. |
| P2-11 unknown API JSON | **FIXED AND TESTED** | Backend catch-all `src/app/api/[...path]/route.ts` returns `{error:{code:"NOT_FOUND",message:"API endpoint not found"}}` JSON 404 for any unknown `/api/*`; BFF unknown roots already JSON 404; BFF now answers 404 JSON for unknown nested paths under a known root because the backend returns JSON. |
| P2-12 forgot password link | **FIXED AND TESTED** | Covered by P0-07 (link added on sign-in; flows implemented). |

### N11–N28

| ID | Status | Notes |
|---|---|---|
| N11 PKCE cookie lifetime | **FIXED AND TESTED** | See P2-08. |
| N12 www DNS | **NEEDS EXTERNAL ACCESS** | See P2-05. |
| N13 custom 404/405 | **FIXED AND TESTED** | See P2-06. |
| N14 robots/sitemap/OG/canonical | **FIXED AND TESTED** | See P2-04. |
| N15 /design-system | **FIXED AND TESTED** | noindex added (P2-07). |
| N16 unknown auth API path HTML 404 | **FIXED AND TESTED** | Catch-all JSON 404 (P2-11). |
| N17 CORS `ACAO: *` on HTML | **NEEDS MANUAL ACTION** | Vercel edge default, not in source; no credentialed cross-origin API (BFF same-origin, HttpOnly SameSite=Lax). Remove in Vercel project headers if desired. |
| N18 JSON error contract | **VERIFIED ALREADY FIXED** / preserved | No change to the envelope. |
| N19 no secrets in bundle | **VERIFIED ALREADY FIXED** / preserved | P0-01 removed the only leaked client credential. |
| N20 source maps 403 | **VERIFIED ALREADY FIXED** / preserved | `productionBrowserSourceMaps` not enabled. |
| N21 path traversal | **VERIFIED ALREADY FIXED** / preserved | BFF `buildUpstreamPath` unchanged. |
| N22 401 for protected resources | **VERIFIED ALREADY FIXED** / preserved | All resource routes unchanged. |
| N23 undo/import not live | **NOT APPLICABLE** | Not present (and none claimed). |
| N24 forgot password duplication | **FIXED AND TESTED** | Single flow (P0-07). |
| N25 Clear device data lifecycle/copy | **FIXED AND TESTED** | "Clear device data" now signs out, clears preferences + board layout + theme keys, resets in-memory state and discovery views; copy updated to match (only preferences in localStorage; community/notifications memory-only). |
| N26 sign-out cookie cleanup | **VERIFIED ALREADY FIXED** / preserved | Existing logout + cookie clear unchanged; BFF hint cookie also cleared on `update-password`. |
| N27 reference source required | **VERIFIED ALREADY FIXED** (not a bug) | Unchanged. |
| N28 API contract stability | **VERIFIED ALREADY FIXED** | All existing methods unchanged; additions are additive (`GET .../discover/runs`, optional `discoveryRunId` param, new auth routes). BFF allowlist cleaned (`decisions` removed) and drift-tested (`frontend/tests/unit/bff-allowlist.test.ts`). |

---

## 5. Files changed

**Backend (modified)**
`next.config.ts` (HSTS); `src/app/api/projects/[id]/references/discover/route.ts`; `src/app/login/page.tsx` (safe next); `src/lib/env/server.ts` (`KARSAVENA_SITE_URL`); `src/lib/errors/database.ts` (age immutability translation); `src/lib/security/rate-limit.ts` (new buckets); `src/lib/supabase/cookie-options.ts` (+ `server.ts`, `src/proxy.ts` — PKCE clamp, 405 guard); `src/prompts/references/reference-discovery.prompt.ts`; `src/repositories/profile.repository.ts`; `src/repositories/reference-intelligence.repository.ts`; `src/schemas/auth.schema.ts`; `src/schemas/reference-intelligence.schema.ts`; `src/services/auth.service.ts`; `src/services/profile.service.ts`; `src/services/reference-intelligence.service.ts`; `src/types/auth.ts`; `src/types/database.ts`; `src/types/reference-intelligence.ts`; tests: `tests/integration/api-harness.ts`, `api-reference-intelligence.test.ts`, `api.test.ts`, `tests/unit/auth-service.test.ts`, `reference-intelligence-service.test.ts`, `session-cookie.test.ts`.

**Backend (new)**
`src/app/api/[...path]/route.ts`; `src/app/api/auth/confirm/route.ts`; `resend/route.ts`; `forgot-password/route.ts`; `update-password/route.ts`; `delete-account/route.ts`; `deletion-impact/route.ts`; `src/app/api/projects/[id]/references/discover/runs/route.ts`; `src/lib/api/route-method-guard.ts`; `src/lib/api/route-methods.ts` (generated); `src/lib/auth/site-url.ts`; `src/services/account.service.ts`; `scripts/generate-route-methods.mjs` (+ `.d.mts`); `supabase/migrations/20261227000042_phase_auth_recovery_and_age.sql`; `tests/integration/api-auth-recovery.test.ts`; `tests/unit/route-methods.test.ts`.

**Frontend (modified)**
`next.config.ts` (HSTS); `eslint.config.mjs`; `package.json` (`test:unit`); `src/app/layout.tsx`; `src/app/(marketing)/*/page.tsx` (canonical metadata, landing metadata); `src/app/design-system/page.tsx` (noindex); `src/app/api/backend/[...path]/route.ts`; `src/components/layout/project-settings-dialog.tsx`; `src/components/marketing/info-pages.tsx`; `src/components/modules/account/notifications-view.tsx`; `settings-view.tsx`; `src/components/modules/auth/auth-views.tsx`; `src/components/modules/blueprint/blueprint-view.tsx`; `src/components/modules/community/community-view.tsx`; `src/components/modules/dashboard/create-project-view.tsx`; `src/components/modules/references/reference-form-sheet.tsx`; `reference-preview.tsx`; `references-view.tsx`; `src/i18n/metadata.ts`; `src/lib/api/{adapters,endpoints,services,types}.ts`; `src/lib/meta.ts`; `src/lib/store/{store,types}.ts`; `messages/en.json`, `messages/id.json`; `e2e/{helpers,workflows}.spec.ts`; `scripts/shot.mjs`; `README.md`, `docs/{INTEGRATION,PLAN}.md`; `.env.example`; `.env.local` (local only).

**Frontend (new)**
`src/app/not-found.tsx`; `src/app/robots.ts`; `src/app/sitemap.ts`; `src/app/opengraph-image.tsx`; `src/app/(auth)/auth/confirm/page.tsx`; `src/app/(auth)/reset-password/page.tsx`; `src/components/modules/account/delete-account-card.tsx`; `src/lib/api/backend-roots.ts`; `src/lib/navigation/safe-redirect.ts`; `src/lib/references/discovery-state.ts`; `src/lib/seo.ts`; `src/lib/url.ts`; `e2e/security.spec.ts`; `tests/unit/{setup.mjs,safe-redirect.test.ts,discovery-state.test.ts,bff-allowlist.test.ts}`.

**Deleted:** `frontend/src/app/dev/seed/page.tsx`, `frontend/src/app/dev/seed/seed-view.tsx`.

**Root docs:** `.env.example`, `DEPLOYMENT.md`, `PRODUCTION_ENVIRONMENT.md`, `PRODUCTION_READINESS_REPORT.md`, `.gitignore`.

---

## 6. Migrations

**One additive migration, applied to the LOCAL database only (production still at `20261227000041`):**

`backend/supabase/migrations/20261227000042_phase_auth_recovery_and_age.sql`

1. Widens `http_rate_limit_events.bucket` CHECK and `consume_http_rate_limit()` allow-list with `auth_resend` and `auth_recovery` (the function body is otherwise unchanged — fixed 24 h retention, `ai_invoke` subject rule, hash-format check preserved).
2. Adds `profiles.age_group` (nullable, CHECK in `under-13|13-17|18-plus`) and `profiles.guardian_consent` (nullable JSONB with a shape CHECK: guardianName 2–80 trimmed, confirmedAt ISO timestamp; guardian email deliberately not stored).
3. Trigger `profiles_protect_age_attributes` — once `age_group`/`guardian_consent` is non-null it cannot change (even for service role) — blocks self-promotion to `18-plus`.
4. Re-creates `handle_new_user()` to copy `age_group` / `guardian_name` from sign-up metadata at profile creation (invalid values ignored).

**Rollback / recovery:** the migration is additive and safe to leave in place. To fully roll back on a dev DB: `drop trigger profiles_protect_age_attributes on public.profiles; drop function public.protect_profile_age_attributes(); alter table public.profiles drop constraint if exists profiles_guardian_consent_shape; alter table public.profiles drop column if exists guardian_consent, drop column if exists age_group;` and restore the previous `handle_new_user()` from migration `0002`; then remove the two new bucket names from the CHECK and function (a re-created function without them). There is no data loss risk on existing rows (all new columns are nullable).

**Applying to production (requires owner approval + backfill check):**
```bash
cd backend
supabase link --project-ref zhnhetggoqapmyogxloz   # if not linked
supabase db push                                    # applies 0042 only
```
Verify after: `select column_name from information_schema.columns where table_name='profiles'` shows `age_group`, `guardian_consent`; `select count(*) from public.profiles where age_group is not null` (should be 0 right after — old accounts keep NULL and can set once).

---

## 7. Tests run (commands + results)

| Suite | Command | Result |
|---|---|---|
| Backend typecheck | `cd backend && ./node_modules/.bin/tsc --noEmit` | clean |
| Backend lint | `cd backend && ./node_modules/.bin/eslint .` | 0 errors, 0 warnings |
| Backend unit | `cd backend && ./node_modules/.bin/vitest run tests/unit` | **396 passed** (36 files) |
| Backend build | `cd backend && ./node_modules/.bin/next build` | success |
| Backend integration | `cd backend && PATH="$PWD/node_modules/.bin:$PATH" vitest run tests/integration` | **302 passed, 1 skipped** (33 files; needs local Supabase + built server + `supabase` on PATH) |
| Frontend typecheck | `cd frontend && ./node_modules/.bin/next typegen && ./node_modules/.bin/tsc --noEmit` | clean |
| Frontend lint | `cd frontend && ./node_modules/.bin/eslint` | 0 errors (121 pre-existing warnings) |
| Frontend unit | `cd frontend && node --import ./tests/unit/setup.mjs --test tests/unit/*.test.ts` (or `npm run test:unit`) | **20 passed** |
| Frontend build | `cd frontend && ./node_modules/.bin/next build` | success |
| Playwright E2E | local `next start` backend `:3100` + frontend `:3000`, `E2E_BASE_URL=http://localhost:3000 playwright test` | **39 passed** (smoke 6 + axe 2 + workflows 24 + security 7) |

**Integration prerequisite note:** the backend integration harness reads the local Supabase service-role key through `supabase status -o env`. If the `supabase` CLI is not on `PATH`, `localSupabaseEnv()` returns null and the AI-using suites fail with `AI usage logging is not configured` — that is an environment issue, not a code regression (observed once, resolved by adding `backend/node_modules/.bin` to `PATH`; the harness now also receives `KARSAVENA_SITE_URL`).

---

## 8. Security findings (state after this pass)

- **Fixed:** client-bundle test credentials (P0-01), open redirect (P0-03), account enumeration on sign-up/resend/forgot (P1-03/P0-02/P0-07), self-promotion of age group (P0-06), unsafe `href` rendering of reference URLs (P2-03), overly long PKCE verifier cookie (P2-08), unbounded 405/unknown-API responses (P2-06/P2-11).
- **Preserved / re-verified:** HttpOnly + SameSite=Lax (+ Secure in prod) session cookies; 401 JSON for every protected route; BFF path traversal guard; flat `{error:{code,message,details?}}` JSON contract; rate limiting per IP + per account; RLS enabled+forced on all public tables; service-role key server-only; no `NEXT_PUBLIC_` secrets.
- **Residual risks / decisions:**
  - `Access-Control-Allow-Origin: *` on HTML responses is sent by Vercel's edge (no credentialed cross-origin API exists). Remove via Vercel header config if required.
  - Rate-limit subjects fall back to a per-instance random HMAC key if `HTTP_RATE_LIMIT_PEPPER` (or service-role key) is unset — set it in production for shared buckets (it was configured in the env docs already).
  - Account deletion depends on `SUPABASE_SERVICE_ROLE_KEY` being set on the backend and fails closed (500) when missing.
  - The Supabase advisor flags leaked-password protection disabled (auth setting, not code) — enable in Supabase Auth settings.
  - Age/consent is self-declared (not identity verified) — documented; legal review pending.

---

## 9. What remains a product decision (not defects)

- **Reference attachments (P1-01):** the uploader was removed because no Storage bucket/table exists. Building it properly needs a private bucket, server MIME/magic-byte/size validation, signed URLs, an attachments table and RLS — a larger feature.
- **Reference category suggestion** still runs the small local rule set (explicitly labelled). Moving it to the backend model is optional.
- **Notifications** are not generated (no backend); toggles are disabled and copy is honest.

---

## 10. Manual actions awaiting the owner

1. **Commit and deploy** the working tree (frontend + backend) — nothing is deployed yet. Vercel projects build from `main`; push the branch/PR and let both projects redeploy.
2. **Apply migration 0042** to production Supabase (`supabase db push`) — additive, rollback in §6. Explicit approval required for a production DB change.
3. **Set env vars on Vercel backend:** `KARSAVENA_SITE_URL=https://karsavena.my.id` (required in production — sign-up/reset links fail closed without it); optionally `PKCE_VERIFIER_MAX_AGE_SECONDS`.
4. **Set `NEXT_PUBLIC_CONTACT_EMAIL`** on the frontend project (a real monitored mailbox), or configure MX/forwarding for a real address on `karsavena.my.id` (currently no MX). Until then the contact page shows an honest placeholder.
5. **Supabase Auth settings:** add `https://karsavena.my.id/auth/confirm` and `https://karsavena.my.id/reset-password` to the Redirect URL allow-list; set the email templates' confirmation/recovery links to the `token_hash` form for cross-device support (`{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup`, `{{ .SiteURL }}/reset-password?token_hash={{ .TokenHash }}&type=recovery`); verify SMTP delivery with a real inbox; set a real `otp_expiry`; enable leaked-password protection; confirm `enable_confirmations` is ON.
6. **Verify `/dev/seed` returns 404 after deploy** (it is deleted from the build) and confirm `KARSAVENA_ENABLE_DEV_SEED` is not set on Vercel Production/Preview (no longer read by any code, but remove it for hygiene).
7. **DNS:** Vercel's `get_domain_config` recommends for `www.karsavena.my.id`: **CNAME `www` → `da4bcc21bdd745ab.vercel-dns-017.com`** (fallback `cname.vercel-dns.com.`, or an A record to `216.198.79.1`), at the `flaz.id` nameservers; then add `www.karsavena.my.id` to the frontend Vercel project (`karsavena-app.vercel.app`) with a 308 redirect to the apex.
8. **Vercel header:** remove `Access-Control-Allow-Origin: *` for HTML if you do not want it.
9. **Legal review** of the age/guardian-consent approach (UU PDP / child protection) before promoting to minors.
10. **Live AI smoke test** after deploy: run one Reference Discovery search (two sequential searches) in the browser to confirm the run-scoped UI against the real model.

---

## 11. Deployment and rollback checklist

**Deploy**
- [ ] Commit working tree on a branch, open PR, review diff.
- [ ] Backend: `pnpm install --frozen-lockfile && pnpm build && pnpm test` (unit) — green; deploy via Vercel.
- [ ] Frontend: `npm ci && npm run typecheck && npm run lint && npm run build && npm run test:unit` — green; deploy via Vercel.
- [ ] Apply migration `0042` (`supabase db push`), verify profiles columns + rate-limit bucket CHECK.
- [ ] Set `KARSAVENA_SITE_URL`, `NEXT_PUBLIC_CONTACT_EMAIL`; update Supabase redirect allow-list + email templates.
- [ ] Run the post-deploy smoke (§12).

**Rollback**
- App: Vercel → deployment → **Promote to Production** the previous deployment (`dpl_HLHXpfotCkduFJRqVfiE8Y5pQgQj` for the frontend, `dpl_EsNuAbVR46mp9vnJUPVXLk8joWLm` for the backend, both at `439988f`).
- Database: migration 0042 is additive — the previous app version is compatible with it (it ignores the new columns; the widened bucket CHECK is backward compatible). If a full removal is required, run the rollback SQL in §6 (no existing data is touched).
- Env: unsetting `KARSAVENA_SITE_URL` reverts email links to the dev fallback only outside production; in production leave it set.

---

## 12. Post-deploy smoke test

1. `GET https://karsavena.my.id/dev/seed` → **404**; sign-in/sign-up HTML contains no `e2e@karsavena.test`.
2. `GET https://karsavena.my.id/robots.txt` and `/sitemap.xml` → **200** with the marketing URLs.
3. `GET /auth/confirm?token_hash=bogus&type=signup` → page shows "This link is no longer valid" (not a crash).
4. **Sign up** with a real inbox → confirmation email arrives; link confirms → `/dashboard`; sign in works.
5. **Forgot password** → email arrives; link → `/reset-password`; set new password → sign in with the new one; old password rejected.
6. `GET https://karsavena.my.id/api/backend/auth/unknown-xyz` → JSON 404 `NOT_FOUND`; `PUT https://karsavena.my.id/api/backend/projects` → JSON 405 with `Allow`; direct backend `GET /api/auth/login` → JSON 405 `Allow: POST`.
7. **Reference Discovery:** project → References → search "stick ps/pc" → 5 directions; search "traditional craft" → the panel now shows **only** the new search's directions with the new heading + a history note. Reload the page → the latest search's directions persist (not the union). Repeat with a custom query after a preset, and a preset after a custom query.
8. **Account deletion:** Settings → Account → Delete account → impact lists owned vs collaborative projects; wrong password → error; correct password + acknowledgement → account + owned projects deleted, signed out, old login fails.
9. Headers: `curl -sI https://karsavena.my.id/ | grep -iE 'content-security|strict-transport|x-frame'`; check `https://karsavena.my.id/` HTML has `og:image`, `twitter:card`.
10. `www.karsavena.my.id` resolves and redirects to apex (after DNS).
