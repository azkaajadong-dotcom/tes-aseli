# KARSAVENA — Verified Implementation Roadmap

Status: verified against the actual repository on 2026-12-28 (branch `main`,
uncommitted working tree on top of commit `397ba28`).

This document is the implementation inventory and roadmap. A capability is
`COMPLETE` only when it works across database, repository, service, API,
authorization, tests and (where applicable) the frontend.

## 1. Verified baseline (before this milestone series; final results in section 7)

| Gate | Result |
|---|---|
| Migrations | 30 (`0001`–`0030`), applied via `pnpm db:reset` |
| Typecheck (`pnpm typecheck`) | pass |
| Lint (`pnpm lint`) | pass (0 errors, 0 warnings) |
| Unit tests (`pnpm test tests/unit`) | 31 files, 312 passed |
| Integration tests (`KARSAVENA_REQUIRE_DB=1`, `TEST_DATABASE_URL` set) | 18 files passed, 1 skipped — 224 passed, 1 skipped |
| Build (`pnpm build`) | pass |
| Live NexRouter verification | NOT RUN (no credentials); `nexrouter-live.test.ts` skipped |
| Tables / RLS | 31 tables, RLS enabled + forced on all |

## 2. Capability inventory

| Capability | Status | Notes |
|---|---|---|
| Authentication (register/login/logout/me/profile, Supabase SSR) | COMPLETE | verified by `api.test.ts`, `supabase-auth.test.ts` |
| Projects + membership + roles (owner/admin/editor/viewer) | COMPLETE | triggers protect owner membership |
| Ideas + immutable versions | COMPLETE | trigger snapshots versions |
| References + explicit approval decision | COMPLETE | `POST /api/references/[id]/decision` |
| Extracted elements (manual CRUD) | COMPLETE | |
| Creative lineage graph (API + UI) | COMPLETE | nodes for analyses, references, elements, transformations, concepts (human + AI), decisions, evaluations, evidence, blueprints, and eager RAW_IDEA nodes for idea versions (Phase R2, migration 0032) |
| Idea Analysis (Phase 4B.1) | COMPLETE | immutable `idea_analyses` ledger |
| Problem Identification (Phase 4B.2) | COMPLETE | shared ledger |
| Idea DNA (Phase 4B.3) | COMPLETE | shared ledger |
| AI review workflow for analyses (Phase 4B.4) | COMPLETE | append-only `idea_analysis_reviews` |
| Concept management / branching / comparison / decisions / selection | COMPLETE | append-only branches + decisions |
| AI concept generation (Phase 4D) | COMPLETE | generation + explicit human approval workflow for AI concepts (Phase R1); generation accepts AI-extracted elements only after human approval |
| Reference intelligence (Phase 4C) | COMPLETE | extraction grounded in verbatim quotes; discovery leads; transformation proposals; explicit human approval for AI-extracted elements (Phase R1) |
| Project AI assistant (Phase 4E) | COMPLETE | bounded context, validated citations, immutable `assistant_queries` |
| Evaluations / evidence / assumptions (Phase 6) | COMPLETE | human evaluations, evidence verification, assumptions, comparison endpoint; AI-generated evaluation suggestions (Phase R3, `ai_prediction` rows immutable) + comparison UI (Phase R4) |
| Innovation blueprint (Phase 7) | COMPLETE | deterministic snapshot + optional AI narrative, immutable versions |
| Collaboration (Phase 8) | COMPLETE | comments, trigger-written activity, contributors, activity summary |
| Frontend application (Phase 9) | COMPLETE | all main screens; approval controls for concepts/elements, evaluation comparison panel, AI evaluation suggestion action, concept delete with confirmation (Phase R4) |
| Security / hardening (Phase 10) | COMPLETE | least-privilege grants, deferrable project FKs, trigger helper RPCs revoked, regression tests pin RPC exposure |
| Notifications | NOT IN SCOPE | no table/requirement in the repository; activity indicators serve as the indicator surface |

## 3. Milestone series implemented (R1–R4 complete; verified)

### Follow-up audit (migrations 0034–0035) — COMPLETE

Gap analysis (with rollback-safe probes) found and closed:
- A1–A4: INSERT self-approval bypass, direct un-approval, direct ledger/lineage writes, forged approval/review ledger rows → migration 0034 (INSERT guard, stricter cascade, read-only lineage + approval ledgers for authenticated, invalidation on edit, provenance immutability, reference approver guard, unattributed-approval lineage revert, edge sync).
- A10: rejected/revised problem & DNA analyses refused as generation input; problem-identification added as optional input (prompt `concepts.generation` v3.0.0); project elements endpoint + UI pickers (`GET /api/projects/[id]/elements`).
- A11: lineage edges mirror approval decisions.
- Lineage relations: version succession `DERIVED_FROM`, branch `INSPIRED_BY`, selection `SELECTED_AS` (migration 0035).
- Verification: `pnpm db:reset` (35 migrations), `pnpm db:types`, typecheck, lint, unit 321, integration 244 passed + 1 skipped, build pass.

### Phase R1 — Content approval workflow (concepts + extracted elements)

Objective: make human approval of AI-suggested content explicit and auditable.

Database (migration `0031`):
- `content_approvals`: append-only ledger (project, entity_type `concept|extracted_element`, entity_id, reviewer, decision `approved|rejected`, rationale). RLS member select, editor insert; grants select+insert only; append-only trigger; validation trigger (same-project entity, reviewer = session user, entity is `ai_suggestion`).
- `review_content_approval(entity_type, entity_id, decision, rationale)` SECURITY DEFINER RPC: re-checks edit permission, updates `approved_by/approved_at` on the entity, mirrors `approval_status` on the entity's lineage node, inserts the audit row atomically.
- Guard trigger on `concepts` and `extracted_elements`: approval fields may only change with a same-transaction audit row (or FK cascade when the approver account is deleted).
- Concept generation (`POST /api/ideas/[id]/concepts/generate`) accepts only human-created elements or human-approved AI-extracted elements.

API:
- `GET/POST /api/concepts/[id]/reviews` and `GET/POST /api/elements/[id]/reviews`.

Frontend: approval controls + badges on concept views and on reference detail elements.

Acceptance criteria:
- Only editors can approve/reject; viewers `403`, outsiders `404`.
- Approving sets `approvedBy/approvedAt` to the caller and the lineage node to `approved`; rejecting sets the lineage node to `rejected` and clears approval fields.
- Approving/rejecting human-created content is rejected (`422`).
- Direct table updates of `approved_by` without an audit row are refused by the trigger.
- Unapproved AI-extracted elements are rejected by concept generation (`422`); approved ones are accepted.
- Audit trail is append-only; review history listing works with pagination.

### Phase R2 — Creative lineage completeness — COMPLETE

Database (migration `0032`):
- Trigger on `idea_versions` insert: ensures a `RAW_IDEA` lineage node for every version.
- Trigger on `concepts` insert: ensures a `CONCEPT` node for non-generation concepts (human or AI-without-run) and a `DERIVED_FROM` edge to the parent concept node (when `parent_concept_id` is set) or the latest idea-version node.
- Trigger on `decisions` insert: `DECISION` node (human) with a `DERIVED_FROM` edge to the concept node when `concept_id` is set.

Acceptance criteria:
- Creating an idea yields a `RAW_IDEA` node; creating a human concept yields a `CONCEPT` node with `DERIVED_FROM` to the idea version; a branched child points at its parent concept.
- A decision yields a `DECISION` node with `DERIVED_FROM` to its concept.
- AI-generated concepts keep exactly one `CONCEPT` node (no duplicates) — existing generation test stays green.
- Existing lineage tests (node types, edge counts, path search) stay green.

### Phase R3 — AI evaluation suggestions — COMPLETE

Database (migration `0033`):
- `evaluation_suggestion_runs`: immutable ledger (concept, idea, prompt/model metadata, request group, validated output). RLS member select; authenticated SELECT only; immutable trigger.
- `evaluations.suggestion_run_id` link.
- AI-generated evaluation rows (`source_model` not null) are immutable (DB trigger; no update/delete except cascades).
- `persist_evaluation_suggestions(...)` SECURITY DEFINER RPC (editor permission re-checked, same-project links) inserting the run + `evaluations` rows with `data_classification = 'ai_prediction'`, `source_model = model_id`, `score = null`.

AI: prompt `evaluations.suggestion` v1.0.0 (bounded schema), task `evaluation_suggestion` (balanced), env override `NEXROUTER_MODEL_EVALUATION_SUGGESTION`.

API: `POST /api/concepts/[id]/evaluations/suggest` (required Idempotency-Key, scope `evaluation_suggestion`) and `GET /api/concepts/[id]/evaluations/suggest?page=&pageSize=&order=` (list runs).

Frontend: evaluations tab action to request AI evaluation suggestions; AI rows appear labelled `AI prediction` (not verified); comparison view grouped by data classification.

Acceptance criteria:
- Idempotent replay returns the same run without a second provider call.
- Invalid output is rejected without persisting; provider/persistence failures leave the idempotency key retryable.
- AI evaluation rows cannot become `verified_fact`, cannot be edited or deleted via API (after the DB trigger, by any path), and are never counted as verified evidence.
- Usage is logged under `feature_name = 'evaluation_suggestion'`.

### Phase R4 — Frontend completion for the above — COMPLETE

- Evaluation comparison panel (2–5 concepts, grouped by data classification).
- Concept approval/reject controls and concept archive/delete action.
- Element approval controls on reference detail.
- AI evaluation suggestion form in the evaluations tab.

Acceptance criteria: `pnpm typecheck`, `pnpm lint` and `pnpm build` pass; every visible action calls a real endpoint.

### Phase R5 — Verification and documentation — COMPLETE

- `docs/roadmap.md` (this file), `docs/api.md`, `docs/ai-infrastructure.md`, `README.md`.
- Full gate run on a fresh `pnpm db:reset`: typecheck, lint, unit, required integration (plus repeat run for flake detection), build.

## 4. Dependencies

- R1 → R4 (UI needs approval endpoints).
- R2 independent of R1 (lineage triggers), but concept-approval lineage sync needs the `CONCEPT` node created by R2/R1; both safe together.
- R3 → R4 (UI needs suggestion endpoint).
- R5 depends on R1–R4.

## 5. Verification commands

```bash
pnpm db:reset                      # applies migrations 0001..0037
pnpm db:types                      # regenerate src/types/database.ts
pnpm typecheck
pnpm lint
pnpm test tests/unit               # unit tests
TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  KARSAVENA_REQUIRE_DB=1 pnpm test:db:required   # required integration mode
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<local publishable key> pnpm build
```

Expected: all commands exit 0; integration reports only `nexrouter-live.test.ts`
as skipped (no live credentials).

## 6. Known blockers and external dependencies

- **Live NexRouter execution**: blocked — no real credentials are available in
  this environment. All AI integration tests use the local mock provider.
- **Deployment**: not performed (no authorization; no remote resources touched).
- **Rate limiting**: database-backed HTTP limits are implemented (migration
  0036) for auth and AI routes; there is still no generic per-route limiter
  for ordinary CRUD reads/writes (they remain protected by authentication and
  RLS). No separate in-process middleware is used (deliberately, for
  multi-instance safety).
- **Pagination**: consistent across all list endpoints (out-of-range pages
  return an empty page with the accurate total).
- **Browser-driven E2E tests**: no browser automation is available in this
  environment; the product journey is verified at the HTTP API + database
  level (`tests/integration/product-journey.test.ts`), and UI entry points are
  checked against routes/methods programmatically.

## Phase P — Production readiness & final system hardening (COMPLETE)

Implemented on top of the completed R1–R4 milestone series (migrations 0036–0037):

- **HTTP rate limiting** (migration 0036): database-backed sliding-window
  limiter (`http_rate_limit_events` + `consume_http_rate_limit`), shared across
  instances, serialized per bucket/subject by advisory lock. Auth routes use a
  per-IP ceiling (login+register) and a per-account bucket (email+action,
  independent of IP); every AI-invoking route uses a per-session-user bucket
  whose subject the database derives from `auth.uid()` (not spoofable). 429
  responses carry `Retry-After` + `details.retryAfterSeconds`; the limiter
  fails closed and never replaces AI quota/budget or project authorization.
- **Pagination**: all 22 paginated repository list functions run through
  `executePagedQuery`; out-of-range pages (PostgREST `PGRST103`) return 200
  with `data: []` and the accurate filtered total; shared bounded
  `page`/`pageSize` schemas (`MAX_PAGE = 1000000`, `MAX_PAGE_SIZE = 100`);
  all existing list endpoints keep their response shape.
- **Security audit & authorization hardening** (migration 0037): membership
  management rules enforced in the database; attribution columns
  (creator/collector/decider) session-bound on insert and immutable on update
  across ideas, references, evaluation criteria, evaluations, evidence,
  assumptions, blueprints and decisions; reference approval metadata requires
  approved status; idea `current_version` managed by content versioning and
  legacy analysis columns frozen for session callers; extracted-element source
  reference immutable; idea hard deletion owner-only at the DB; direct
  `idea_analyses` inserts revoked (only `persist_idea_analysis` RPC, which
  re-checks permission/links and records the session user).
- **Client hardening**: baseline security headers + same-origin CSP in
  `next.config.ts`; login `?next=` restricted to same-origin relative paths.
- **UI/API consistency**: all UI API calls match real routes and methods
  (verified programmatically: 57 distinct paths, 106 calls); added UI entry
  points for branch removal, project/idea/reference deletion, element
  edit/delete, evaluation/evidence/assumption deletion, role-aware member
  controls and comment moderation; assumption DELETE route added.
- **Lineage pagination fix (Phase P re-audit)**: the `nodeType`-filtered graph
  no longer embeds up to 500 node ids in one PostgREST `.or()` filter (which
  exceeded the gateway URL limit, HTTP 414 → 500); edges are now read through
  `executeAllPagesQuery` (paged past PostgREST `max_rows` = 1000, ceiling 5000,
  `truncated` reported for node or edge ceilings) and filtered to the returned
  node set in memory. `GET /lineage/path` now returns `truncated` too. Covered
  by `tests/integration/api-lineage-pagination.test.ts` (150-node filtered
  graph; 1200 edges read in full past max_rows; 5000-edge ceiling reported),
  `tests/unit/assistant-repository.test.ts` (executeAllPagesQuery) and the
  updated `tests/unit/lineage-service.test.ts`.
- **Audit endpoint authorization test**: `tests/integration/api-audit-authorization.test.ts`
  asserts 401 anonymous / 404 non-member / 200 viewer / 422 invalid input for
  26 audit-history and ledger read endpoints, and 401/404/403 for the three
  review-decision write endpoints, plus out-of-range pagination meta on
  activity and review history.
- **Verification**: see below.

## Phase RC — Final Security & Release-Candidate Audit (COMPLETE fixes; release pending sign-off)

Independent audit of the working tree (migrations 0038–0039 and app fixes):

- **Rate-limit prune bypass (High)**: `consume_http_rate_limit` pruned events
  with the caller-supplied window, so a direct RPC caller could erase its own
  bucket and reset the limit. Fixed in 0038: cleanup uses a fixed 24h
  retention; the caller window only filters the count.
- **AI provenance forgery via direct Data API (High)**: session users could
  insert AI-origin concepts/elements/references/assumptions, `ai_prediction`
  evaluations, `ai` blueprints and persisted AI run ledgers without any AI
  call. Fixed in 0038: AI-origin records and AI run ledgers require an
  attested successful `ai_usage_logs` attempt (same request group, user,
  project, feature) or the matching run row; assistant queries gained a
  request-group uniqueness index.
- **Human-decision invalidation on substantive edit (Medium, 0039)**:
  editing an approved reference, a validated assumption or verified evidence
  now reverts the human decision (`suggested` / `unverified` / `unverified`);
  editing the last verified evidence of a `verified_fact` evaluation is
  refused (409).
- **Blank optional env placeholders (Medium)**: `KEY=` values from
  `.env.example` made `getServerEnv()` fail (login returned 500). Blank values
  are now treated as unset; non-empty invalid values still fail fast.
- **Pagination ordering / lineage truncation (Low)**: every paged query
  appends a deterministic `id` tiebreaker; lineage path search reports
  `truncated` when the BFS cap is reached; `executeAllPagesQuery` documents
  the no-snapshot-under-concurrent-writes limitation.
- **Rate-limit subject keying (Low/Medium)**: subject digest is always HMAC'd
  (configured pepper, else service-role key, else per-process random secret)
  so unkeyed digests cannot be used for targeted bucket fills.
- **Verification**: `pnpm db:reset` 39 migrations; typecheck, lint, unit 337,
  integration 30 files passed + 1 skipped (275 passed + 1 skipped), build pass.

## Phase RC follow-up — decision provenance & server timestamps (migration 0040)

Continuation of the RC audit with rollback-only database probes on the
39-migration database. Confirmed gaps closed in migration 0040 (no historical
migration modified):

- **Approval/verification/validation forgery on INSERT (High)**: references,
  evidence_records and assumptions could be inserted directly already
  `approved` / `verified` / `supported` (self-attributed). All three now start
  `suggested` / `unverified` / `unverified` with every decision column NULL.
- **Decision timestamp forgery (Medium/High)**: `approved_at` / `verified_at`
  / `validated_at` could be backdated or future-dated after the decision.
  Session decisions now stamp the database clock (`now()`).
- **Decision re-attribution (High)**: `approved_by` / `verified_by` /
  `validated_by` could be reassigned to another editor. A recorded actor is
  now immutable while the decision stands (reset/reject first).
- **Silent un-approval by clearing the actor (High)**: the account-deletion
  revert branch fired for any update nulling the actor. It now requires the
  old profile to really be gone; a bare status change cannot un-approve an
  approved reference.
- **Verified evidence re-linking (Medium)**: changing `evaluation_id` /
  `concept_id` / `idea_id` on verified evidence now invalidates verification
  (like a substantive edit), keeps the verified_fact last-evidence guard, and
  moves the `VALIDATED_BY` lineage edge. FK cascades do not invalidate.
- **Invalidation → lineage/activity sync (Medium)**: AFTER triggers on
  references / evidence / assumptions now fire on every UPDATE so an
  invalidation caused by an edit outside the old column lists updates the
  lineage node/edge and writes activity.
- **AI metadata on human content (Medium)**: human concepts cannot carry
  generation metadata, human elements cannot link an extraction run, manual
  blueprints cannot carry AI metadata, and `user_provided`/`assumption`
  evaluations cannot carry a `source_model`.
- **Suggestion link provenance (Medium)**: `references.source_suggestion_id`
  is immutable (FK cascade only) and a human reference cannot link a suggestion.
- **User-writable server timestamps (Medium)**: `created_at` / `decided_at` /
  `source_generated_at` are assigned by the database clock on INSERT and
  immutable on UPDATE across content tables.
- **Concept-generation RPC input validation (Medium)**: `persist_concept_generation`
  now validates `input_sources` (pinned version, same-idea non-rejected
  analyses, same-project elements; AI elements require human approval).
- **Regression tests**: `tests/integration/api-decision-provenance.test.ts`
  (7 tests, direct DB access as `authenticated` + API-level decisions).
- **Verification**: see below.

### Remaining risks / classified issues (see final report)

- Live NexRouter not verified (no credentials); browser E2E not run (no
  browser tooling); deployment not performed. Production rate-limit sharing
  requires `HTTP_RATE_LIMIT_PEPPER` or `SUPABASE_SERVICE_ROLE_KEY` configured.
- Identified but not changed (documented): AI-run provenance attestation does
  not compare the model string; rate-limit auth buckets remain callable by
  anon via RPC with server-chosen limits (guarded by the HMAC digest);
  pagination is not a transactional snapshot across concurrent writes;
  legacy `ideas.analysis*` columns remain frozen in place; `concept_comparison`
  prompt and browser Supabase client remain unused scaffolding.

## 7. Final verification (after R1–R5 + follow-up audit + Phase P + RC audit + RC follow-up 0040)

- `pnpm db:reset` — 40 migrations applied on a fresh local database.
- `pnpm db:types` — regenerated.
- `pnpm typecheck` — pass; `pnpm lint` — pass.
- `pnpm test tests/unit` — 33 files, 337 passed.
- `KARSAVENA_REQUIRE_DB=1` integration — 31 files passed, 1 skipped (32 total); 282 passed, 1 skipped (nexrouter-live). Repeated twice with identical results.
- `pnpm build` — pass.
- New migrations: `0031`–`0037` (R1–R4, Phase P), `0038` (RC audit fixes: rate-limit retention, AI provenance attestation), `0039` (human-decision invalidation on substantive edit), `0040` (RC follow-up: decision provenance, server timestamps, RPC input validation).
