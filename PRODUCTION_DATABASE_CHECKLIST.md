# KARSAVENA — Production Database Checklist

Audited 2026-12-29 against `backend/supabase/migrations/` (40 files,
`0001`–`0040`), `backend/supabase/config.toml` and the local Supabase stack.

> **Do not run any migration against the hosted production database without
> explicit owner approval.** This document is the pre-flight audit; the
> approval gate is at the end.

## 1. Migration inventory and order

Migrations are applied strictly in filename order (timestamp prefix
`202612270000NN`). They are additive: each migration `NN` assumes `0001…NN-1`.

| # | File | Main effect |
|---|---|---|
| 0001 | `enums.sql` | 15 enums (`project_role`, `project_status`, `idea_status`, `reference_status`, `concept_status`, `lineage_node_type`, `lineage_edge_type`, `lineage_origin`, `approval_status`, `data_classification`, `evaluation_type`, `evidence_type`, `evidence_verification_status`, `blueprint_generation_type`, `ai_request_status`) |
| 0002 | `core_identity_projects.sql` | `profiles` (FK → `auth.users(id)`), `projects`, `project_members`, ownership triggers |
| 0003 | `ideas_versions.sql` | `ideas`, immutable `idea_versions` |
| 0004 | `references_elements.sql` | `references`, `extracted_elements` |
| 0005 | `concepts_decisions.sql` | `concepts`, `concept_branches`, `decisions` |
| 0006 | `lineage.sql` | `lineage_nodes`, `lineage_edges`, referential integrity triggers |
| 0007 | `evaluations_evidence.sql` | `evaluations`, `evidence_records` |
| 0008 | `collaboration_blueprints_ai.sql` | `comments`, `activity_logs`, `blueprints`, `ai_usage_logs` |
| 0009 | `auth_helpers.sql` | SECURITY DEFINER role helpers (RLS support) |
| 0010 | `rls_policies.sql` | RLS enabled on every table + policies (77 policies total at the end) |
| 0011 | `security_hardening.sql` | trigger function `search_path` / EXECUTE hardening |
| 0012–0013 | integrity | Idea/reference/concept/decision/selection integrity triggers |
| 0014–0017 | AI infrastructure | `ai_quota_reservations`, `ai_idempotency_keys`, budget/attempt ledger |
| 0018–0022 | idea analyses | `idea_analyses` (immutable ledger), `idea_analysis_reviews` |
| 0023 | concept generation | `concept_generation_runs`, `persist_concept_generation` RPC |
| 0024 | project assistant | `assistant_queries` |
| 0025 | reference intelligence | `reference_extractions`, `reference_discovery_runs`, `reference_suggestions`, `element_transformation_runs` |
| 0026 | evaluations/evidence | `evaluation_criteria`, `assumptions` |
| 0027 | blueprints | immutable versioned blueprints |
| 0028–0029 | collaboration | comments/activity triggers, cascade-safe FKs |
| 0030 | hardening | RLS/privilege fixes |
| 0031–0035 | review workflow | `content_approvals`, lineage completeness, evaluation suggestions, approval integrity |
| 0036 | rate limiting | `http_rate_limit_events`, `consume_http_rate_limit` SECURITY DEFINER RPC |
| 0037–0040 | final hardening | authz hardening, audit fixes, invalidation, decision provenance |

**Totals**: 34 tables, 15 enums (+2 `alter type … add value`), 112 indexes,
159 functions, 189 triggers, 77 policies. All 34 tables have
`ENABLE ROW LEVEL SECURITY` **and** `FORCE ROW LEVEL SECURITY`.

## 2. Dependencies and compatibility

- **PostgreSQL 17** (`config.toml` `major_version = 17`) — the hosted Supabase
  project must also be PG 17.
- **`auth.users`**: `profiles.id` references `auth.users(id) ON DELETE CASCADE`
  (migration 0002). The `auth` schema and `auth.uid()` exist only in Supabase
  (hosted or local stack) — not in a plain Postgres.
- **Extensions**: no `create extension` is used; only `gen_random_uuid()`
  (built into PG 13+ `pgcrypto`-free core). No `pgvector`, `pg_cron` or
  `pg_net` dependency. **Storage is not used** (no buckets/objects tables in
  migrations).
- **Schema names**: everything lives in `public`; helper functions in
  `public` (some SECURITY DEFINER with `search_path = ''`).

## 3. Destructive-statement audit

Scanned all migrations for `drop table`, `truncate`, `drop schema`:

- **No** `drop table`, `truncate`, or `drop schema` statements exist.
- `drop function if exists` (migrations 0015/0016) replaces AI quota RPCs to
  change signatures — safe on a fresh database; they are re-created later in
  the same migration.
- `drop policy if exists` / `revoke …` appear in hardening migrations — they
  only replace policies/grants, never rows.
- `delete from …, create function …` in migrations 0023/0025/0026/0027/0031/0032:
  these are **inside trigger functions** (cleanup triggers that remove derived
  lineage/approval rows when a parent row is deleted), not top-level data
  loss.
- **No seed data** is inserted by migrations. `supabase/seed.sql` is
  intentionally empty (no fake users/projects).

Conclusion: **applying these 40 migrations to an empty hosted project is
non-destructive**. Running them against an existing populated database has
not been evaluated because no production database exists yet.

## 4. RLS and authorization verification (local)

Verified on the local Supabase stack (127.0.0.1:54322):

- 34/34 public tables have `relrowsecurity = true` and `relforcerowsecurity = true`.
- 77 policies in `public`.
- `supabase migration list` → all 40 migrations applied locally with matching
  timestamps.
- `supabase db diff` → **No schema changes found** (local schema equals the 40
  migrations).
- Database types (`src/types/database.ts`) match the generated types (34
  tables, same functions/enums).
- Backend DB integration tests: **31 test files / 282 tests passed**, 1 skipped
  (`KARSAVENA_REQUIRE_DB=1`, with `TEST_DATABASE_URL` loaded from the local
  `.env.local`). These tests exercise RLS, authorization, rate limiting,
  immutability, approval and provenance against the local Supabase Auth +
  PostgREST stack.

## 5. Production provisioning (owner actions)

These require the Supabase owner account; the agent has no Supabase cloud
credentials.

1. **Create the Supabase project** (Dashboard → New project):
   - Name: `karsavena`
   - Region: **Singapore (`ap-southeast-1`)** — closest to the Indonesian
     target users; alternative `ap-south-1` if latency testing says so.
   - Database password: generated by the owner, stored in a password manager
     (never posted in chat).
   - Plan: the project uses no Supabase Storage, so the free/Pro tier is
     sufficient; verify connection limits before launch.
2. **Auth settings** (Authentication → Providers):
   - Email provider enabled; **Confirm email**: decide per product
     requirement. The backend handles `requiresEmailConfirmation` (returns
     `403` on login until confirmed), so either setting works.
   - Site URL: `https://<frontend-production-url>`.
   - Redirect URLs: `https://<frontend-production-url>/**`.
   - Minimum password length: 8 (the frontend validates 8+; the local default
     is 6 — set `minimum_password_length = 8` in the hosted Auth settings if
     the field is available, otherwise keep frontend validation).
   - Disable anonymous sign-ins.
3. **API keys**: copy `Project URL`, `Publishable (anon) key`, and
   `service_role key` into Vercel env vars (see `PRODUCTION_ENVIRONMENT.md`);
   never commit them.
4. **Apply migrations** — **only after explicit approval** (Section 7):
   ```bash
   cd backend
   supabase link --project-ref <your-project-ref>
   supabase db push --linked --dry-run     # review first
   supabase db push --linked               # actual migration (approval required)
   ```
   Do **not** run `supabase db reset` against the production project.
5. **Verify**: `supabase migration list --linked` shows all 40 applied; the
   34 tables exist; RLS is enabled on all; `select count(*) from pg_policies
   where schemaname='public'` = 77; `select count(*) from pg_class c join
   pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and
   c.relkind='r' and c.relrowsecurity and c.relforcerowsecurity` = 34.
6. **Backup**: Supabase Pro daily backups (or `supabase db dump` before the
   migration is applied to any non-empty database).

## 6. Rollback strategy

- On a **fresh, empty** production project (the planned case): migrations are
  additive. A failed migration can be investigated; if a clean retry is needed,
  delete and recreate the project (no user data exists yet) — never run
  `db reset` on a populated project.
- Once users exist: use a pre-migration logical backup
  (`supabase db dump --linked -f backup-<date>.sql`) and restore to a **new**
  project if a migration must be reverted; there are no down-migrations.
- Point-in-time recovery (Supabase Pro) is the primary restore path for
  production data.

## 7. Approval gate — REQUIRED before production migration

**Status: NOT APPLIED TO ANY HOSTED DATABASE.**

| Item | Value |
|---|---|
| Migrations to apply | `20261227000001` … `20261227000040` (40 files, exact order) |
| Target | New, empty Supabase production project `karsavena` (to be created) |
| Schema change | 34 tables, 15 enums, 112 indexes, 159 functions, 189 triggers, 77 RLS policies (all additive) |
| Data loss risk | None on an empty project (no seed data; no drop/truncate) |
| Backup | Supabase daily backup (Pro) + `supabase db dump` before applying |
| Rollback | Recreate the empty project, or restore a pre-migration dump into a new project |
| Audit result | Clean (see §3–§4) |

**Required owner action:** explicitly approve applying these migrations
(e.g. “Approved: run production migrations for project <ref>”) after the
Supabase project exists and is linked. Until then, this workflow must not run
`supabase db push`.
