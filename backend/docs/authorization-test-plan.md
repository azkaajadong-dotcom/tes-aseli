# Authorization Policy Test Plan

This document records the authorization model and how each rule is verified.
It separates what is **implemented and tested** from what is **planned**.

## Role model

`owner > admin > editor > viewer`

| Capability | owner | admin | editor | viewer |
|---|:--:|:--:|:--:|:--:|
| Read project & content | ✅ | ✅ | ✅ | ✅ |
| Comment | ✅ | ✅ | ✅ | ✅ |
| Create/update/delete content | ✅ | ✅ | ✅ | ❌ |
| Invoke AI features | ✅ | ✅ | ✅ | ❌ |
| Update project settings | ✅ | ✅ | ❌ | ❌ |
| Manage members (non-owner) | ✅ | ✅ | ❌ | ❌ |
| Delete project | ✅ | ❌ | ❌ | ❌ |

## Layer 1 — Row Level Security (database)

All 18 tables have RLS enabled and forced. Policies call SECURITY DEFINER
helpers in the `private` schema (`private.is_project_member`,
`private.can_edit_project`, `private.can_manage_project`,
`private.is_project_owner`, `private.shares_project_with`).

| Rule | Enforcement | Automated test |
|---|---|---|
| Non-members cannot read a project | `projects_select_member` (members or owner) | ✅ `isolates projects across users`, E2E `lets the owner read the project and hides it from outsiders` |
| Project owner can create via Data API `return=representation` | `projects_select_member` includes `owner_id = auth.uid()` (RETURNING check runs before the owner-membership trigger) | ✅ E2E `Supabase Auth + PostgREST RLS end-to-end` |
| Non-members cannot read project child rows | `*_select_member` policies | ✅ `hides comments and activity logs from non-members`, `hides AI usage logs from unrelated users` |
| Viewers cannot write content | `*_insert_editor` policies | ✅ `blocks a viewer from writing content but allows reading` |
| Only the creator inserts a project as themselves | `projects_insert_own` | covered indirectly by setup insert |
| Owner membership cannot be removed/demoted | `project_members_*` policies + `protect_project_owner_membership` trigger | ✅ `prevents an admin from removing or demoting the project owner` |
| Ownership cannot be changed directly | `prevent_project_owner_change` trigger | ✅ `prevents direct ownership changes on projects` |
| Users can read/update only their own profile | `profiles_select_self_or_collaborator`, `profiles_update_self` | planned (Phase 3) |
| Activity logs are append-only | no UPDATE/DELETE policy + `prevent_activity_log_mutation` trigger (blocks privileged rewrites too) | ✅ `keeps activity logs append-only for authenticated users` (RLS filter and trigger) |
| AI usage logs visible to self or project managers | `ai_usage_logs_select_own_or_manager` | ✅ own vs outsider; manager path planned |
| Trigger functions not executable by anon/authenticated | `revoke all on function ... from public, anon, authenticated` (migration 0011) | ✅ `revokes EXECUTE on public trigger functions` |
| Private helpers not executable by anon | `revoke all on all functions in schema private from public, anon` | ✅ `revokes EXECUTE on private helpers` |

## Layer 2 — Application authorization

`src/lib/auth/authorization.ts`:

- `getProjectMembership` returns `null` for non-members (RLS hides the row) and
  on lookup errors — it never fails open.
- `requireProjectPermission` throws `NOT_FOUND` (404) for non-members so the
  existence of a project id is not leaked, and `FORBIDDEN` (403) for members
  lacking the permission.

| Rule | Test |
|---|---|
| Returns membership for a member | ✅ `tests/unit/authorization.test.ts` |
| Returns null for non-member | ✅ |
| Returns null on DB error (fail closed) | ✅ |
| 404 for non-member | ✅ |
| 403 for viewer write attempt | ✅ |
| Editor can write | ✅ |
| Admin cannot delete project | ✅ |
| Viewer cannot escalate own role via Data API | — | ✅ E2E `prevents a viewer from escalating their own role` |
| Outsider cannot insert using forged project_id | — | ✅ E2E `blocks an outsider from inserting into another project via forged project_id` |
| Unauthenticated table access rejected | — | ✅ E2E `rejects unauthenticated (anon) table access` |

## Layer 3 — Route handlers (Phase 3A, implemented)

Every route handler:

1. Calls `requireAuthenticatedUser()` — 401 when unauthenticated.
2. Calls `requireProjectPermission(supabase, user, projectId, permission)`
   before any data access; never trusts a client-supplied `projectId`.
3. Validates input with strict Zod schemas; returns the standard
   `{ error: { code, message, details? } }` envelope via `withErrorHandling`.
4. Uses the caller's authenticated Supabase client (RLS enforced); the
   service-role client is never used in Phase 3A.
5. Takes `owner_id` / profile id / actor id from the verified session, never
   from the request body.

Membership rules (`src/lib/auth/membership-rules.ts`, pure + unit-tested):
owner > admin > editor > viewer; actors manage only targets strictly below
their role; only roles strictly below the actor's are assignable; `owner` is
never assignable; no self-modification; owner membership immutable.

API-level tests (`tests/integration/api.test.ts`, real Next server + local
Supabase):

- Unauthenticated requests to protected endpoints → 401 ✅
- Outsider with a valid project id → 404 on project and member endpoints ✅
- Viewer cannot update/delete project or manage members → 403 ✅
- Editor cannot update project or manage members → 403 ✅
- Admin can manage editor/viewer but not owner/self/other admins → 403 ✅
- Admin cannot grant admin or owner; owner cannot grant owner → 403/422 ✅
- Owner cannot change own role; cannot remove owner membership → 403 ✅
- Duplicate membership → 409; unknown user → 404 ✅
- Invalid UUID / unknown query param / unknown body field → 422 ✅
- Registration duplicate → 409; bad credentials → 401; safe error messages ✅
- Profile PATCH ignores/rejects any attempt to target another user ✅
- Pagination and allowlisted sorting ✅

## Manual verification commands

With a migrated database (`TEST_DATABASE_URL`):

```bash
pnpm test:db:required   # fails (not skips) when the database is missing
```

Local Supabase (Docker):

```bash
pnpm db:start
pnpm db:reset
pnpm test:db:required
```


## Phase P additions (migration 0037)

| Rule | Enforcement | Automated test |
|---|---|---|
| Only owner/admin manage membership; targets strictly below actor; assignable roles strictly below actor (never owner); no self-modification; inviter = session user; membership identity/inviter immutable | `project_members_enforce_management` trigger + `project_members_*` RLS policies | ✅ `api-authorization-hardening.test.ts` (direct SQL as authenticated), `api.test.ts` role hierarchy |
| Creator/collector/decider attribution = session user on insert and immutable on update (ideas, references, evaluation criteria, evaluations, evidence, assumptions, blueprints, decisions) | `protect_attribution` triggers | ✅ `api-authorization-hardening.test.ts` |
| Reference approval metadata requires approved status; approver = session user | `validate_reference_links` | ✅ `api-approval-integrity.test.ts`, `api-authorization-hardening.test.ts` |
| Idea `current_version` managed by content versioning; legacy analysis columns frozen for session callers | `ideas_verify_versioning` trigger | ✅ `api-authorization-hardening.test.ts` |
| Extracted element source reference immutable | `protect_content_provenance` (includes `reference_id`) | ✅ `api-authorization-hardening.test.ts` |
| Idea hard deletion owner-only (DB policy) | `ideas_delete_owner` policy | ✅ `api-authorization-hardening.test.ts` (direct delete filtered to 0 rows; API 403 for editor) |
| `idea_analyses` insert only via `persist_idea_analysis` RPC (permission + links re-checked; created_by = auth.uid()) | grant revoke + RPC | ✅ `api-authorization-hardening.test.ts`, `api-idea-analysis.test.ts` |
| HTTP rate limits: auth per-IP + per-account; AI per session user (DB-derived); 429 + Retry-After; concurrency safe; users isolated | `consume_http_rate_limit` RPC + route enforcement | ✅ `http-rate-limit-db.test.ts`, `api-rate-limiting.test.ts` |
| Out-of-range pagination returns an empty page with the accurate filtered total | `executePagedQuery` + shared query schemas | ✅ `api-pagination.test.ts`, `assistant-repository.test.ts` |
| Security headers + login redirect restricted to same-origin relative paths | `next.config.ts`; login page guard | ✅ `api-pagination.test.ts` (headers); code guard |
| Anonymous AI requests rejected before limiter; non-members 404 on project resources | session + authorization helpers | ✅ `product-journey.test.ts` |
