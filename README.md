# KARSAVENA

**Every Idea Has a Flow.**

KARSAVENA is an AI-Powered Creative Evolution & Innovation Platform. It helps
users transform raw ideas into structured innovations through AI-assisted
analysis, reference discovery, concept exploration, creative lineage tracking,
real-world evaluation, and innovation blueprint generation.

The core differentiator is **traceable creative evolution**: the system records
how an idea evolves — original idea, reference sources, extracted elements,
transformations, alternative concepts, human decisions, contributor activities,
evidence, evaluation results, and the final innovation outcome. AI assists
human creativity; it never replaces human decisions, and it never fabricates
references, testing results, contributions, or evidence.

## Status

Phase 2 (foundation) is complete: project scaffold, database schema with RLS,
Supabase clients, authorization helpers, error handling, logging, and a test
foundation.

Phase 3A (authentication & project management backend) is complete:
Supabase SSR authentication (`/api/auth/register`, `login`, `logout`, `me`,
`profile`), project CRUD with pagination and allowlisted sorting, and project
membership management with role enforcement. See [docs/api.md](docs/api.md).

Phase 3B (idea & reference management) is complete: idea CRUD with database
trigger-driven immutable version history, reference management with source
provenance and explicit human approval, extracted elements tied to their
source reference, plus migration 0012 integrity triggers.

Phase 3C (concept management & branching engine) is complete: concept CRUD,
alternative concepts, append-only branching with database-enforced cycle
prevention, deterministic concept comparison, append-only human decisions,
concept selection, and migration 0013 integrity triggers.

Phase 4A (NexRouter AI infrastructure & model routing) is complete:
centralized OpenAI-compatible client, task-based model routing, versioned
prompts with structured output validation, token/cost accounting, atomic
database-backed quota protection, and bounded RLS-scoped context preparation.
See [docs/ai-infrastructure.md](docs/ai-infrastructure.md).

Phase 4B.1 (Idea Analysis engine) is complete: `POST /api/ideas/[id]/analysis`
with required idempotency key, provider preflight, quota/budget enforcement,
immutable provenance-pinned `idea_analyses` runs and lineage traceability.
See [docs/api.md](docs/api.md).

Phase 4B.2 (Problem Identification engine) is complete:
`POST/GET /api/ideas/[id]/problem-identification` — structured, validated
problem identification stored immutably in the shared `idea_analyses` ledger
(`analysis_type = 'problem_identification'`) with provenance, pinned idea
version, lineage and idempotency.

Phase 4B.3 (Idea DNA engine) is complete: `POST/GET /api/ideas/[id]/dna` —
structured idea DNA (purpose, mechanism, attributes tagged by basis,
principles, differentiators, constraints, dependencies, opportunities,
transformation directions, provenance) stored immutably in the shared
`idea_analyses` ledger (`analysis_type = 'idea_dna'`).

Phase 4B.4 (AI review workflow) is complete:
`POST/GET /api/analyses/[id]/reviews` — append-only human accept / reject /
request-revision decisions for any AI analysis run, mirrored onto the analysis'
review status and lineage node (approved / rejected / pending) without
modifying the AI output.

Phase 5 (Creative Lineage Graph, read-only API) is complete:
`GET /api/projects/[id]/lineage` (nodes + edges, bounded, filterable) and
`GET /api/projects/[id]/lineage/path` (shortest directed path).

Phase 4D (AI concept generation) is complete:
`POST /api/ideas/[id]/concepts/generate` — generates AI-suggested concept
alternatives (origin ai_suggestion, status draft, never auto-approved) from an
idea version plus optional Idea DNA / extracted elements, persisted atomically
with the immutable generation run and lineage nodes.

Phase 4E (Project AI Assistant) is complete:
`POST /api/projects/[id]/assistant` and `GET /api/projects/[id]/assistant` —
answers a question from a bounded, RLS-scoped project context with validated
citations limited to the sources actually supplied, and stores each answer as
an immutable query record.

Phase 4C (Reference Intelligence) is complete:
`POST/GET /api/references/[id]/extractions` (AI element extraction grounded in
verbatim source quotes — ungrounded elements are rejected and counted; stored
elements are origin ai_suggestion), `POST/GET /api/projects/[id]/references/discover`
(research leads only — never URLs, authors, publications or references) and
`POST/GET /api/elements/[id]/transformations` (transformation opportunities that
keep source characteristic, proposal and concept direction distinct; no concept
is created). References, extracted elements and transformation runs are recorded
in the creative lineage graph (REFERENCE, EXTRACTED_ELEMENT, TRANSFORMATION).

Phase 6 (Evaluation & Evidence) is complete: evaluation criteria, human-recorded
evaluations (user_provided / assumption / verified_fact; ai_prediction reserved
for AI), supporting and contradictory evidence with explicit human
verification, assumptions with validated outcomes, and a read-only evaluation
comparison grouped by data classification. Verified facts require verified
evidence; verified evidence requires a verifier.

Phase 7 (Innovation Blueprint) is complete:
`POST/GET /api/projects/[id]/blueprints` and `GET /api/blueprints/[id]` —
deterministic, immutable, versioned snapshots assembled from actual project
records (with explicit `missing` markers and source ids) plus an optional
AI narrative strictly grounded in the snapshot (`includeNarrative: true`,
required idempotency key). Every run creates a new version; lineage OUTCOME
nodes link blueprints to the concept/idea version.

Phase 8 (Collaboration) is complete:
`POST/GET /api/projects/[id]/comments` + `PATCH/DELETE /api/comments/[id]`
(threaded member comments; author/target immutable; author or manager may
edit), append-only `GET /api/projects/[id]/activity` (written only by database
triggers on real actions, with the real actor), `GET /api/projects/[id]/contributors`
and `GET /api/projects/[id]/activity/summary` (activity indicator).

Phase 9 (Frontend application) is complete: a Next.js App Router client UI on
the same JSON APIs — login/register, projects dashboard, project workspace
(ideas, concepts, references & AI leads, evaluations & evidence & assumptions,
interactive lineage graph with path tracing, versioned blueprints, project
assistant, collaboration, members), idea detail (versions, AI analyses with
human review, concept generation/branching/comparison/decisions/selection),
concept detail, reference detail (element extraction + transformation
opportunities) and blueprint view, plus settings.

Phase 10 (Security, performance & production hardening audit) is complete: privilege
re-audit after a fresh migration reset (revoked EXECUTE on trigger-only SECURITY
DEFINER helpers that 0026 left callable by `authenticated`; regression tests pin
the exact set of RPCs exposed to authenticated), FK indexes for the new list
endpoints, deferrable project FKs for cascade-safe account deletion, secret/TODO
scan and full quality-gate run. Known limitations: no application-level rate
limiting beyond DB-backed AI quotas/budgets; out-of-range pagination on older list
endpoints surfaces as 500 (assistant history handles it); live provider
verification (tests/integration/nexrouter-live.test.ts) is skipped without real
NexRouter credentials.

Phase R1 (Content approval workflow) is complete:
`POST/GET /api/concepts/[id]/reviews` and `POST/GET /api/elements/[id]/reviews`
— explicit, append-only human approve/reject decisions with rationale for
AI-suggested concepts and AI-extracted elements (reviewer = session user,
`approvedBy/approvedAt` set, lineage node mirrored approved/rejected; a guard
trigger blocks self-approval through direct updates). Concept generation now
accepts AI-extracted elements only after human approval.

Phase R2 (Creative lineage completeness) is complete: every idea version gets a
`RAW_IDEA` node eagerly; every concept (human or AI) gets exactly one `CONCEPT`
node with a `DERIVED_FROM` edge (parent concept for branches, else the idea
version); every decision gets a `DECISION` node derived from its concept.

Phase R3 (AI evaluation suggestions) is complete:
`POST/GET /api/concepts/[id]/evaluations/suggest` — proposes qualitative
evaluation suggestions (prompt `evaluations.suggestion` v1.0.0) persisted as
immutable `ai_prediction` rows with a `source_model`, linked to an immutable
`evaluation_suggestion_runs` ledger; AI predictions can never be edited,
deleted or reclassified as verified facts.

Phase R4 (Frontend completion) — approval controls on concept views and
extracted elements, concept delete with confirmation, AI evaluation suggestion
form and evaluation comparison panel grouped by data classification.

Audit follow-up (approval & provenance integrity, lineage relations, concept-generation inputs):
AI content can no longer be inserted pre-approved, approval ledgers and lineage are
read-only for clients (writes only via SECURITY DEFINER RPCs/triggers), editing
approved AI content invalidates the approval (ledger `invalidated` + lineage back to
pending), provenance fields are immutable, references enforce approver attribution,
lineage edges sync with approval decisions, version succession / branch / selection
edges are recorded, and concept generation accepts an accepted problem-identification
analysis (`problemAnalysisId`), refuses rejected/revised analyses, and accepts
AI-extracted elements only after human approval (prompt `concepts.generation` v3.0.0).
New endpoint: `GET /api/projects/[id]/elements` (with `usableOnly=true`).

Phase P (Production readiness & final system hardening) is complete:
database-backed HTTP rate limiting for authentication and AI routes
(`public.consume_http_rate_limit`, migration 0036; 429 + `Retry-After`, shared
across instances, atomic under concurrency, per-user AI buckets derived from
`auth.uid()`), consistent pagination on every list endpoint (shared bounded
`page`/`pageSize` schemas, accurate `meta`, out-of-range pages return an empty
page with the accurate filtered total instead of a PostgREST `PGRST103`
error), authorization and attribution hardening (migration 0037: membership
rules, session-bound immutable attribution columns, idea versioning,
reference approval metadata, owner-only idea deletion, `idea_analyses` inserts
only through `persist_idea_analysis`), baseline security headers with a
same-origin CSP, guarded login redirects, and UI entry points for branch
removal, deletion/editing actions and role-aware member management. The
creative lineage graph reads edges through the paged all-pages helper (past
PostgREST `max_rows`, truncation reported) and no longer sends large node-id
filters. See [docs/roadmap.md](docs/roadmap.md) section "Phase P".

Final security & release-candidate audit (migration 0038–0039) closed:
an anonymous/authenticated direct-RPC rate-limit prune bypass; AI provenance
forgery via direct Data API writes (AI-origin concepts/elements/references/
assumptions, AI predictions, AI blueprints and the AI run ledgers now require
an attested successful provider request recorded in `ai_usage_logs` for the
same user, project, feature and request group); approved references,
validated assumptions and verified evidence now lose their human decision
when their substance is edited; blank optional env placeholders (`KEY=`) are
treated as unset; paged list queries append a deterministic `id` ordering
tiebreaker; the lineage path search reports `truncated` at the BFS cap; the
rate-limit subject digest is always keyed (HMAC with a configured pepper, the
service-role key, or a per-process random fallback).

RC follow-up audit (migration 0040) closed remaining decision-provenance
holes: references, evidence and assumptions must be inserted un-decided
(approval/verification/validation only through the decision endpoints);
decision timestamps are server-assigned (backdating/future-dating refused);
a recorded approver/verifier/validator cannot be reassigned and cannot be
silently cleared (only the account-deletion cascade or a substantive edit
invalidation reverts the decision); re-linking verified evidence invalidates
verification and moves the lineage edge; invalidation edits now sync lineage
and activity; human content cannot carry AI generation metadata; record
creation/decision/generation timestamps are server-assigned and immutable;
and `persist_concept_generation` validates its `input_sources` against the
database.

## Tech stack

- **Framework:** Next.js 16 (App Router, TypeScript, React 19, Tailwind CSS 4)
- **Database & Auth:** Supabase (PostgreSQL, Row Level Security, Supabase Auth)
- **Validation:** Zod 4
- **Testing:** Vitest 5 (+ `pg` for database integration tests)
- **Package manager:** pnpm 12 (Node.js 26.15.1 pinned via `devEngines.runtime`)
- **AI gateway:** NexRouter (OpenAI-compatible Chat Completions, server-only)
- **Deployment target:** Vercel

## Prerequisites

- Node.js 26.15.1 (pnpm can provision it: `pnpm install` / `pnpm runtime set node 26.15.1`)
- pnpm 12
- Docker (optional, for local Supabase)
- Supabase CLI (pinned devDependency: `supabase`, run via `pnpm exec supabase` or the `db:*` scripts)

## Setup

```bash
# 1. Install dependencies (provisions the pinned Node runtime)
pnpm install

# 2. Configure environment
cp .env.example .env.local
# fill in NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
# and, if AI features are used, NEXROUTER_API_KEY and NEXROUTER_MODEL

# 3. Start local Supabase (optional, requires Docker)
pnpm db:start
pnpm db:reset   # applies supabase/migrations + supabase/seed.sql

# 4. Run the app
pnpm dev
```

## Database

Migrations live in `supabase/migrations/` and are applied in filename order:

| Migration | Contents |
|---|---|
| `...0001_enums.sql` | Domain enums (roles, statuses, lineage types, classifications) |
| `...0002_core_identity_projects.sql` | `profiles`, `projects`, `project_members`, ownership triggers |
| `...0003_ideas_versions.sql` | `ideas`, `idea_versions`, automatic version snapshots |
| `...0004_references_elements.sql` | `references`, `extracted_elements`, source-info constraints |
| `...0005_concepts_decisions.sql` | `concepts`, `concept_branches`, `decisions` |
| `...0006_lineage.sql` | `lineage_nodes`, `lineage_edges`, referential integrity triggers |
| `...0007_evaluations_evidence.sql` | `evaluations`, `evidence_records`, provenance constraints |
| `...0008_collaboration_blueprints_ai.sql` | `comments`, `activity_logs`, `blueprints`, `ai_usage_logs` |
| `...0009_auth_helpers.sql` | `private` schema authorization helper functions |
| `...0010_rls_policies.sql` | Row Level Security policies for every table |
| `...0011_security_hardening.sql` | Trigger execute grants revoked; append-only `activity_logs` trigger |
| `...0012_phase3b_integrity.sql` | Idea version immutability; same-project reference/element links; no project moves; AI-approval guard |
| `...0013_phase3c_concept_integrity.sql` | Concept/branch/decision integrity, cycle prevention, append-only decisions & branches, concept selection table, archive-first deletion |
| `...0014_phase4a_ai_infrastructure.sql` | AI usage log extensions + INSERT policy; atomic quota ledger and functions |
| `...0015_phase4a5_hardening.sql` | Project+user quota locking, server lease, server-only usage writes, per-attempt columns, idempotency table/functions |
| `...0016_phase4a6_budget_and_attempts.sql` | Estimated-cost budget reservation/settlement; 'started' usage status |
| `...0017_phase4a6_attempt_lifecycle.sql` | Durable attempt lifecycle on ai_usage_logs (started_at/finished_at, single-finalization trigger) |
| `...0018_phase4b1_idea_analyses.sql` | Immutable idea_analyses runs, ANALYSIS lineage node type + DERIVED_FROM chain, analysis-aware idea deletion guard |
| `...0019_phase4b2_problem_identification.sql` | problem_identification analysis type + validation_status on idea_analyses, updated immutability/lineage triggers |
| `...0020_phase4b2_least_privilege.sql` | Least-privilege table grants for authenticated (drop default ALL grants incl. TRUNCATE; restore select/insert only for immutable/service ledgers) |
| `...0021_phase4b3_idea_dna.sql` | idea_dna analysis type + lineage label in the shared idea_analyses ledger |
| `...0022_phase4b4_review_workflow.sql` | Append-only idea_analysis_reviews + review_idea_analysis RPC + lineage review sync |
| `...0023_phase4d_concept_generation.sql` | Immutable concept_generation_runs, atomic persist_concept_generation RPC, CONCEPT lineage nodes |
| `...0024_phase4e_project_assistant.sql` | Immutable assistant_queries ledger, submit_assistant_query RPC, bounded-context citation ledger |
| `...0025_phase4c_reference_intelligence.sql` | Reference extraction / discovery / transformation ledgers, suggestion-backed references, source_excerpt, reference/element/transformation lineage |
| `...0026_phase6_evaluations_evidence.sql` | Evaluation criteria, evaluation/evidence extensions, assumptions with validation outcomes, verification invariants, EVALUATION/EVIDENCE lineage |
| `...0027_phase7_blueprints.sql` | Versioned immutable blueprints (source version chain, snapshot hash), blueprint provenance, OUTCOME lineage nodes |
| `...0028_phase8_collaboration.sql` | Comment integrity (immutable identity), trigger-written append-only activity history, contributor/activity summary RPCs, activity_logs INSERT revoked from authenticated |
| `...0029_phase8_cascade_safe_fks.sql` | Project-referencing FKs made DEFERRABLE INITIALLY DEFERRED so user-account deletion cascades cannot race the FK check |
| `...0030_phase10_hardening.sql` | Revoke trigger-only lineage helpers from authenticated; add FK indexes for new list endpoints |
| `...0031_phase_r1_content_approval.sql` | Append-only content_approvals ledger + review_content_approval RPC + approval guard triggers for AI concepts/elements |
| `...0032_phase_r2_lineage_completeness.sql` | Eager RAW_IDEA nodes for idea versions, CONCEPT nodes for human concepts, DECISION nodes |
| `...0033_phase_r3_evaluation_suggestions.sql` | Immutable evaluation_suggestion_runs ledger, immutable AI prediction evaluations, persist_evaluation_suggestions RPC |
| `...0034_phase_r1_approval_integrity.sql` | Approval integrity: INSERT guard, stricter cascade, read-only lineage/approval ledgers for authenticated, invalidation on edit, provenance immutability, reference approver guard, edge sync |
| `...0035_phase_r2_lineage_relations.sql` | Lineage relations: version succession DERIVED_FROM, branch INSPIRED_BY, selection SELECTED_AS edges |
| `...0036_phase_p_http_rate_limiting.sql` | Database-backed HTTP rate limiting: `http_rate_limit_events` (private table) + `consume_http_rate_limit` RPC (an `ai_invoke` bucket is keyed by `auth.uid()`) |
| `...0037_phase_p_authz_hardening.sql` | Authorization & attribution hardening: membership rules trigger, session-bound immutable attribution, idea versioning/legacy-analysis guard, reference approval metadata, owner-only idea deletion, immutable element source reference, `persist_idea_analysis` RPC (direct `idea_analyses` inserts revoked) |
| `...0038_phase_rc_audit_fixes.sql` | RC audit fixes: rate-limit prune bypass closed (fixed 24h retention, count by window), AI provenance attestation (AI-origin content and run ledgers require a recorded successful `ai_usage_logs` request), assistant request-group uniqueness |
| `...0039_phase_rc_invalidation.sql` | Human-decision invalidation on substantive edit: approved reference returns to `suggested`, validated assumption to `unverified`, verified evidence to `unverified` (last verified evidence of a `verified_fact` evaluation refuses the edit) |
| `...0040_phase_rc_decision_provenance.sql` | RC follow-up: initial-state inserts for references/evidence/assumptions, server-assigned decision timestamps, immutable decision actor and suggestion link, no silent un-approval, evidence re-link invalidation + lineage edge sync, invalidation activity/lineage sync, AI-metadata consistency on human content, server-assigned immutable record timestamps, validated concept-generation RPC `input_sources` |

### Applying migrations to your own Supabase project

No remote project is linked by this repository. To apply migrations:

```bash
# Option A: local development
pnpm db:start
pnpm db:reset

# Option B: your hosted Supabase project
pnpm exec supabase login
pnpm exec supabase link --project-ref <your-project-ref>
pnpm db:push
```

Then regenerate TypeScript types from your project:

```bash
pnpm db:types   # supabase gen types typescript --schema public > src/types/database.ts
```

### Authorization model

- Every table has RLS enabled and forced.
- Roles: `owner` > `admin` > `editor` > `viewer`.
- Policy helpers live in the non-exposed `private` schema (`private.is_project_member`,
  `private.can_edit_project`, `private.can_manage_project`, `private.is_project_owner`,
  etc.) and read `auth.uid()`.
- The project owner membership is protected by triggers and cannot be removed or
  demoted; `projects.owner_id` cannot be changed directly.
- Lineage nodes that reference real records are validated against the backing
  table and must belong to the same project; edges must connect nodes in the same
  project.
- AI predictions cannot be recorded as `verified_fact`; AI-originated lineage
  records are marked `ai_suggestion` until approved by a human.
- `service_role` bypasses RLS and is only exposed through `src/lib/supabase/admin.ts`,
  which is server-only and lint-restricted.
- Attribution columns (creator/collector/decider), approval metadata,
  provenance fields, idea versioning and membership rules are enforced by
  database triggers/RPCs as well as the services (migration 0037); direct
  Data API calls cannot forge them.
- HTTP rate limiting is database-backed (`http_rate_limit_events` is not
  readable or writable by clients; only `consume_http_rate_limit` is
  executable, with the AI bucket keyed by `auth.uid()`).
- Every response carries baseline security headers (CSP with
  `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy`) set in `next.config.ts`.

## Deployment

Not yet performed by this repository (no deployment is authorized from the
development environment). When deploying (the intended target is Vercel +
hosted Supabase):

1. Apply all migrations `0001`–`0037` to the hosted database (`pnpm db:push`
   against a linked project — never from an automated agent without explicit
   approval). Regenerate `src/types/database.ts` with `pnpm db:types`.
2. Configure environment variables from `.env.example`: required
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY` (server-only; needed for AI usage logging and
   the rate-limit pepper fallback), and `NEXROUTER_API_KEY` +
   `NEXROUTER_MODEL_*` if AI features are enabled. Optionally set
   `HTTP_RATE_LIMIT_*` and `NEXROUTER_PRICING`.
3. Build and start: `pnpm build && pnpm start` (Vercel runs the build).
4. Ensure the deployed proxy forwards `X-Forwarded-For` (Vercel does); the
   auth rate limit keys on the left-most client IP. The AI rate limit is keyed
   in the database by the verified user id, so it cannot be spoofed via
   headers.
5. Verify: `GET /api/auth/me` returns `401`, `/login` renders, security
   headers (`X-Frame-Options: DENY`, CSP, `Referrer-Policy`) are present, and
   a login attempt past the limit returns `429` with `Retry-After`.
6. Live NexRouter execution has **not** been verified in this environment (no
   credentials); use `tests/integration/nexrouter-live.test.ts` with real
   credentials in a safe environment.

## Environment variables

See `.env.example`. Rules:

- Only `NEXT_PUBLIC_*` variables reach the browser; they are never secrets.
- `SUPABASE_SERVICE_ROLE_KEY` and `NEXROUTER_*` are server-only.
- `HTTP_RATE_LIMIT_*` control the database-backed HTTP rate limits (auth per
  IP / per account, AI per session user). `HTTP_RATE_LIMIT_PEPPER` optionally
  keys the subject digests (falls back to the service-role key).
- Never commit `.env.local`; it is git-ignored.
- No credentials are hardcoded; model IDs, API keys, and prices are never in source.

## Scripts

| Command | Purpose |
|---|---|
| `pnpm dev` | Start the Next.js dev server |
| `pnpm build` | Production build |
| `pnpm start` | Run the production build |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | TypeScript (`tsc --noEmit`) |
| `pnpm test` | Run all Vitest tests |
| `pnpm test:db` | Run database integration tests (optional mode: skips if no DB) |
| `pnpm test:db:required` | Run database integration tests (required mode: fails without a DB) |
| `pnpm db:types` | Regenerate Supabase database types (pinned Supabase CLI) |
| `pnpm db:start` / `db:stop` / `db:reset` / `db:push` | Local Supabase lifecycle and migration push |

## Testing

```bash
pnpm test              # unit tests always run; integration tests self-skip without a DB
pnpm test:db           # optional DB mode: runs integration tests, skips if no DB
pnpm test:db:required  # required DB mode: fails if TEST_DATABASE_URL is missing/unreachable
```

Integration tests default to the local Supabase database
(`postgresql://postgres:postgres@127.0.0.1:54322/postgres`) and can be pointed at
any migrated Postgres via `TEST_DATABASE_URL`. They exercise RLS isolation,
role permissions, version snapshots, lineage integrity, provenance constraints,
and (when the local Supabase stack is running) real Supabase Auth + PostgREST
JWT flows.

`pnpm test:db:required` sets `KARSAVENA_REQUIRE_DB=1`; in that mode a missing
`TEST_DATABASE_URL` or an unreachable database is a hard failure and no test may
be skipped. Use it for database verification and CI:

```bash
TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres" pnpm test:db:required
```

The Supabase CLI is pinned as a devDependency (`supabase`), so `pnpm db:types`
and the `db:*` scripts run reproducibly with `pnpm exec` without `pnpm dlx`.

## Project structure

```
src/
  app/
    api/auth/           register, login, logout, me, profile
    api/projects/       project CRUD + members routes
  lib/
    api/                Route handler wrapper, pagination meta, JSON envelopes
    auth/               roles, session, authorization, membership rules, auth errors
    env/                public/server environment validation
    errors/             AppError, error envelope, database error helper
    security/           structured, redacting logger
    supabase/           server, browser, and admin clients
    validation/         Zod input parsing helpers
  repositories/         database access (projects, members, profiles)
  schemas/              Zod schemas (auth, project, member, common)
  services/             business logic (auth, profile, project, member)
  proxy.ts              Next.js 16 proxy (session refresh)
  types/                domain types + generated database types
supabase/
  config.toml           Local Supabase configuration
  migrations/           Version-controlled SQL migrations
  seed.sql              Local seed (intentionally empty)
docs/
  api.md                Phase 3A API reference
  authorization-test-plan.md
tests/
  unit/                 Pure unit tests (schemas, rules, services)
  integration/          DB/RLS, Supabase Auth E2E, and HTTP API E2E tests
  stubs/                Test-only module stubs
```

## Security notes

- Never trust a user-provided `project_id` without checking membership
  (`requireProjectPermission`).
- Never log API keys, tokens, prompts, or request bodies (the logger redacts
  sensitive keys defensively).
- Secrets never appear in `NEXT_PUBLIC_*` variables.
- `.env.local` is ignored by Git; `.env.example` holds placeholders only.
