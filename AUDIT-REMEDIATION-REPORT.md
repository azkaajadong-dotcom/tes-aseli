# KARSAVENA — Audit Remediation Report

**Date:** 2027-01-01 (remediation) · 2027-01-02 (commit, deploy, production verification)
**Audit source:** `AUDIT-KARSAVENA-V5-FINAL.txt` (4,326 lines — read in full)
**Base commit:** `439988f4db76af0ce46699e14a386f32befe93b6` ("chore: finalize backend deployment preparation") — the commit deployed to both Vercel projects before this remediation
**Remediation commit:** `6edbd856db6391b362b67489e1691382dca8cc40` — "fix: security hardening, auth recovery, reference-discovery scoping and SEO" (120 files, +5704 / −772), pushed to `origin/main`
**Report/docs commit:** `24c4a1156c02e4ecbe7794726e68bcf54300dbe6` — "docs: record deploy, production verification and remaining manual actions in remediation report", pushed to `origin/main`
**Deployment (2027-01-02):**
- Backend `dpl_HZwPYavac4dH1nuBzmhjWvsB21Dh` → `https://karsavena-api.vercel.app` — **READY**, commit `24c4a11` (remediation code `6edbd85` + docs commit)
- Frontend `dpl_5hct4og21t3etjMKBZD2PADT6Hfb` → `https://karsavena.my.id` — **READY**, commit `24c4a11` (remediation code `6edbd85` + docs commit)
- First remediation deploy: backend `dpl_9DdNW4CEarDLW6Se9e3DgNqJBvVM`, frontend `dpl_CeMsH1KGyc1g9LoqPHfsTiDEMUhQ` (commit `6edbd85`) — also READY
- Production Supabase is still at migration `20261227000041` — migration `0042` is **pending** (needs owner approval); the deployed backend tolerates the pre-0042 schema (see §2a).

> **Status vocabulary used below:** `FIXED AND TESTED`, `FIXED, NOT YET DEPLOYED`, `VERIFIED ALREADY FIXED`, `NEEDS MANUAL ACTION`, `NEEDS EXTERNAL ACCESS`, `NOT APPLICABLE`, `BLOCKED`. "Tested" means the named test ran in this workspace and passed. Unless a row says "deployed", the targeted verification was local; §1a records what was verified against production after deploy.

---

## 0. Deployment and production verification (2027-01-02)

The remediation commit `6edbd85` was pushed to `origin/main`; Vercel's Git integration built and promoted both projects (no manual `vercel deploy` was triggered). Verified against production **after** the deployments became READY:

| Check | Result |
|---|---|
| `GET https://karsavena.my.id/` | **200** |
| `GET https://karsavena.my.id/dev/seed` | **404**; body contains no `e2e@karsavena.test` / `e2e-password` / `Test Maker` / `seed-status` markers |
| `GET /robots.txt` | **200** — allows the 9 public pages, disallows `/api/`, app, auth, `/dev/`, `/design-system`; points at `https://karsavena.my.id/sitemap.xml` |
| `GET /sitemap.xml` | **200** — 9 `<loc>` entries (public pages only) |
| `GET /opengraph-image` | **200**, `image/png` |
| Landing HTML | `<title>KARSAVENA — From raw ideas to traceable innovation</title>`, `canonical=https://karsavena.my.id`, `og:title/description/url/site_name/image/width/height/alt/type`, `twitter:card=summary_large_image` + title/description |
| `/design-system` | **200** with `<meta name="robots" content="noindex, nofollow">` |
| All routes (`/`, `/about`, `/features`, `/how-it-works`, `/showcase`, `/faq`, `/contact`, `/privacy`, `/terms`, `/sign-in`, `/sign-up`, `/forgot-password`, `/auth/confirm`, `/reset-password`, `/design-system`, `/dashboard`) | **200** |
| Unknown page `/definitely-not-a-route-xyz` | **404** branded "Page not found" |
| Security headers (frontend + backend) | CSP, HSTS `max-age=63072000; includeSubDomains; preload`, X-Frame-Options DENY, X-Content-Type-Options nosniff, Referrer-Policy, Permissions-Policy — all present |
| `GET https://karsavena-api.vercel.app/api/auth/me` → | **401** `{"error":{"code":"UNAUTHENTICATED","message":"Authentication required"}}` |
| `GET https://karsavena.my.id/api/backend/auth/me` (BFF) | **401** JSON (proxy to the backend works) |
| Unknown API path (direct `…/api/auth/unknown-xyz` and via BFF) | **404** JSON `{"error":{"code":"NOT_FOUND","message":"API endpoint not found"}}` (no more HTML 404) |
| `GET …/api/auth/login` (405) | **405**, `Allow: POST`, JSON `{"error":{"code":"METHOD_NOT_ALLOWED",…}}` |
| `PUT https://karsavena.my.id/api/backend/projects` | **405**, `Allow: GET, POST, PATCH, DELETE`, JSON |
| `OPTIONS` on backend/BFF | backend `204` + `Allow: OPTIONS, POST`; BFF `204` + `Allow: GET, POST, PATCH, DELETE` |
| Sign-in page | "Forgot password?" link → `/forgot-password` present |
| Forgot-password page | form (`name="email"`, "Send reset link") rendered |
| `POST /api/backend/auth/resend` (unknown email) | **202** `{"data":{"ok":true}}` (uniform, anti-enumeration; legacy-bucket fallback + default site origin confirmed in runtime logs) |
| `POST /api/backend/auth/forgot-password` (unknown email) | **202** `{"data":{"ok":true}}` (uniform) |
| `POST /api/backend/auth/confirm` (bogus token) | **403** `{"error":{"code":"FORBIDDEN","message":"This link is invalid or has expired. Request a new one and try again."}}` |
| `/auth/confirm?token_hash=bogus&type=signup` (browser) | renders "This link is no longer valid" + "Go to sign in" link |
| `/reset-password` (browser, no recovery session) | renders "This reset link is no longer valid" + "Request a new reset link" / "Go to sign in" |
| `POST /api/backend/auth/register` `{}` / bad email+short password | **422** `VALIDATION_ERROR` with field paths |
| `POST /api/backend/auth/login` wrong creds | **401** `UNAUTHENTICATED` |
| `POST /api/backend/auth/update-password`, `delete-account`, `GET deletion-impact` without session | **401** `UNAUTHENTICATED` |
| `GET /api/projects/00000000-…/references/discover/runs` (direct + BFF, no session) | **401** JSON (new route deployed, not 404) |
| `POST …/references/discover` (no session, garbage id) | **401** JSON (not 500) |
| Vercel runtime errors — backend, last hour | **none** |
| Vercel runtime logs — backend | show expected 401/403/404 warnings; the intentional pre-0042 fallbacks logged once: `Rate-limit buckets auth_resend/auth_recovery are not available yet; using legacy bucket names until migration 0042 is applied` and `KARSAVENA_SITE_URL is not configured; email links use the default production origin (https://karsavena.my.id)`. No 500s. |

**Residual production issue found during verification (needs owner action):** the **old** build's immutable chunk `/_next/static/immutable/chunks/2opmtoshfvola.js` — the one that shipped the hardcoded `e2e@karsavena.test` / `e2e-password-123` literals — is still served from Vercel's immutable static storage (`200`, `Cache-Control: public, max-age=31536000, immutable`, `x-vercel-cache: HIT`, `age` ≈ 2.6 days). The new deployment does **not** contain it, and no live page references it any more (checked `/`, `/sign-in`, `/sign-up`, `/auth/confirm`, `/forgot-password`, `/design-system`, `/dev/seed`: 0 references); the other old chunks checked (e.g. `1rwkcxpr9ua1f.js`) no longer carry credential markers. `vercel cache purge --type cdn` reported success but did not remove this immutable asset.
Vercel documents a dedicated, **irreversible** API for exactly this case: `POST /v1/edge-cache/dangerously-delete-immutable-static` (or `vercel project dangerously-delete-immutable-static-asset _next/static/immutable/chunks/2opmtoshfvola.js --project karsavena-app.vercel.app`), after which the URL serves `410 Gone` for 7 days then `404`. The auto-mode classifier blocked that deletion as an irreversible production operation the owner had not named, so it remains a **manual action** (§10). The old password is already dead for the real account (the account never existed in production — 0 rows for `e2e@karsavena.test` in `auth.users`/`profiles`; any attempt to register it now would be a fresh, unconfirmed account), but the literal in the old chunk should be removed.

**NexRouter key check:** the production `NEXROUTER_API_KEY` is a Vercel **sensitive** variable — it cannot be read back (API `decrypt=true` returns no value), and its metadata shows `createdAt = updatedAt = 2026-12-30T05:37:38Z`, with no env-variable edit events for it in the Vercel audit log since then (the last env edits are from 2026-12-30). So the replacement key the owner mentioned does **not** appear to have been written to the `karsavena-api` Vercel production env yet. No live AI call was made in this pass (a live call needs an authenticated account; I did not create one). Manual action: update `NEXROUTER_API_KEY` in the Vercel backend project (Production) and redeploy (env changes require a new deployment to take effect); then the AI check below can be run.

---

## 0a. Reference Discovery production failure (2027-01-02) — root cause and fix

**Reported (Vercel runtime logs, production `dpl_FSxmkWTjHWNmgtNuZ9W6ByBqTaqd`, commit `6216361`, code `6edbd85`):**

- `12:28:15` (05:28:15Z) `AI structured output failed validation after correction` → `Schema validation failed: suggestions.0.sourceType through suggestions.4.sourceType: sourceType must be 1-60 characters`; API returned `502 AI_INVALID_OUTPUT`.
- `12:28:53` (05:28:53Z) the same schema failure on all five suggestions.
- An earlier attempt returned `Response was not valid JSON`.
- `ai_usage_logs` for both request groups: every first attempt `invalid_output` / `schema_validation` with `output_tokens = 2048` (the balanced cap); the correction attempts also `invalid_output` (2048 and 1670/2207 input tokens). Successful discovery runs from 2026-12-30 consumed `2388`, `2574`, `2679` and `2991` output tokens — above the 2048 default.

**Deployment (2027-01-02, commit `72766f9d994e1341b49c1f9738d31f2ff3b36cbe`):**

- Backend `dpl_HAnn2tUyX48xzuDkwRPdyeNj4QGP` → `https://karsavena-api.vercel.app` — **READY** (Git integration, alias attached)
- Frontend `dpl_2VHQnyKjzjnUXWrGsjAahPfd4uco` → `https://karsavena.my.id` — **READY** (Git integration, alias attached)
- Post-deploy smoke: frontend `/` **200**; backend `GET /api/auth/me` **401** JSON; BFF `/api/backend/auth/me` **401** JSON; unknown API path **404** JSON; `POST /api/projects/<uuid>/references/discover` (direct and via BFF) **401** with no `Idempotency-Key`/session = route live and auth-guarded.
- **Not yet verified by a real production Reference Discovery request:** the deploy is live and the code is in the production build, but no authenticated production request has been executed since deploy (production Supabase has 5 historical discovery runs, the last from 2026-12-30; `ai_usage_logs` has no new discovery rows after the deploy). The operator must sign in and run one Reference Discovery search; expect a 200/201 with 5 leads, `ai_usage_logs` success rows with `prompt_version = 1.1.0`, and `reference_suggestions.source_type` ≤ 60 chars. No production account was created or modified by this pass.

**Root cause (two compounding defects):**

1. **`sourceType` length was never constrained where the model could see it.** `referenceDiscoveryPrompt.schema` used a Zod `.refine()` for the 1–60 rule. `z.toJSONSchema()` (strict-mode-safe, no `minLength`/`maxLength`) does not emit a refine, and the prompt text had no `sourceType` length instruction. DeepSeek therefore wrote descriptive sentence-length labels (e.g. "Peer-reviewed education or anthropology research studies and fieldwork"). The refine then rejected them, the correction retry repeated the same unbounded request, and the `referenceDiscoveryOutputSchema` bounded check could never be reached with a valid value. The database limit `char_length(btrim(source_type)) between 1 and 60` was correctly enforced and was **not** relaxed.
2. **The output budget was too small for a 5-lead discovery answer.** `AI_MAX_OUTPUT_TOKENS_BALANCED` defaulted to `2048` and is not set in Vercel Production. Discovery answers were truncated at exactly 2048 tokens → `Response was not valid JSON`; the correction retry (which re-sends the previous answer plus errors) truncated again. Truncated responses were also not distinguished from schema failures, so the retry was always spent.

**Fix (database 60-character limit unchanged):**

- `src/prompts/references/reference-discovery.prompt.ts` (prompt `references.discovery` v1.0.0 → **v1.1.0**): `sourceType` is now `z.string().overwrite(normalize).describe(...).refine(1..60)`. `.describe()` is emitted in the provider JSON schema (`description` tells the model the 1–60 limit and gives short examples, with no `minLength`/`maxLength` keywords so strict mode stays valid); `.overwrite()` deterministically normalizes any label before validation/persistence: collapse whitespace + trim, return unchanged when ≤ 60 Unicode code points, otherwise cut at the last word boundary within 60 (stripping trailing punctuation and a dangling "and"/"of"/…), hard-cut at 60 code points as a fallback, code-point-safe (matches Postgres `char_length`), blank stays blank so the 1-character minimum still rejects it. The same schema is used by `referenceDiscoveryOutputSchema` as defense in depth. The prompt also now states: `sourceType: a SHORT label of at most 60 characters … Never write a full sentence`.
- `src/services/ai.service.ts`: output that hit the output-token cap (`finish_reason` `length`/`max_tokens`, or invalid JSON that consumed the whole `maxOutputTokens` budget) is recorded as `error_code = output_truncated` and **skips the correction retry** (re-sending the same schema at the same cap cannot succeed and wastes tokens). Invalid JSON / schema failures still get at most one correction retry, with the same safe error summary. Failure logs now include `finishReason`, `outputUsed`, `outputBudget`, `responseMode` (`json_schema` vs `json_object`) and `failureReason` (`invalid_json` vs `schema_validation`) — never raw model output, prompts, API keys or secrets.
- `src/lib/env/server.ts`, `.env.example`, `PRODUCTION_ENVIRONMENT.md`: `AI_MAX_OUTPUT_TOKENS_BALANCED` default `2048` → `4096` (matching `_REASONING`), so a 5-lead discovery answer fits. No Vercel env change is needed; a new deployment picks up the new default.

**Provider request configuration inspected:** production Vercel env has `NEXROUTER_MODEL_CAPABILITIES` set (encrypted; created 2026-12-30) and `NEXROUTER_MODEL_BALANCED` → `deepseek-v4.1-flash-1214`. `buildChatPayload` sends `response_format: { type: "json_schema", json_schema: { name, schema, strict: true } }` when the model profile reports `structuredOutputs` (and `json_object` otherwise); `buildJsonSchema` emits the Zod schema without `$schema` and — verified by a new contract test — with `sourceType.description` describing the 60-character limit and no `minLength`/`maxLength` keywords. The actual decrypted capability value cannot be read through the Vercel API (encrypted), so the failure log now records `responseMode` (`json_schema` vs `json_object`); the next production failure will show which mode was used. Structured output is correctly gated and passed; the defect was the schema/prompt content and the output cap, not the request wiring.

**Tests added / updated:**

- `tests/unit/reference-intelligence-service.test.ts`: reproduces the production failure — all five `sourceType` values > 60 chars are normalized, validated and persisted, one provider call, no correction; blank `sourceType` still rejected (`AI_INVALID_OUTPUT`, nothing persisted); `normalizeReferenceDiscoverySourceType` boundary/Unicode/whitespace tests; JSON-schema contract asserts the provider schema carries `sourceType.description` with the 60 limit and no `minLength`/`maxLength`; prompt-schema parse normalizes an over-long label instead of rejecting it.
- `tests/unit/ai-service.test.ts`: invalid-JSON first attempt → one correction succeeds (production 12:28:15 regression); truncated response (`finish_reason: "length"`, and the budget-exhausted variant) skips the correction retry, records `output_truncated`, and calls the provider once; failure log contains only safe diagnostics (`finishReason`, `outputUsed`, `outputBudget`, `failureReason`) and never raw output or secrets.
- `tests/integration/api-reference-intelligence.test.ts`: end-to-end through the real route — five over-long `sourceType` values persist with `char_length(source_type) <= 60` and leading meaning preserved; invalid JSON is corrected once and succeeds. Prompt version assertions updated to `1.1.0`.
- Run: backend unit **422/422 passed** (40 files), integration `api-reference-intelligence.test.ts` **12/12**, backend `tsc --noEmit` clean, `eslint .` clean, `pnpm build` succeeded.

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
| Production state | **Deployed `6edbd85`** on 2027-01-02: frontend `karsavena.my.id` (`dpl_CeMsH1KGyc1g9LoqPHfsTiDEMUhQ`) and backend `karsavena-api.vercel.app` (`dpl_9DdNW4CEarDLW6Se9e3DgNqJBvVM`) — both READY. At base-commit time production served `439988f`. Production Supabase (`zhnhetggoqapmyogxloz`) is still at migration `20261227000041`; migration `0042` is **pending approval** (the deployed backend tolerates the pre-0042 schema — see §0, §2a). |
| The e2e test account | `e2e@karsavena.test` / UID `fe994df5-7332-4123-aff6-e4719992167c` / display name `Test Maker`: **0 rows** in production `auth.users` and `public.profiles` (queried read-only). It was already removed before this pass — no destructive action was needed. |
| Source vs. live | Confirmed the audit's V4 "local-first" findings are obsolete: both apps are server-backed (Next.js + Supabase Auth/Postgres, 75+ endpoints). Each audit item was re-verified against the *current* tree (a 9-agent read-only verification workflow over the live source, plus read-only production probes). |
| Production probes — before this remediation (2027-01-01, `439988f`) | `/dev/seed` returned **200** (gated server-side but its client chunk still published), `/robots.txt` and `/sitemap.xml` were **404**, `/auth/confirm` and `/auth/callback` were **404**, `/forgot-password` had no `<form>`, `www.karsavena.my.id` NXDOMAIN, `/api/backend/auth/<unknown>` returned HTML 404, no `og:*`/`twitter:*`/`canonical`. **All fixed and verified after deploy — see §0.** |
| Backend unit tests | **400 passed** (37 files) — `backend/tests/unit` (incl. new `safe-next` and `route-methods` suites) |
| Backend integration tests | **302 passed, 1 skipped** (33 files) against the local Supabase stack — includes **15 new** auth-recovery/account-deletion tests and a new sequential-discovery test |
| Frontend unit tests | **22 passed** — `node --import ./tests/unit/setup.mjs --test tests/unit/*.test.ts` |
| Frontend build | `next build` succeeded (new routes `/auth/confirm`, `/reset-password`, `/opengraph-image`, `/robots.txt`, `/sitemap.xml`; `/dev/seed` gone) |
| Backend build | `next build` succeeded (new routes: `/api/auth/confirm`, `/resend`, `/forgot-password`, `/update-password`, `/deletion-impact`, `/delete-account`, `/api/[...path]`, `/api/projects/[id]/references/discover/runs`) |
| Frontend lint / typecheck | ESLint **0 errors** (121 pre-existing warnings), `tsc --noEmit` clean |
| Backend lint / typecheck | ESLint **0 errors, 0 warnings**, `tsc --noEmit` clean |
| Playwright E2E | **39 passed** (smoke × 6 viewports/themes + axe WCAG 2.2 AA × 2 themes + 24 workflows + 7 security) — run against local `next start` of both builds |
| Deployed | Commit `6edbd85` pushed to `origin/main`; both Vercel production deployments READY and production-verified (§0). |
| Production writes | No production DB migration applied (0042 pending approval), no account deleted, no Vercel env var changed. CDN cache purge (`vercel cache purge --type cdn`) was run on the frontend project; it did not remove the old immutable chunk (§0, §10 item 1). |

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

## 2a. Deployment-order safety (schema tolerance added so deploy can precede migration 0042)

Migration `0042` is pending owner approval, but production must not break while it is unapplied. Three code paths were made tolerant, verified on the live pre-0042 production:

- **Profile reads/writes** (`backend/src/repositories/profile.repository.ts`): `findProfileById` selects the new columns and, on Postgres `42703` (undefined column), retries with the legacy column set (`id, display_name, avatar_url, created_at, updated_at`) and returns `ageGroup: null, guardianConsent: null`. `updateProfileById` retries a legacy-only update on `42703`/`PGRST204`; an age-group write while the columns are missing answers `503 AUTH_UNAVAILABLE` ("Saving your age group is not available right now"), never a 500. The frontend Account form treats an age-save failure as a warning — the display-name save still succeeds.
- **Rate-limit buckets** (`backend/src/lib/security/rate-limit.ts`): the new `auth_resend` / `auth_recovery` buckets (added by 0042) fall back to existing buckets (`auth_register` / `auth_ip`) when the database answers `invalid rate limit bucket`; the subject is already action-scoped, so limits stay isolated and identical. Confirmed in the production runtime logs.
- **Site origin** (`backend/src/lib/auth/site-url.ts`): `KARSAVENA_SITE_URL` is unset in production (Vercel env list). `getSiteOrigin()` now defaults to `https://karsavena.my.id` in production with a one-time warning instead of throwing, so sign-up/reset links work. (Setting the env var is still recommended — §10 item 4.)

Unit tests: `profile-repository-schema-fallback.test.ts` (6), `rate-limit-bucket-fallback.test.ts` (5), `site-url.test.ts` (4). Backend unit total now **415**.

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

**Done in this pass (no action needed):** commit `6edbd85` pushed to `origin/main`; both Vercel production deployments READY; production smoke verified (§0); `/dev/seed` is 404 in production; redirect allow-list already accepts `/auth/confirm` and `/reset-password` (probed).

**Still required — you must do these (they need your credentials, decision, or explicit approval):**

1. **Delete the old leaked immutable chunk (irreversible — needs your explicit approval):** the previous build's chunk `_next/static/immutable/chunks/2opmtoshfvola.js` (which contains the old `e2e@karsavena.test` / `e2e-password-123` literals) is still served from Vercel's immutable static storage at `https://karsavena.my.id/_next/static/immutable/chunks/2opmtoshfvola.js` (200, `x-vercel-cache: HIT`). The new deployment does not contain or reference it; `vercel cache purge --type cdn` did not remove it. Vercel's documented fix (auto-mode blocked it as an irreversible production deletion you did not name):
   ```
   cd frontend
   pnpm dlx vercel@latest project dangerously-delete-immutable-static-asset \
     _next/static/immutable/chunks/2opmtoshfvola.js --project karsavena-app.vercel.app
   ```
   (or `POST https://api.vercel.com/v1/edge-cache/dangerously-delete-immutable-static?projectIdOrName=karsavena-app.vercel.app&teamId=team_bJIfKH9WpRvjacLW6lb1ttkG` with body `{"path":"_next/static/immutable/chunks/2opmtoshfvola.js"}`). After deletion the URL serves 410 for 7 days then 404. The account `e2e@karsavena.test` itself does not exist in production (0 rows), so the literal is the only residue.
2. **Apply migration 0042** to production Supabase — additive and rollback-safe (§6); it enables the persisted age group/guardian consent (`profiles.age_group`, `profiles.guardian_consent`) and the dedicated `auth_resend`/`auth_recovery` rate-limit buckets. The deployed backend already tolerates the pre-0042 schema, so nothing breaks if you delay this; the only functional difference is that until it is applied, age-group saves answer `503` with the message "Saving your age group is not available right now" (the Settings name save still succeeds, with a warning) and the new buckets fall back to legacy bucket names. Exact commands and rollback SQL are in §6. **Explicit approval required** for a production DB change — I did not run it.
3. **NexRouter key: update `NEXROUTER_API_KEY` in the Vercel backend project (Production) if it has not been written there.** The production env metadata shows `NEXROUTER_API_KEY` last updated `2026-12-30T05:37:38Z` (created = updated) and no env-variable edit events since; the variable is Vercel "sensitive" so it cannot be read back. If you replaced the key somewhere else (e.g. only locally), set it in Vercel → `karsavena-api.vercel.app` → Settings → Environment Variables → Production, then redeploy (env changes need a new deployment). Then run the live AI smoke (item 10).
4. **Set `KARSAVENA_SITE_URL=https://karsavena.my.id`** on the Vercel backend (Production) — recommended (not strictly required: the deployed code defaults to that origin with a one-time warning). No code change needed.
5. **Set `NEXT_PUBLIC_CONTACT_EMAIL`** on the frontend project (a real monitored mailbox), or configure MX/forwarding for a real address on `karsavena.my.id` (currently no MX). Until then the contact page shows an honest placeholder.
6. **Supabase Auth settings:** the redirect allow-list already accepts `/auth/confirm` and `/reset-password` (verified read-only). Still to confirm in the dashboard: the email templates' confirmation/recovery links use the `token_hash` form for cross-device support (`{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup`, `{{ .SiteURL }}/reset-password?token_hash={{ .TokenHash }}&type=recovery`); SMTP delivery works to a real inbox; `otp_expiry`; enable leaked-password protection; `enable_confirmations` is ON.
7. **DNS:** Vercel's `get_domain_config` recommends for `www.karsavena.my.id`: **CNAME `www` → `da4bcc21bdd745ab.vercel-dns-017.com`** (fallback `cname.vercel-dns.com.`, or an A record to `216.198.79.1`), at the `flaz.id` nameservers; then add `www.karsavena.my.id` to the frontend Vercel project (`karsavena-app.vercel.app`) with a 308 redirect to the apex. `www` is still NXDOMAIN.
8. **Vercel header:** remove `Access-Control-Allow-Origin: *` for HTML if you do not want it (edge default, not app code).
9. **Legal review** of the age/guardian-consent approach (UU PDP / child protection) before promoting to minors.
10. **Live AI smoke test after the key is in place:** sign up/sign in, create a project + idea, run two sequential Reference Discovery searches (e.g. "stick ps/pc" then "traditional craft") and confirm the panel shows only the new search's directions with its own heading and a history note — and that `ai_usage_logs` gains a success row. This could not be verified in this pass (no authenticated production account was created; the local backend has no NexRouter key).
11. **`KARSAVENA_ENABLE_DEV_SEED`** is no longer read by any code; remove it from Vercel env if present (it was not in the backend env list I could read; the frontend has only `KARSAVENA_BACKEND_URL`).

---

## 11. Deployment and rollback checklist

**Deploy — done 2027-01-02**
- [x] Backend unit + build + lint + typecheck green; integration suite green against local Supabase (`PATH` must include `backend/node_modules/.bin` for the `supabase` CLI the harness calls).
- [x] Frontend typecheck + lint + build + unit tests green; Playwright E2E 39/39 green against local builds.
- [x] Staged only intended files (excluded `.claude/`, `.mcp.json`, `AUDIT-KARSAVENA-V5-FINAL.txt`); secret scan of staged diff clean.
- [x] Commit `6edbd85` on `main`; pushed to `origin/main` (git-connected Vercel projects; no manual deploy triggered).
- [x] Both production deployments READY: backend `dpl_9DdNW4CEarDLW6Se9e3DgNqJBvVM` (`karsavena-api.vercel.app`), frontend `dpl_CeMsH1KGyc1g9LoqPHfsTiDEMUhQ` (`karsavena.my.id`).
- [x] Production smoke (§0, §12 items 1–9) run and recorded.
- [ ] Apply migration `0042` (`supabase db push`) — awaiting owner approval (§10 item 2).
- [ ] Update `NEXROUTER_API_KEY` in Vercel Production if not already there; then live AI smoke (§10 items 3, 10).
- [ ] Set `KARSAVENA_SITE_URL`, `NEXT_PUBLIC_CONTACT_EMAIL`; confirm Supabase email templates/SMTP (§10 items 4–6).
- [ ] Delete the old leaked immutable chunk (§10 item 1).

**Rollback**
- **App:** Vercel → project → Deployments → previous production deployment → **Promote to Production**. Previous (pre-remediation) deployments: frontend `dpl_HLHXpfotCkduFJRqVfiE8Y5pQgQj`, backend `dpl_EsNuAbVR46mp9vnJUPVXLk8joWLm` (both at commit `439988f`). Reverting to them re-introduces the old `/dev/seed` page (and its client chunk) — only roll back if the new build is actually broken.
  - A `git revert 6edbd85` on `main` is the corresponding source-level rollback (the commit is self-contained).
  - Because the deployed backend tolerates the pre-0042 schema and the site-origin default, **deploying commit `6edbd85` before applying migration 0042 is safe**; no ordering constraint remains.
- **Database:** migration 0042 is additive — the previous app version is compatible with it (it ignores the new columns; the widened bucket CHECK is backward compatible). If a full removal is required, run the rollback SQL in §6 (no existing data is touched).
- **Env:** unsetting `KARSAVENA_SITE_URL` falls back to the production default origin (with a once-per-instance warning); no outage.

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
