# KARSAVENA API — Phase 3A (Authentication & Project Management)

All endpoints are implemented as Next.js Route Handlers and require the
caller's Supabase session cookie unless marked public.

## Response envelope

Success:

```json
{ "data": <payload> }
```

Paginated lists add `meta`:

```json
{ "data": [ ... ], "meta": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 } }
```

Error:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [ ... ] } }
```

`details` is present only for validation errors and contains safe
`{ path, message }` issues. Internal errors never include provider messages,
stack traces, or SQL details.

All responses carry `Cache-Control: private, no-store`.

### Error codes and HTTP statuses

| Code | HTTP | When |
|---|---|---|
| `UNAUTHENTICATED` | 401 | Missing/invalid session, bad login credentials |
| `FORBIDDEN` | 403 | Authenticated member lacks the required role; email not confirmed; self-modification; owner-role protection |
| `NOT_FOUND` | 404 | Resource does not exist **or** caller is not a member (no existence leak) |
| `VALIDATION_ERROR` | 422 | Zod validation failed, malformed JSON, malformed UUID |
| `CONFLICT` | 409 | Duplicate email on register, duplicate membership |
| `RATE_LIMITED` | 429 | HTTP rate limit / AI quota or budget (includes `Retry-After` header and `details.retryAfterSeconds` for rate limits), or Supabase Auth rate limit |
| `AUTH_UNAVAILABLE` | 503 | Unexpected Supabase Auth/provider failure |
| `INTERNAL_ERROR` | 500 | Unexpected server/database error |

## Authentication

### `POST /api/auth/register` (public)

Body (strict — unknown fields rejected):

```json
{ "email": "user@example.com", "password": "at-least-8-chars", "displayName": "Optional Name" }
```

`201`:

```json
{
  "data": {
    "user": { "id": "uuid", "email": "user@example.com", "emailConfirmed": true, "createdAt": "..." },
    "requiresEmailConfirmation": false,
    "sessionEstablished": true
  }
}
```

- **Email confirmation disabled** (local default): a session is created
  immediately, auth cookies are set, `sessionEstablished: true`.
- **Email confirmation enabled** (typical hosted default): no session is
  returned; `requiresEmailConfirmation: true`, `sessionEstablished: false`. The
  user must click the emailed link before logging in.
- The `profiles` row is created by the `on_auth_user_created` database trigger;
  the API never inserts a profile row (no duplicates).
- Duplicate confirmed email → `409 CONFLICT`.
- Supabase Auth errors are mapped to safe codes (`weak_password` → 422, etc.).

### `POST /api/auth/login` (public)

Body: `{ "email": "...", "password": "..." }` → `200 { data: { user } }` with
session cookies set. Invalid credentials → `401`. Unconfirmed email → `403`.

### `POST /api/auth/logout`

Signs out of the current device (`scope: "local"`), revokes the refresh token
and clears cookies. Idempotent: `204` even without a session.

### `GET /api/auth/me`

Requires authentication. Verifies the session with `supabase.auth.getUser()`
(not `getSession()`).

`200`:

```json
{ "data": { "user": { ... }, "profile": { "id": "...", "displayName": "...", "avatarUrl": null, "createdAt": "...", "updatedAt": "..." } } }
```

### `PATCH /api/auth/profile`

Body (strict, at least one field): `{ "displayName"?: string, "avatarUrl"?: http(s) URL | null }`.
Only the caller's own profile can be updated (id comes from the verified
session; RLS `profiles_update_self` enforces the same). `200 { data: Profile }`.

## Projects

All project endpoints require authentication. Non-members receive `404` (RLS
hides the project); members without permission receive `403`.

### `GET /api/projects`

Query parameters (strict allowlist):

| Param | Values | Default |
|---|---|---|
| `page` | integer ≥ 1 | `1` |
| `pageSize` | integer 1–100 | `20` |
| `status` | `draft` \| `active` \| `archived` | – |
| `sort` | `created_at` \| `updated_at` \| `name` \| `status` | `updated_at` |
| `order` | `asc` \| `desc` | `desc` |

Returns projects the caller is a member of, each with the caller's `role`.

### `POST /api/projects`

Body (strict): `{ "name": string(1..200), "description"?: string|null, "status"?: "draft"|"active" }`.
`owner_id` is never accepted from the client; it is always the authenticated
user. `201 { data: ProjectWithRole }`. The owner membership is created by the
database trigger.

### `GET /api/projects/[id]`

`200 { data: ProjectWithRole }` (any member).

### `PATCH /api/projects/[id]`

Body (strict, at least one field): `{ "name"?, "description"?, "status"? }`.
Requires `project:update` (owner/admin). Setting `status: "archived"` archives
the project. `200 { data: ProjectWithRole }`.

### `DELETE /api/projects/[id]`

Requires `project:delete` (owner only). `204`. Cascades to all project data.

## Project members

### `GET /api/projects/[id]/members`

Any member. `200 { data: ProjectMemberView[] }` including profile summary
(`displayName`, `avatarUrl`).

### `POST /api/projects/[id]/members`

Body (strict): `{ "userId": uuid, "role": "admin" | "editor" | "viewer" }`
(default `viewer`). Requires `member:manage` (owner/admin).

Rules:
- A member can only assign roles strictly below their own; `owner` is never
  assignable.
- Self-add is forbidden (`403`).
- Duplicate membership → `409`; unknown user → `404`.
- `201 { data: ProjectMemberView }`.

### `PATCH /api/projects/[id]/members/[userId]`

Body (strict): `{ "role": "admin" | "editor" | "viewer" }`.
Requires `member:manage`. The target's current role must rank strictly below
the actor's; the actor cannot change their own role; the owner membership can
never be changed or demoted; ownership cannot be assigned/transferred here.
`200 { data: ProjectMemberView }`.

### `DELETE /api/projects/[id]/members/[userId]`

Requires `member:manage`. Target must rank strictly below the actor; cannot
remove the owner; cannot remove yourself. `204`.

## Role matrix

| Action | owner | admin | editor | viewer |
|---|:--:|:--:|:--:|:--:|
| Read project / list members | ✅ | ✅ | ✅ | ✅ |
| Update/archive project | ✅ | ✅ | ❌ | ❌ |
| Delete project | ✅ | ❌ | ❌ | ❌ |
| Add member (below own role) | ✅ | ✅ | ❌ | ❌ |
| Change/remove member (below own role) | ✅ | ✅ | ❌ | ❌ |
| Change own role / remove self | ❌ | ❌ | ❌ | ❌ |
| Assign or transfer owner | ❌ | ❌ | ❌ | ❌ |

## Notes on membership creation

Members are added by Supabase Auth user id (`userId`), not email. There is no
email invitation flow: the existing schema has no invitation table, and adding
one is out of scope for Phase 3A. The target user must already have an account
(profile row); the profile FK rejects unknown ids (`404`). A user who is not a
collaborator cannot be looked up through RLS, so the API does not expose an
account-existence check beyond the FK error.

---

# Phase 3B — Ideas, Versions, References & Extracted Elements

All endpoints require authentication and use the caller's RLS-enforced
Supabase client. Non-members receive `404`; members without the required
role receive `403`. Reads require `content:read` (all roles); writes require
`content:write` (owner/admin/editor). Responses use the same `{ data }` /
`{ error }` envelopes and `Cache-Control: private, no-store`.

## Ideas

Fields mirror `public.ideas`. Client-controlled: `title`, `rawIdea`,
`problemDescription`, `targetUsers`, `status`. Never accepted from the client:
`projectId`, `createdBy`, `currentVersion`, and the AI `analysis*` fields.

### `POST /api/projects/[id]/ideas`

Body (strict): `{ title (1..200), rawIdea (1..10000), problemDescription?, targetUsers?, status?: "draft"|"active" }`.
`201 { data: Idea }`. `created_by` is the session user; the database trigger
creates version 1.

### `GET /api/projects/[id]/ideas`

Query (strict allowlist): `page`, `pageSize` (1..100), `status`, `sort`
(`created_at|updated_at|title|status`), `order` (`asc|desc`).
`200 { data: Idea[], meta }`.

### `GET /api/ideas/[id]` · `PATCH /api/ideas/[id]` · `DELETE /api/ideas/[id]`

- `PATCH` accepts any subset of the create fields plus `status: "draft"|"active"|"archived"`.
  Archiving is `PATCH { "status": "archived" }`.
- **Versioning:** a `PATCH` that changes `title`, `rawIdea`, `problemDescription`
  or `targetUsers` makes the database trigger bump `current_version` and insert
  a new `idea_versions` row. A status-only change does not create a version.
  The service never writes `idea_versions`.
- `DELETE` → `204`. `idea_versions` cascade; `references.idea_id` and
  `concepts.idea_id` are set null.

## Idea version history (immutable)

### `GET /api/ideas/[id]/versions`

Returns versions newest-first: `{ id, ideaId, versionNumber, title, rawIdea,
problemDescription, targetUsers, changeSummary, createdBy, createdAt }`.

### `GET /api/ideas/[id]/versions/[versionId]`

Returns one version. Scoped by `idea_id`, so a version cannot be read through
another idea's URL. There are no write endpoints for versions; migration 0012
adds a trigger making `idea_versions` immutable even for privileged roles.

## References

Fields mirror `public.references`.

### `POST /api/projects/[id]/references`

Body (strict): `{ title (1..300), sourceType (1..60), sourceUrl? (http/https),
author?, publication?, publishedAt? (YYYY-MM-DD), summary?,
relevanceExplanation?, ideaId? }`.

- At least one real source identifier (`sourceUrl`, `publication` or `author`)
  is required (mirrors `references_has_source_info`).
- `ideaId` must belong to the same project (`404` otherwise).
- New references always start `status: "suggested"`, `origin: "human"`, with no
  approval metadata. `status`, `approvedBy`, `approvedAt`, `origin`, `createdBy`,
  `projectId` are rejected by the strict schema.

### `GET /api/projects/[id]/references`

Query: `page`, `pageSize`, `status`, `ideaId`, `sort`
(`created_at|updated_at|title|status`), `order`.

### `GET /api/references/[id]` · `PATCH /api/references/[id]` · `DELETE /api/references/[id]`

`PATCH` edits bibliographic fields and the `ideaId` link only; it never changes
approval status. Removing the last source identifier is a `422`. `DELETE`
cascades to extracted elements.

### `POST /api/references/[id]/decision`

Body: `{ "decision": "approve" | "reject" }`. The only way to change approval
status: approve sets `status: "approved"`, `approvedBy` = caller,
`approvedAt` = now; reject sets `status: "rejected"` and clears approval
metadata. Requires `content:write`. AI-suggested references cannot be approved
without a human approver (DB trigger).

Decision provenance (migration 0040): references are inserted only in
`suggested` state (decision fields must be NULL); `approvedAt` is assigned by
the database clock on an approve decision (a supplied timestamp is ignored);
the recorded `approvedBy` cannot be reassigned while approved (reject first);
clearing the approver silently is refused — only the approver-account deletion
cascade (or a substantive-content edit, which invalidates the approval)
reverts `status` to `suggested`. `sourceSuggestionId` is immutable once set.

## Extracted elements

Fields mirror `public.extracted_elements`. The source reference comes from the
route (or listing parent) — never from the body. The element inherits the
reference's project.

### `GET /api/references/[id]/elements`

Query: `page`, `pageSize`, `elementType`, `sort`
(`created_at|updated_at|label|element_type`), `order`. `200 { data, meta }`.

### `POST /api/references/[id]/elements`

Body (strict): `{ label (1..200), elementType? (1..60, default "other"),
content (1..5000), rationale? }`. `201 { data: ExtractedElement }`.

### `GET /api/elements/[id]` · `PATCH /api/elements/[id]` · `DELETE /api/elements/[id]`

`PATCH` updates `label`, `elementType`, `content`, `rationale`. `DELETE` → `204`.

## Integrity enforced in migration 0012

- `idea_versions` immutable (UPDATE/DELETE blocked except FK cascade).
- `ideas`, `references`, `extracted_elements` cannot change `project_id`.
- `references.idea_id` must reference an idea in the same project.
- `extracted_elements.reference_id` must reference a reference in the same project.
- AI-suggested references cannot transition to approved without an approver.

---

# Phase 3C — Concepts, Branching, Decisions & Selection

All endpoints require authentication and use the caller's RLS-enforced client.
Non-members receive `404`; members without `content:read`/`content:write`
receive `403`. Response envelopes and `Cache-Control: private, no-store` are
unchanged.

## Concepts

Fields mirror `public.concepts`. Client-controlled: `title`, `description`,
`differences`, `benefits`, `limitations`, `nextSteps`, `status` (create:
`draft|active`; update: `draft|active|archived`), and optional
`parentConceptId` (same-project concept). Never accepted from the client:
`projectId`, `ideaId`, `createdBy`, `origin`, `approvedBy`, `generation*`.

### `GET /api/ideas/[id]/concepts`

Query: `page`, `pageSize` (1..100), `status`, `sort`
(`created_at|updated_at|title|status`), `order`. `200 { data: Concept[], meta }`.

### `POST /api/ideas/[id]/concepts`

Body (strict): `{ title (1..200), description (1..10000), differences?,
benefits?, limitations?, nextSteps?, status?: "draft"|"active",
parentConceptId? }`. `project_id` is derived from the idea; `created_by` is the
session user. `201 { data: Concept }`. Creating alternatives never modifies
existing concepts.

### `GET /api/concepts/[id]` · `PATCH /api/concepts/[id]` · `DELETE /api/concepts/[id]`

- `PATCH` updates concept fields; `status: "archived"` archives.
- `DELETE` → `204`; **`409 CONFLICT`** when the concept has dependent history
  (branches, child concepts, decisions or selections) — archive instead.

## Branching

### `GET /api/concepts/[id]/branches`

`200 { data: { outgoing: Branch[], incoming: Branch[] } }`.

### `POST /api/concepts/[id]/branches`

Body (strict), exactly one of:
- `{ targetConceptId: uuid }` — link an existing concept in the same project; or
- `{ newConcept: { title, description, differences?, benefits?, limitations?, nextSteps? } }`
  — create a new child concept (`parentConceptId = source`) and link it.

Optional `branchReason` (≤3000). `201 { data: { branch, targetConceptId,
createdConcept } }`.

Rejections: self-branch `422`; duplicate edge `409`; target in another project
or unknown `404`; cycle (e.g. A→B→C→A) `409`. Graph rules are enforced in the
database (migration 0013): same-project endpoints, no self-loop, no duplicate,
no cycle (recursive CTE `private.concept_path_exists`), serialized per project
with `pg_advisory_xact_lock`. Branch rows are append-only.

### `DELETE /api/concepts/[id]/branches/[branchId]`

Removes the branch edge only; the child concept and deeper branches are
preserved. `204`. The branch must originate from the concept in the URL (`404`
otherwise).

## Comparison

### `POST /api/projects/[id]/concepts/compare`

Body (strict): `{ conceptIds: uuid[] }` — 2 to 5 unique concepts in the project.
`200 { data: { projectId, concepts: [{ id, title, description, differences,
benefits, limitations, nextSteps, status, parentConceptId, createdAt,
updatedAt }] } }` in **request order**. Cross-project or unknown ids → `404`;
invalid/duplicate/out-of-range → `422`. Returns stored fields only — no scores
or AI analysis.

## Decisions (append-only)

Fields mirror `public.decisions`. `decided_by` is always the session user;
`title` and `rationale` are required; `outcome` is one of `selected`,
`rejected`, `needs_revision`, `alternative_chosen`, or null.

### `GET /api/concepts/[id]/decisions`

Newest first. `200 { data: Decision[] }`.

### `POST /api/concepts/[id]/decisions`

Body (strict): `{ title (1..200), rationale (1..5000), outcome? }`.
`201 { data: Decision }`. There are no update/delete endpoints; migration 0013
makes decisions append-only even for privileged roles.

### `GET /api/projects/[id]/decisions`

Query: `page`, `pageSize`, `outcome`, `conceptId`, `order` (`asc|desc`).
`200 { data: Decision[], meta }`.

## Concept selection

### `POST /api/concepts/[id]/selection`

Body (strict): `{ reason (1..2000) }`. Appends a `concept_selections` row
(latest row per idea is the current selection) and an accompanying decision
with `outcome: "selected"`. `201 { data: { selection, decision } }`. Competing
concepts are untouched. `concept_selections` is append-only with RLS (members
select, editors insert as themselves).

## Idea deletion policy (changed in Phase 3C)

`DELETE /api/ideas/[id]` is now **owner-only** (`project:delete`) and is
refused with `409 CONFLICT` while the idea has dependent history (concepts,
references or evaluations). Archive with `PATCH { "status": "archived" }`
instead. Deleting an idea with no dependents still removes its version history.

---

# Phase 4B.1 — Idea Analysis

`POST /api/ideas/[id]/analysis` turns one existing idea version into a
structured AI analysis. Analysis runs are **immutable, provenance-pinned, and
always marked as AI suggestions** — the idea and its version history are never
modified.

## `POST /api/ideas/[id]/analysis`

Headers (required):
- `Idempotency-Key`: 8–200 chars of `[A-Za-z0-9._:-]`. A repeated request with
  the same key, user, project and payload never triggers a second paid provider
  call: a completed request is replayed (`200`, `replay: true`); an identical
  request still running returns `409`; reusing a key with a different payload
  returns `409`; a failed request may be retried with the same key.

Body (optional, strict): `{ "ideaVersionId"?: uuid }` — defaults to the idea's
current version. A version that does not belong to the idea is `404`.

Authorization: authenticated, project member with `content:write`
(owner/admin/editor). Viewers `403`; non-members `404` (no existence leak).
Archived ideas are rejected with `409` (restore to `draft`/`active` first).

Limits: `AI_MAX_INPUT_CHARS` (422 before any paid work), per-user/per-project
request quotas, concurrency and estimated-cost budgets (`429 RATE_LIMITED`).
Provider preflight runs before any paid call (missing key, unknown pricing,
missing logging client → `502 AI_UNAVAILABLE`).

`201` (new) / `200` (idempotent replay):

```json
{
  "data": {
    "analysis": {
      "id": "uuid",
      "projectId": "uuid",
      "ideaId": "uuid",
      "ideaVersionId": "uuid",
      "ideaVersionNumber": 1,
      "createdBy": "uuid",
      "analysisType": "idea_analysis",
      "origin": "ai_suggestion",
      "output": {
        "summary": "…",
        "purpose": "…",
        "problemSpace": "…",
        "targetAudience": ["…"],
        "keyCharacteristics": ["…"],
        "potentialStrengths": ["…"],
        "assumptionsToValidate": ["…"],
        "uncertainties": ["…"],
        "explorationQuestions": ["…"],
        "provenance": {
          "providedByUser": ["…"],
          "aiInferences": ["…"],
          "unknowns": ["…"],
          "needsValidation": ["…"]
        }
      },
      "promptId": "idea.analysis",
      "promptVersion": "2.0.0",
      "modelId": "vendor/model-x",
      "requestGroupId": "uuid",
      "corrected": false,
      "reviewStatus": "unreviewed",
      "reviewedBy": null,
      "reviewedAt": null,
      "createdAt": "2026-01-01T00:00:00.000Z"
    },
    "replay": false
  }
}
```

Errors: `401` unauthenticated, `403` viewer, `404` idea/version not found,
`409` archived idea / idempotency in progress / payload conflict, `422`
validation or input-size limit, `429` quota or budget, `502 AI_UNAVAILABLE`
(provider/preflight failure) or `AI_INVALID_OUTPUT` (AI output invalid after at
most one correction attempt), `500` persistence failure (never reported as
saved).

## `GET /api/ideas/[id]/analysis?page=&pageSize=&order=asc|desc`

Lists previous immutable analysis runs for the idea (newest first by default),
paginated with `meta`. Requires `content:read` (any member); non-members `404`.

## Persistence and traceability (migration 0018)

- `idea_analyses`: `id`, `project_id`, `idea_id`, `idea_version_id` (the exact
  analysed snapshot), `created_by`, `analysis_type`, `origin`
  (always `ai_suggestion`), `output` (jsonb), `prompt_id`, `prompt_version`,
  `model_id`, `request_group_id`, `corrected`, `review_status` (starts
  `unreviewed`; human review is a later workflow), `reviewed_by`/`reviewed_at`,
  `created_at`.
- Immutable: trigger blocks UPDATE/DELETE except review metadata and FK
  cascades; unique index on `request_group_id`.
- Lineage (recorded atomically on insert): a `RAW_IDEA` node for the version
  (`idea_versions`) ← `DERIVED_FROM` ← an `ANALYSIS` node (`idea_analyses`),
  both the analysis node and the edge marked `ai_suggestion` / `pending`.
- Idea hard-deletion is refused (`409`) once the idea has analyses.

---

# Phase 4B.2 — Problem Identification

`POST /api/ideas/[id]/problem-identification` produces a structured, validated
problem identification for one existing idea version: core problem, problem
context, affected groups, pain points, root-cause hypotheses, evidence (with a
nullable source and support strength), assumptions, severity estimate with
rationale, problem gaps, validation questions, a concise problem statement,
confidence with rationale, limitations and a provenance block.

Runs are stored in the **shared immutable `idea_analyses` ledger** with
`analysis_type = 'problem_identification'` (migration 0019) — the same table,
RLS, immutability and lineage chain as Phase 4B.1, kept isolated by
`analysis_type`. The idea and its version history are never modified.

## `POST /api/ideas/[id]/problem-identification`

Headers (required):
- `Idempotency-Key`: 8–200 chars of `[A-Za-z0-9._:-]`, scoped separately from
  idea-analysis keys (scope `problem_identification`). A completed request is
  replayed (`200`, `replay: true`) with no second provider call; an identical
  request still running is `409`; reusing a key with a different payload is
  `409`; a failed request may be retried with the same key.

Body (optional, strict): `{ "ideaVersionId"?: uuid }` — defaults to the idea's
current version. A version that does not belong to the idea is `404`.

Authorization: authenticated, project member with `content:write`
(owner/admin/editor). Viewers `403`; non-members `404` (no existence leak).
Archived ideas are rejected `409`.

Limits: `AI_MAX_INPUT_CHARS` (422 before any paid work), per-user/per-project
request quotas, concurrency and estimated-cost budgets (`429 RATE_LIMITED`).
Provider preflight runs before any paid call.

`201` (new) / `200` (idempotent replay):

```json
{
  "data": {
    "analysis": {
      "id": "uuid", "projectId": "uuid", "ideaId": "uuid",
      "ideaVersionId": "uuid", "ideaVersionNumber": 1, "createdBy": "uuid",
      "analysisType": "problem_identification", "origin": "ai_suggestion",
      "output": {
        "coreProblem": "…",
        "problemStatement": "…",
        "problemContext": "…",
        "affectedGroups": [{ "group": "…", "description": "…" }],
        "painPoints": [{ "painPoint": "…", "affectedGroup": "…", "description": "…" }],
        "rootCauseHypotheses": [{ "hypothesis": "…", "rationale": "…", "confidence": "low|medium|high" }],
        "evidence": [{ "claim": "…", "source": null, "supportStrength": "none|weak|moderate|strong", "notes": "…" }],
        "assumptions": [{ "assumption": "…", "rationale": "…" }],
        "severity": { "level": "unknown|low|medium|high|critical", "rationale": "…" },
        "problemGaps": ["…"],
        "validationQuestions": ["…"],
        "confidence": { "level": "low|medium|high", "rationale": "…" },
        "limitations": ["…"],
        "provenance": {
          "providedByUser": ["…"], "aiInferences": ["…"],
          "unknowns": ["…"], "needsValidation": ["…"]
        }
      },
      "promptId": "idea.problem_identification", "promptVersion": "2.0.0",
      "modelId": "vendor/model-x", "requestGroupId": "uuid", "corrected": false,
      "validationStatus": "schema_validated", "reviewStatus": "unreviewed",
      "reviewedBy": null, "reviewedAt": null, "createdAt": "…"
    },
    "replay": false
  }
}
```

Errors: same mapping as idea analysis (`401`, `403`, `404`, `409`, `422`,
`429`, `502 AI_UNAVAILABLE` / `AI_INVALID_OUTPUT`, `500` persistence failure).

## `GET /api/ideas/[id]/problem-identification?page=&pageSize=&order=asc|desc`

Lists previous immutable problem-identification runs for the idea (newest
first), paginated with `meta`, type-filtered to `problem_identification`.
Requires `content:read`; non-members `404`.

## Persistence and traceability (migration 0019)

- Reuses `idea_analyses`: `analysis_type` CHECK widened to
  `('idea_analysis', 'problem_identification')`; added
  `validation_status` (always `schema_validated`; invalid output is never
  persisted) and a `(idea_id, analysis_type, created_at desc)` index.
- The immutability trigger also guards `validation_status`; the lineage
  trigger labels problem-identification nodes "AI problem identification of:
  …" and still records `RAW_IDEA` version node ← `DERIVED_FROM` ← `ANALYSIS`
  node (`ai_suggestion`, `pending`).
- Only the immutable idea version is sent as AI input, so a run is fully
  reconstructable from its pinned `idea_version_id`.

---

# Phase 4B.3 — Idea DNA

`POST /api/ideas/[id]/dna` extracts the creative DNA of one idea version: core
purpose, fundamental mechanism, key attributes, functional and experiential
characteristics (each tagged `basis: "user_provided" | "ai_interpretation"`),
underlying principles, differentiating elements, constraints, dependencies,
creative opportunities, transformation directions and a provenance block.

Runs are stored in the shared immutable `idea_analyses` ledger with
`analysis_type = 'idea_dna'` (migration 0021). The idea and its version history
are never modified.

## `POST /api/ideas/[id]/dna`

Headers: `Idempotency-Key` (required, 8–200 chars; scope `idea_dna`).
Body (optional, strict): `{ "ideaVersionId"?: uuid }` (defaults to the current
version; a version belonging to another idea is `404`).

Authorization: `content:write` (owner/admin/editor); viewer `403`; non-member
`404`; archived idea `409`. Limits: `AI_MAX_INPUT_CHARS` (422), request quotas
and estimated-cost budgets (429), provider preflight (502).

`201` (new) / `200` (idempotent replay):

```json
{
  "data": {
    "analysis": {
      "id": "uuid", "projectId": "uuid", "ideaId": "uuid",
      "ideaVersionId": "uuid", "ideaVersionNumber": 1, "createdBy": "uuid",
      "analysisType": "idea_dna", "origin": "ai_suggestion",
      "output": {
        "corePurpose": "…",
        "fundamentalMechanism": "…",
        "keyAttributes": [{ "attribute": "…", "description": "…", "basis": "user_provided|ai_interpretation" }],
        "functionalCharacteristics": [{ "attribute": "…", "description": "…", "basis": "user_provided|ai_interpretation" }],
        "experientialCharacteristics": [{ "attribute": "…", "description": "…", "basis": "user_provided|ai_interpretation" }],
        "underlyingPrinciples": ["…"],
        "differentiatingElements": ["…"],
        "constraints": ["…"],
        "dependencies": ["…"],
        "creativeOpportunities": ["…"],
        "transformationDirections": ["…"],
        "provenance": { "providedByUser": ["…"], "aiInferences": ["…"], "unknowns": ["…"], "needsValidation": ["…"] }
      },
      "promptId": "idea.dna", "promptVersion": "2.0.0", "modelId": "…",
      "requestGroupId": "uuid", "corrected": false,
      "validationStatus": "schema_validated", "reviewStatus": "unreviewed",
      "reviewedBy": null, "reviewedAt": null, "createdAt": "…"
    },
    "replay": false
  }
}
```

## `GET /api/ideas/[id]/dna?page=&pageSize=&order=asc|desc`

Lists previous immutable Idea DNA runs (newest first), paginated, type-filtered
to `idea_dna`. Requires `content:read`; non-members `404`.

## Persistence (migration 0021)

- `idea_analyses.analysis_type` CHECK widened to include `'idea_dna'`; lineage
  trigger labels `idea_dna` nodes "AI idea DNA of: …" and records the same
  `RAW_IDEA` version node ← `DERIVED_FROM` ← `ANALYSIS` node chain
  (`ai_suggestion`, `pending`).

---

# Phase 4B.4 — AI Review Workflow

Human reviewers record decisions on immutable AI analysis runs (all analysis
types: `idea_analysis`, `problem_identification`, `idea_dna`). The AI output is
never modified; decisions are appended to `idea_analysis_reviews` and mirrored
onto the analysis' review columns and its lineage node.

## `POST /api/analyses/[id]/reviews`

Body (strict): `{ "decision": "accepted" | "rejected" | "revision_requested", "rationale": "…" }`.

Authorization: `content:write` (owner/admin/editor) on the analysis' project;
viewer `403`; non-member `404` (no existence leak); unauthenticated `401`.
The reviewer is always the authenticated user (never accepted from the body).

`201`:

```json
{
  "data": {
    "review": {
      "id": "uuid", "projectId": "uuid", "ideaId": "uuid",
      "analysisId": "uuid", "analysisType": "idea_dna",
      "reviewerId": "uuid", "decision": "accepted",
      "rationale": "…", "createdAt": "…"
    },
    "reviewStatus": "accepted",
    "reviewedBy": "uuid",
    "reviewedAt": "…"
  }
}
```

Decision → review status: `accepted` → `accepted`, `rejected` → `rejected`,
`revision_requested` → `revised`. Lineage node sync: accepted → `approved`
(approved_by/approved_at set), rejected → `rejected`, revision → `pending`.
A revision does **not** mutate the original run: a revised version is a new
immutable analysis run pinned to the same idea version.

## `GET /api/analyses/[id]/reviews?page=&pageSize=&order=asc|desc`

Append-only review history for the analysis (newest first), paginated with
`meta`. Requires `content:read`; non-members `404`.

## Persistence (migration 0022)

- `idea_analysis_reviews` (append-only; RLS member select / editor insert;
  grants select+insert only for authenticated).
- `review_idea_analysis(uuid, text, text)` SECURITY DEFINER RPC updates the
  analysis' review metadata and appends the audit row in one transaction.
- `idea_analyses` status/output remain immutable; only review metadata may
  change, and every change requires a reviewer + timestamp.

---

# Phase 5 — Creative Lineage Graph (read-only)

The lineage graph is assembled from `lineage_nodes` and `lineage_edges` (written
by domain triggers — e.g. analysis persistence records `RAW_IDEA` version node
← `DERIVED_FROM` ← `ANALYSIS` node — and review decisions sync
`approval_status`). The graph endpoints only read it.

## `GET /api/projects/[id]/lineage?nodeType=&limit=`

Returns `{ data: { projectId, nodes, edges, truncated } }`.

- `nodeType` (optional) filters nodes to one lineage type (`RAW_IDEA`,
  `REFERENCE`, `EXTRACTED_ELEMENT`, `TRANSFORMATION`, `CONCEPT`, `DECISION`,
  `EVIDENCE`, `EVALUATION`, `OUTCOME`, `ANALYSIS`); edges are limited to the
  returned node set.
- `limit` bounds nodes (1..500, default 500).
- Edges are read for the whole project through a **paged** reader
  (`executeAllPagesQuery`, ordered by `created_at, id`) because PostgREST caps
  one response at `max_rows` (1000 locally); the old single `.or()` node-id
  filter exceeded the gateway URL limit (HTTP 414) for large filtered graphs
  and has been removed. Filtering to the returned node set happens in memory.
- `truncated: true` means a ceiling was hit — either the node `limit` or the
  5000-edge read ceiling — so the returned graph is incomplete and must not be
  presented as complete (the UI shows a warning). A genuine database error is
  still a `500 INTERNAL_ERROR` and is never turned into a short graph.
- Each node: `id, projectId, nodeType, label, description, refTable, refId,
  origin (human|ai_suggestion), approvalStatus (pending|approved|rejected),
  actorId, approvedBy, approvedAt, metadata, createdAt`. Each edge: `id,
  projectId, sourceNodeId, targetNodeId, edgeType, label, origin,
  approvalStatus, actorId, metadata, createdAt`.

Requires `content:read` (any member); non-members `404` (RLS hides rows);
unauthenticated `401`.

## `GET /api/projects/[id]/lineage/path?from=<nodeId>&to=<nodeId>`

Returns the shortest **directed** path (following edge direction source →
target) between two nodes in the same project: `{ projectId, nodes, edges,
found, truncated }`. `found: false` with empty arrays when no directed path
exists. Both endpoints must belong to the project (`404` otherwise). Bounded
BFS (max 2000 edge traversals) over the paged project edge read (ceiling 5000
edges) and the first 500 nodes. `truncated: true` means the graph ceiling was
reached, so `found: false` is not conclusive (the UI words the warning
accordingly).

---

# Phase 4D — AI Concept Generation

`POST /api/ideas/[id]/concepts/generate` generates 1–5 alternative concepts
from an idea version (optionally using a pinned Idea DNA run, extracted
elements from the same project, and user instructions). Generated concepts
are persisted as `origin = 'ai_suggestion'`, `status = 'draft'` — **never
auto-approved** (`approvedBy`/`approvedAt` stay null until a human decision).

## `POST /api/ideas/[id]/concepts/generate`

Header: `Idempotency-Key` (required, 8–200 chars; scope `concept_generation`).
Body (optional, strict):
`{ "ideaVersionId"?: uuid, "dnaAnalysisId"?: uuid, "elementIds"?: uuid[] (≤20), "instructions"?: string (≤2000), "count"?: 1..5 (default 3) }`.

Authorization: `content:write`; viewer `403`; non-member `404`; archived idea
`409`. The DNA analysis and every extracted element must belong to the same
idea/project (`404` otherwise). Limits: `AI_MAX_INPUT_CHARS` (422), quotas and
budgets (429), preflight (502).

`201` (new) / `200` (idempotent replay):

```json
{
  "data": {
    "runId": "uuid",
    "concepts": [ { "id": "uuid", "title": "…", "description": "…", "differences": "…", "benefits": "…", "limitations": "…", "nextSteps": "…", "status": "draft", "origin": "ai_suggestion", "generationModel": "…", "generationPromptVersion": "3.0.0", "generationRunId": "uuid", "approvedBy": null, "approvedAt": null } ],
    "corrected": false,
    "replay": false
  }
}
```

## Persistence and lineage (migration 0023)

- `concept_generation_runs`: immutable record of the run (pinned
  `idea_version_id`, prompt/model metadata, `request_group_id`,
  `input_sources`, validated `output`); RLS member select; authenticated gets
  SELECT only (writes via the RPC).
- `concepts.generation_run_id` links each generated concept to its run.
- `persist_concept_generation(...)` SECURITY DEFINER RPC inserts the run and
  all concepts atomically after re-checking edit permission and same-project
  links.
- A trigger records a `CONCEPT` lineage node (`ai_suggestion`, `pending`)
  with a `DERIVED_FROM` edge to the pinned idea-version `RAW_IDEA` node; the
  node is removed if the concept is deleted.
- Re-running generation creates a new run and new concepts; earlier concepts
  and runs are preserved (no overwrite).

---

# Phase 4E — Project AI Assistant

`POST /api/projects/[id]/assistant` answers a user question about the project
from a bounded, RLS-scoped context (project, ideas, concepts, decisions,
references, extracted elements) and stores each validated answer as an
immutable `assistant_queries` record. The assistant never marks anything as
approved, verified or decided and never creates lineage nodes.

## `POST /api/projects/[id]/assistant`

Header: `Idempotency-Key` (required, 8–200 chars; scope `assistant`).
Body (strict): `{ "question": string (1..4000), "ideaId"?: uuid }`.
When `ideaId` is given the context contains only that idea (plus the rest of
the project sections); an idea from another project is `404`.

Authorization: `ai:invoke` (owner/admin/editor); viewer `403`; non-member `404`.
Limits: `AI_MAX_INPUT_CHARS` (422), quotas and budgets (429), preflight /
invalid model output (502).

- The context and question are wrapped as untrusted data with a random
  nonce-delimited block (`buildUntrustedUserMessage`).
- Citations are validated in code against the exact source keys
  (`<sourceType>:<id>`) included in the context: any citation to an invented
  or out-of-context source (including a wrong `sourceType`) is removed and
  counted in `rejectedCitations`; the stored output contains only kept
  citations.
- The parsed output is bounded before persistence (`answer` ≤ 8000 chars,
  `citations` ≤ 20, `limitations` ≤ 15, `confidence{rationale}` ≤ 1000).

`201` (new) / `200` (idempotent replay; same stored query, no new provider
call):

```json
{
  "data": {
    "query": {
      "id": "uuid",
      "projectId": "uuid",
      "ideaId": "uuid | null",
      "createdBy": "uuid",
      "promptId": "assistant.project",
      "promptVersion": "2.0.0",
      "modelId": "…",
      "requestGroupId": "uuid",
      "corrected": false,
      "validationStatus": "schema_validated",
      "question": "…",
      "output": {
        "answer": "…",
        "citations": [{ "sourceType": "idea", "sourceId": "uuid", "note": "…" }],
        "limitations": ["…"],
        "confidence": { "level": "medium", "rationale": "…" }
      },
      "rejectedCitations": 0,
      "contextIncluded": { "project": 1, "idea": 1, "concept": 0, "decision": 0, "reference": 0, "extracted_element": 0 },
      "contextTruncated": false,
      "createdAt": "…"
    },
    "replay": false
  }
}
```

## `GET /api/projects/[id]/assistant?page=&pageSize=&order=asc|desc`

Paginated history of stored assistant queries for the project (any member,
`content:read`; non-member `404`). `order` defaults to `desc` (newest first);
`pageSize` 1..100 (default 20). Returns `{ data: AssistantQuery[], meta }`. A
page past the last row is a valid empty page with the accurate total.

## Persistence (migration 0024)

- `assistant_queries`: immutable record (project, optional idea, creator,
  prompt id/version, model, `request_group_id`, `corrected`,
  `validation_status = 'schema_validated'`, question, validated output,
  `rejected_citations`, `context_included`, `context_truncated`). RLS
  member select; authenticated has SELECT only; a trigger blocks UPDATE/DELETE
  (only FK cascades nulling `created_by`/`idea_id`, or project cascade, are
  allowed).
- `submit_assistant_query(...)` SECURITY DEFINER RPC re-checks editor
  permission (`can_edit_project`) and that `ideaId` belongs to the project
  before inserting.
- Provider attempts and estimated cost are recorded in `ai_usage_logs` under
  `feature_name = 'assistant'` sharing the query's `request_group_id`.

---

# Phase 4C — Reference Intelligence

Three AI-assisted endpoints built on the centralized AI service (preflight,
quota/budget, durable attempts, idempotency, one correction attempt). All
require an `Idempotency-Key` header (8–200 chars) and editor permission
(`content:write`); non-members get `404`.

## `POST /api/references/[id]/extractions`

Header: `Idempotency-Key` (scope `reference_extraction`).
Body (strict): `{ "referenceText"?: string (20..30000), "ideaId"?: uuid }`.
`referenceText` is the text the user supplies; the reference URL is never
fetched and nothing outside the supplied text is used. When `referenceText` is
omitted the stored reference `summary` is used (must be at least 20 chars;
otherwise `422`).

The model extracts elements (`label`, `elementType`, `content`, `rationale`,
`sourceExcerpt`). `elementType` is one of: `design_principle`,
`functional_mechanism`, `material`, `structure`, `process`, `interaction`,
`visual_characteristic`, `behavioral_pattern`, `business_model`,
`user_experience`, `other`.

**Grounding:** each element must quote a verbatim `sourceExcerpt` present in
the supplied source text (compared after whitespace/case normalization; quotes
under 12 characters are rejected). Ungrounded elements are never persisted;
they are removed and counted in `extraction.rejectedCount`.

`201` (new) / `200` (idempotent replay):

```json
{
  "data": {
    "extraction": {
      "id": "uuid", "projectId": "uuid", "referenceId": "uuid", "createdBy": "uuid",
      "promptId": "references.element_extraction", "promptVersion": "2.0.0",
      "modelId": "…", "requestGroupId": "uuid", "corrected": false,
      "validationStatus": "schema_validated",
      "inputSource": "user_text | reference_summary",
      "inputSnapshot": { "inputSource": "…", "textChars": 0, "ideaId": null },
      "extractedCount": 1, "rejectedCount": 0,
      "output": { "elements": [ { "label": "…", "elementType": "material", "content": "…", "rationale": "…", "sourceExcerpt": "…" } ] },
      "createdAt": "…"
    },
    "elements": [ { "id": "uuid", "referenceId": "uuid", "label": "…", "elementType": "material", "content": "…", "rationale": "…", "sourceExcerpt": "…", "extractionRunId": "uuid", "origin": "ai_suggestion", "approvedBy": null, "approvedAt": null } ],
    "corrected": false,
    "replay": false
  }
}
```

Persisted elements are `origin = ai_suggestion` (never auto-approved) and are
linked to the immutable `reference_extractions` run. A trigger records a
`REFERENCE` lineage node for the reference and an `EXTRACTED_ELEMENT` lineage
node (`ai_suggestion`, `pending`) with an `EXTRACTED_FROM` edge to the
reference node.

## `GET /api/references/[id]/extractions?page=&pageSize=&order=asc|desc`

Lists previous extraction runs for the reference (any member, `content:read`).

## `POST /api/projects/[id]/references/discover`

Header: `Idempotency-Key` (scope `reference_discovery`).
Body (strict): `{ "ideaId"?: uuid, "searchKeywords"?: string[] (≤10), "industry"?: string, "desiredReferenceType"?: string, "instructions"?: string, "count"?: 1..8 (default 5) }`.

The model has no browsing capability and produces **research leads only**:
`{ searchKeywords[], suggestions[{ title, sourceType, relevanceExplanation,
searchKeywords[], whatToLookFor, verificationSteps[] }] }`. The output schema
has no URL, author or publication fields, so the model cannot invent or store
a concrete source identity. Leads are stored in `reference_suggestions` and
`reference_discovery_runs` — never in `references`.

`201` (new) / `200` (replay): `{ data: { runId, searchKeywords, suggestions: ReferenceSuggestion[], corrected, replay } }`.

## `GET /api/projects/[id]/references/discover?page=&pageSize=&ideaId=&order=`

Lists stored suggestions for the project (any member).

### Turning a lead into a reference

A human creates a real reference with actual source information via
`POST /api/projects/[id]/references`, optionally passing
`sourceSuggestionId` (must belong to the same project; `404` otherwise). That
reference is created with `origin = "ai_suggestion"`, `status = "suggested"`
and `sourceSuggestionId` set. It only becomes `approved` through the explicit
human `POST /api/references/[id]/decision` (`approve`), which also mirrors
approval onto the reference's lineage node. If the approver's account is
deleted, the reference reverts to `suggested` (no unattributed approval).

## `POST /api/elements/[id]/transformations`

Header: `Idempotency-Key` (scope `element_transformation`).
Body (strict): `{ "ideaId"?: uuid, "instructions"?: string (≤2000) }`.

Proposes how one extracted element might be adapted, keeping the original
source characteristic, the proposed transformation (AI suggestion) and a
possible resulting concept direction distinct. Output: `originalCharacteristic`,
`proposedTransformation`, `opportunities[{ title, description, rationale,
exampleApplication, risks[], constraints }]`, `risksAndLimitations[]`,
`constraints`, `couldInspireConcept`, `provenance`. No concept is created and
nothing is auto-approved. `201`/`200`:
`{ data: { transformation: ElementTransformationRun, corrected, replay } }`.
A trigger records a `TRANSFORMATION` lineage node (`ai_suggestion`, `pending`)
with a `TRANSFORMED_INTO` edge from the source element node.

## `GET /api/elements/[id]/transformations?page=&pageSize=&order=`

Lists previous transformation-opportunity runs for the element (any member).

## Persistence (migration 0025)

- `reference_extractions`, `reference_discovery_runs`,
  `reference_suggestions`, `element_transformation_runs`: immutable ledgers
  (RLS member select; authenticated has SELECT only; writes via the SECURITY
  DEFINER RPCs `persist_reference_extraction`, `persist_reference_suggestions`,
  `persist_element_transformation_run` which re-check editor permission and
  same-project links).
- `extracted_elements.source_excerpt` + `extraction_run_id` (a run must belong
  to the same reference/project).
- `references.source_suggestion_id` (same project).
- Lineage triggers record `REFERENCE` and `EXTRACTED_ELEMENT` nodes and
  `EXTRACTED_FROM` edges, and clean them up when the record is deleted;
  `TRANSFORMATION` nodes + `TRANSFORMED_INTO` edges for transformation runs.

---

# Phase 6 — Evaluation & Evidence

Human-recorded evaluations, evidence and assumptions. Actors are always the
authenticated session user (never client-supplied). Non-members get `404`;
viewers get `403` on writes and can read.

## Evaluation criteria

- `GET /api/projects/[id]/evaluation-criteria?page=&pageSize=&evaluationType=&order=` (any member).
- `POST /api/projects/[id]/evaluation-criteria` — body `{ name, description?, evaluationType? }`; unique name per project (`409` on duplicate).
- `PATCH /api/evaluation-criteria/[id]` · `DELETE /api/evaluation-criteria/[id]` (204; evaluations keep `criterionId` null).

## Evaluations

- `GET /api/projects/[id]/evaluations?page=&pageSize=&evaluationType=&dataClassification=&criterionId=&conceptId=&ideaId=&order=`
- `POST /api/projects/[id]/evaluations` — body `{ title, content, evaluationType, dataClassification: user_provided|assumption, score? (0..100), criterionId?, ideaId?, ideaVersionId?, conceptId?, validationOutcome?, sourceUrl? }`.
  `verified_fact` is rejected on create (`422`): record as `user_provided` or
  `assumption`, attach and verify evidence, then reclassify. `ai_prediction`
  is reserved for AI-generated evaluations (requires a source model).
- `GET /api/evaluations/[id]` · `PATCH /api/evaluations/[id]` (human rows only; AI
  suggestions are read-only → `403`) · `DELETE /api/evaluations/[id]`.
- `GET /api/projects/[id]/evaluations/compare?conceptIds=a,b` — read-only comparison of
  2..5 concepts: per-concept evaluations, evidence and `scoreSummary` grouped by
  data classification (averages only from stored scores; AI predictions are
  never merged with verified results).

## Evidence

- `GET /api/projects/[id]/evidence?page=&pageSize=&evaluationId=&conceptId=&ideaId=&evidenceType=&stance=&verificationStatus=&order=`
- `POST /api/projects/[id]/evidence` — body `{ title, description, provenance, evidenceType?, sourceUrl?, stance: supports|contradicts|mixed|unclear, evaluationId?, conceptId?, ideaId?, collectedAt? }`. New evidence starts `verificationStatus = unverified`.
- `GET/PATCH/DELETE /api/evidence/[id]` — descriptive fields and `stance` only; verification is never editable directly.
- `POST /api/evidence/[id]/decision` — body `{ decision: verify|dispute|reset, note? }`; `verify` records `verifiedBy`/`verifiedAt` from the session; `dispute` → disputed; `reset` → unverified. The last verified evidence of a `verified_fact` evaluation cannot be unverified or deleted (`409`).
  Decision provenance (migration 0040): evidence is inserted only `unverified` (verification fields NULL); a session verification stamps `verifiedAt` from the database clock; the recorded `verifiedBy` cannot be reassigned while verified (reset first); clearing the verifier without a reset is refused; changing the evaluation/concept/idea link of verified evidence invalidates the verification and moves the `VALIDATED_BY` lineage edge (FK cascades excepted).

## Assumptions

- `GET /api/projects/[id]/assumptions?page=&pageSize=&ideaId=&conceptId=&status=&order=`
- `POST /api/projects/[id]/assumptions` — body `{ statement, ideaId?, conceptId? }`; starts `unverified`.
- `PATCH /api/assumptions/[id]` — edit the statement.
- `POST /api/assumptions/[id]/validation` — body `{ status: unverified|supported|refuted|inconclusive, rationale?, evidenceId? }`; a non-unverified outcome requires a rationale and records `validatedBy`/`validatedAt`; `unverified` clears validation metadata.
  Decision provenance (migration 0040): assumptions are inserted only `unverified` (validation fields NULL); a session validation stamps `validatedAt` from the database clock; the recorded `validatedBy` cannot be reassigned while validated (reset first); clearing the validator without a reset is refused; `origin` is immutable.

## Persistence (migration 0026)

- `evaluation_criteria`, `assumptions` (new editable tables): RLS member select + editor write.
- `evaluations`: `criterion_id`, `idea_version_id`, `validation_outcome`, `source_url`; AI prediction requires a source model; `verified_fact` requires a verified evidence record for that evaluation; source model/actor/project immutable.
- `evidence_records`: `stance`, `idea_id`; verified requires verifier + timestamp; non-verified rows never carry verification metadata; deleting the verifier's account reverts the record to `unverified`.
- `assumptions`: validation consistency (validator + timestamp + rationale); deleting the validator reverts to `unverified`.
- Lineage: `EVALUATION` nodes (ref evaluations; `ai_suggestion`/pending when a source model is present, otherwise `human`/approved) with `DERIVED_FROM` edges to the concept or idea-version node; `EVIDENCE` nodes (ref evidence_records) with `VALIDATED_BY` edges from the evaluation (or concept); nodes/edges removed on delete. Concept/idea hard-deletion guards now include evaluations, evidence and assumptions.

---

# Phase 7 — Innovation Blueprint

## `POST /api/projects/[id]/blueprints`

Header: `Idempotency-Key` (required when `includeNarrative: true`; scope `blueprint_generation`).
Body (strict): `{ title?, ideaId?, conceptId?, includeNarrative? (default false), sourceBlueprintId? }`.
Returns `201 { data: { blueprint, replay: false } }` (or `200` on replay).

- The blueprint content is always assembled deterministically from actual stored
  records (RLS-scoped): project, original idea + pinned version, version
  history, problem definition, idea DNA, analyses, reference sources,
  extracted elements, selected concept, alternative concepts, key decisions,
  evaluation results, supporting evidence, assumptions, unresolved questions,
  creative lineage summary, `missing[]` (sections with no recorded data),
  `sourceRefs[]` (every source record id/version used).
- `includeNarrative: true` adds an AI narrative grounded strictly in the
  snapshot (centralized AI service; prompt `blueprints.generation` v1.0.0;
  bounded output). `generationType` becomes `ai`; `generationModel`,
  `generationPromptVersion`, `requestGroupId` are recorded.
- Every call creates a NEW immutable version (1, 2, … per project) assigned
  atomically in the database; earlier versions are never overwritten
  (`sourceBlueprintId` links a regeneration to its predecessor).
- Requires editor permission (`content:write`). Cross-project idea, concept or
  source blueprint ids are `404`.

## `GET /api/projects/[id]/blueprints?page=&pageSize=&ideaId=&conceptId=&order=`

Paginated version history (any member, `content:read`).

## `GET /api/blueprints/[id]`

One immutable blueprint version (any member; non-members `404`).

## Persistence (migration 0027)

- `blueprints` gains `idea_id`, `concept_id`, `source_blueprint_id`,
  `request_group_id` (unique), `corrected`, `snapshot_hash`.
- Triggers assign the next version, validate same-project links and required
  AI model, and make written content immutable (no UPDATE of content; DELETE
  refused except project cascade).
- A trigger records an `OUTCOME` lineage node (ref blueprints,
  `human`/approved for manual snapshots, `ai_suggestion`/pending for AI
  narratives) with a `DERIVED_FROM` edge to the concept node (or latest idea
  version node).

---

# Phase 8 — Collaboration

## Comments (threaded)

- `GET /api/projects/[id]/comments?page=&pageSize=&targetType=&targetId=&order=` — any member (`content:read`); `targetType` and `targetId` must be supplied together.
- `POST /api/projects/[id]/comments` — body `{ targetType: project|idea|reference|extracted_element|concept|evaluation|evidence|blueprint, targetId, body (1..10000), parentCommentId? }`. Any member (`comment:write`) may comment; the author is always the authenticated user. The target must belong to the same project (`404` otherwise); a reply must stay on the same target (`422`). `201 { data: Comment }`.
- `PATCH /api/comments/[id]` — body `{ body }`; only the author or a project manager (owner/admin) may edit. Immutable identity (author, target, project, parent) — the DB trigger rejects any change even for the table owner.
- `DELETE /api/comments/[id]` — 204; author or project manager only (replies cascade).

## Activity history (append-only, trigger-written)

- `GET /api/projects/[id]/activity?page=&pageSize=&action=&actorId=&entityType=&entityId=&since=&order=` — any member. Each entry: `{ id, projectId, actorId, actor{displayName}, action, entityType, entityId, metadata, createdAt }`.

Activity rows are written ONLY by SECURITY DEFINER database triggers on real actions: `project.created`, `member.added`, `member.role_changed`, `member.removed`, `idea.created`, `idea.updated`, `idea.status_changed`, `idea.deleted`, `reference.created`, `reference.decision_changed`, `reference.deleted`, `extracted_element.created`, `extracted_element.deleted`, `concept.created`, `concept.status_changed`, `concept.deleted`, `decision.created`, `concept.selected`, `analysis.created`, `analysis.reviewed`, `evaluation.created`, `evaluation.updated`, `evidence.created`, `evidence.verification_changed`, `assumption.created`, `assumption.validation_changed`, `blueprint.generated`, `comment.created`, `comment.updated`, `comment.deleted`, `assistant.query_answered`, `reference.extraction_completed`, `reference.discovery_completed`, `transformation.proposed`.

`authenticated` has SELECT only on `activity_logs` (INSERT/UPDATE/DELETE/TRUNCATE revoked); a client cannot fabricate history or attribute an action to someone else. The actor is derived from the row's own actor/creator column (validated against the session by other triggers) or the authenticated user for edits/removals.

- `GET /api/projects/[id]/contributors` — per-member attribution from `activity_logs`: `{ userId, displayName, role, activityCount, commentCount, decisionCount, lastActiveAt }` (activity_count counts all recorded actions; comment_count = comment.created; decision_count = decision.created + concept.selected). Member-only (`project_contributors` RPC).
- `GET /api/projects/[id]/activity/summary?days=7` — activity indicator for the last 1..90 days: `{ projectId, since, total, latestActivityAt, byAction[{action,count}], byActor[{actorId,displayName,count}] }`.

## Persistence (migrations 0028–0029)

- `comments`: author/target/project/parent/created_at immutable after insert; only `body` may change.
- `activity_logs`: trigger-only writes; append-only trigger still refuses any UPDATE/DELETE (except FK cascade nulling `actor_id`).
- Migration 0029 makes every FK referencing `projects` DEFERRABLE INITIALLY DEFERRED so a single-statement user-account deletion (project cascade + `ON DELETE SET NULL` actor updates) cannot race the FK check at statement end; integrity is still enforced at commit.

---

# Phase 9 — Frontend application

A Next.js App Router client UI (React 19, Tailwind 4) on the same JSON API and session cookies — no service-role access in the browser. Key routes:

| Route | Experience |
|---|---|
| `/` | Landing; links to projects when signed in |
| `/login` | Log in / create account |
| `/projects` | Dashboard: list projects with role/status; create project |
| `/projects/[id]` | Project workspace tabs: Ideas, Concepts, References & AI leads, Evaluations & evidence & assumptions, Lineage graph, Blueprints, Assistant, Collaboration (comments, activity, contributors), Members; edit project (owner/admin) |
| `/projects/[id]/ideas/[ideaId]` | Idea overview, immutable version history, AI analyses (idea analysis, problem identification, Idea DNA) with human review (accept / request revision / reject + rationale + review history), concept generation / manual concept / compare / branch / decisions / selection |
| `/projects/[id]/concepts/[conceptId]` | Concept details, branch tree, append-only decisions, selection |
| `/projects/[id]/references/[referenceId]` | Reference approval decision, AI element extraction (grounded quotes), manual elements, transformation-opportunity proposals |
| `/projects/[id]/blueprints/[blueprintId]` | Blueprint version: recorded snapshot sections (with missing markers and source ids) + optional AI narrative |
| `/settings` | Profile editing, logout |

UX rules implemented: AI output always carries an explicit “AI suggestion — needs human review” label; origin/approval badges distinguish human records from AI suggestions; missing project data is shown as missing; destructive actions ask for confirmation inline (comment delete, member removal); loading, empty and error states on every data view; the lineage graph is an accessible SVG with node selection, edge explanation and shortest-path tracing. No decorative or fabricated metrics are shown — every number comes from the API.

---

# Phase R1 — Content Approval Workflow

Explicit, append-only human approval for AI-suggested content.

## `GET/POST /api/concepts/[id]/reviews` and `GET/POST /api/elements/[id]/reviews`

- `GET` — page through the append-only approval history (`{ data: ContentApproval[], meta }`, any member).
- `POST` — body (strict) `{ "decision": "approved" | "rejected", "rationale": string (1..5000) }` → `201 { data: { approval, approvedBy, approvedAt } }`.

Rules:
- Requires editor permission (`content:write`); viewers `403`, non-members `404`.
- Only `origin = "ai_suggestion"` content can be reviewed (`422` for human-created content).
- `approved` sets `approvedBy = caller`, `approvedAt = now`, and marks the entity's lineage node `approved`; `rejected` clears them and marks the node `rejected`.
- The decision is applied atomically by the SECURITY DEFINER RPC `review_content_approval` which appends `content_approvals` and re-checks permissions; a guard trigger refuses any `approved_by`/`approved_at` change not made in the same transaction as an approval row (direct table updates cannot self-approve).
- Deleting the approver's account reverts the entity to unapproved (no unattributed approval remains).
- Each decision is recorded in the activity history (`concept.approved`, `concept.rejected`, `extracted_element.approved`, `extracted_element.rejected`).
- Concepts with approval history cannot be hard-deleted (`409`).
- `POST /api/ideas/[id]/concepts/generate` accepts AI-extracted elements only after human approval (`422` otherwise); human-created elements are accepted directly.

---

# Phase R2 — Creative Lineage Completeness

- Every `idea_versions` row gets a `RAW_IDEA` node eagerly (v1 on idea creation, one per content version).
- Every concept (human, or AI without a generation run) gets exactly one `CONCEPT` node plus a `DERIVED_FROM` edge: to the parent concept node for a branch child (`parent_concept_id`), otherwise to the idea's current version `RAW_IDEA` node. AI-generated concepts keep the single node created by the generation trigger.
- Every decision gets a `DECISION` node (human, actor = `decided_by`) with a `DERIVED_FROM` edge to its concept node (project-level decisions get a node with no edge).

---

# Phase R3 — AI Evaluation Suggestions

## `GET/POST /api/concepts/[id]/evaluations/suggest`

- `POST` — header `Idempotency-Key` (required; scope `evaluation_suggestion`); body (strict) `{ "instructions"?: string (≤2000) }`.
  `201 { data: { run, evaluations, corrected, replay } }` (`200` on replay).
- `GET` — previous immutable runs for the concept (`{ data: EvaluationSuggestionRun[], meta }`).

Proposes qualitative evaluation suggestions (prompt `evaluations.suggestion` v1.0.0) from the concept, its idea, the project's criteria and a classified summary of recorded evaluations/evidence. Persisted rows are `evaluations` with `dataClassification = "ai_prediction"`, `sourceModel` set, `score = null`, linked to the immutable `evaluation_suggestion_runs` run. AI predictions are immutable: they cannot be edited (`403`), deleted (`403`) or reclassified (`403`) through the API, and the database trigger blocks update/delete. Requires `ai:invoke` (editor+). Usage is logged under `feature_name = 'evaluation_suggestion'`.

---

# Approval & provenance integrity (migrations 0034–0035)

Follow-up audit fixes; no breaking API shape changes.

## Approval rules (migration 0034)

- **Insert guard:** `concepts` / `extracted_elements` must start with `approved_by` and `approved_at` NULL; an insert carrying approval fields is refused (`content must start unapproved`). Approval only via `POST /api/concepts/[id]/reviews` or `POST /api/elements/[id]/reviews`.
- **No direct clearing:** `approved_by` may only change via an approval ledger row written in the same transaction (the review RPC), the FK cascade when the approver account is deleted, or the invalidation trigger below.
- **Read-only for clients:** `lineage_nodes`, `lineage_edges`, `content_approvals`, `idea_analysis_reviews` are SELECT-only for `authenticated` (INSERT/UPDATE/DELETE grants and write policies revoked). All writes happen inside SECURITY DEFINER triggers/RPCs.
- **Invalidation on edit:** editing reviewable fields (concept `title|description|differences|benefits|limitations|next_steps`; element `label|element_type|content|rationale|source_excerpt`) of an approved AI-suggested item records a `content_approvals` row with `decision = "invalidated"`, clears `approved_by`/`approved_at`, and returns the item's lineage node and its `ai_suggestion` edges to `pending`. Review history therefore reads `["approved", "invalidated"]`. The request body for the review endpoint still accepts only `approved` or `rejected`.
- **Provenance immutable:** `concepts.origin`, `generation_model`, `generation_prompt_version`, `generation_instructions`, `generation_run_id`; `extracted_elements.origin`, `extraction_run_id`; `created_by` on both; and `references.origin` cannot be changed (`422`). `created_by` may only be nulled by the FK cascade when the creating account is deleted.
- **Reference approver:** `approved_by` must equal the authenticated user (`reference approver must match the authenticated user`).
- **Approver account deletion:** the entity reverts to unapproved **and** its AI lineage node/edges return to `pending` (and for analyses, `sync_analysis_lineage_review` reverts the node/edges when `reviewed_by` is nulled by the cascade).
- **Edge sync:** approving/rejecting content or an analysis mirrors the decision onto the affected `ai_suggestion` lineage edges (node and edges stay consistent).
- **Activity:** each decision records `concept.approved` / `concept.rejected` / `concept.approval_invalidated` (and the `extracted_element.*` equivalents).

## Lineage relations (migration 0035)

- Idea version `N` gets a `DERIVED_FROM` edge to version `N-1` (`RAW_IDEA` node → `RAW_IDEA` node, human, actor = version creator).
- Each `concept_branches` row records an `INSPIRED_BY` edge (target concept node → source concept node, human, actor = branch creator, `metadata.branch_id`); deleting the branch removes only its edge.
- Each `concept_selections` row records a `SELECTED_AS` edge (selected concept node → the idea version node current at selection time, human, actor = `selected_by`, `metadata.selection_id`).

## Concept generation inputs (prompt `concepts.generation` v3.0.0)

- New optional body field `problemAnalysisId` (a `problem_identification` analysis of the same idea).
- `problemAnalysisId` / `dnaAnalysisId` referring to a `rejected` or `revised` analysis are refused (`422`); unreviewed or accepted runs are accepted. Both are included in the untrusted input block (`problemIdentification`, `ideaDna`) and in `input_sources`.
- AI-extracted elements remain gated on human approval (`422` otherwise); human-created elements are accepted directly.
- New `GET /api/projects/[id]/elements?page=&pageSize=&elementType=&origin=&usableOnly=&order=` lists extracted elements of the project (any member). `usableOnly=true` returns human-created plus human-approved AI-extracted elements — the set valid for concept generation. Each element keeps `referenceId`.

## Frontend (follow-up)

- Concept generation form: problem-identification picker (rejected/revised options disabled), approved-elements picker (`usableOnly=true`), Idea DNA picker (rejected/revised disabled).
- Approval controls show the `invalidated` ledger decision.
- Concept detail: delete with confirmation (unchanged).


---

# Phase P — Production readiness hardening

## HTTP rate limiting (migration 0036)

Database-backed sliding-window limits enforced before sensitive work. State is
shared by every application instance (no in-memory counters): the table
`public.http_rate_limit_events` is private (no client privileges) and is
updated atomically by `public.consume_http_rate_limit(bucket, subject, limit,
window_seconds)` under a per-(bucket, subject) advisory lock.

| Bucket | Subjects | Default | Applies to |
|---|---|---|---|
| `auth_ip` | SHA-256/HMAC digest of the client IP (left-most `X-Forwarded-For`) | 300 / 15 min | `POST /api/auth/login` and `/api/auth/register` (shared ceiling, checked before body parsing) |
| `auth_login` / `auth_register` | digest of (`action`, normalized email) | 10 / 15 min | Same routes, checked after validation and before any credential call; independent of source IP |
| `ai_invoke` | the verified session user — the database derives the subject from `auth.uid()`, so a caller cannot choose or spoof another user's bucket | 60 / 60 s | Every AI-invoking `POST`: `/api/ideas/[id]/analysis`, `/problem-identification`, `/dna`, `/concepts/generate`, `/api/projects/[id]/assistant`, `/api/projects/[id]/references/discover`, `/api/projects/[id]/blueprints` (only when `includeNarrative: true`), `/api/references/[id]/extractions`, `/api/elements/[id]/transformations`, `/api/concepts/[id]/evaluations/suggest` |

- Exceeding a limit returns `429 RATE_LIMITED` with a `Retry-After` header
  (seconds) and `details: { retryAfterSeconds }`; the response body is the
  standard error envelope. No work (provider call, quota consumption) happens
  once limited.
- The limiter never replaces project authorization or the AI quota/budget
  logic: `consume_ai_quota` still applies (its 429 budget/quota message is
  unchanged; both can return 429).
- Anonymous AI requests still return `401` before the limiter is reached.
- If the limiter cannot be evaluated (database error) the request fails closed
  (`503 AUTH_UNAVAILABLE` for auth routes, `500 INTERNAL_ERROR` for AI
  routes) — it never runs uncontrolled.
- Configuration: `HTTP_RATE_LIMIT_AUTH_ACCOUNT_MAX` /
  `_WINDOW_SECONDS`, `HTTP_RATE_LIMIT_AUTH_IP_MAX` / `_WINDOW_SECONDS`,
  `HTTP_RATE_LIMIT_AI_MAX` / `_WINDOW_SECONDS`, optional
  `HTTP_RATE_LIMIT_PEPPER` (falls back to `SUPABASE_SERVICE_ROLE_KEY`) so
  stored digests are keyed HMACs.
- The raw IP and email are never stored — only the digest.

## Pagination (all list endpoints)

- Every paginated list validates `page` (integer 1..`1000000`) and `pageSize`
  (integer 1..100, default 20) with the shared schemas in
  `src/lib/api/pagination.ts`; invalid values return `422 VALIDATION_ERROR`.
- Response `meta` is always `{ page, pageSize, total, totalPages }`.
  `totalPages` is `0` for an empty result (`total: 0`).
- A page past the last row (PostgREST `PGRST103`) is **not** an error: every
  repository runs through `executePagedQuery` (`src/lib/api/paged-query.ts`),
  which re-runs the same filtered query with an empty range to read the exact
  count, and returns `200 { data: [], meta: { ..., total, totalPages } }` with
  the filtered total. Deep-but-allowed pages stay within bigint range.
- Endpoints covered: projects, ideas, idea versions, references, extracted
  elements (by reference and by project), concepts, decisions, idea analyses
  (all three types), analysis reviews, content approvals, evaluations,
  evidence, assumptions, evaluation criteria, evaluation suggestion runs,
  comments, activity, assistant history, blueprints, reference extractions,
  reference suggestions, element transformation runs, concept reviews and
  project members (unpaginated lists remain arrays as before).

## Authorization & attribution hardening (migration 0037)

Enforced in the database (triggers/RPC) as well as the services, so direct
Data API calls cannot bypass them:

- **Membership rules** (`project_members_enforce_management`): only
  owner/admin manage members; only targets strictly below the actor's role
  can be changed; only roles strictly below the actor's role are assignable
  (never `owner`); nobody can modify their own membership; `invited_by` must
  be the session user; `(project_id, user_id)` identity and `invited_by` are
  immutable. Project-deletion cascades and privileged/service contexts are
  allowed.
- **Attribution** (`protect_attribution` on ideas, references, evaluation
  criteria, evaluations, evidence records, assumptions, blueprints,
  decisions): the actor column must equal `auth.uid()` on INSERT and is
  immutable on UPDATE (only the FK cascade from a deleted profile may null
  it). Error messages are mapped to safe `422`/`403` responses.
- **Reference approval metadata**: `approved_by` must be the session user;
  `approved_by`/`approved_at` may only be set while `status = 'approved'`
  (rejecting/reverting clears them).
- **Idea versioning**: `current_version` is managed only by content
  versioning (setting it arbitrarily is rejected); the legacy `ideas.analysis*`
  columns are not writable by session callers (analysis runs live in
  `idea_analyses`).
- **Extracted element provenance**: `reference_id` (the claimed source) is
  immutable in addition to `origin`/`extraction_run_id`/`created_by`.
- **Idea hard deletion** is owner-only at the database too
  (`ideas_delete_owner` policy; the service maps it to `403` for editors);
  dependent history still blocks deletion with `409`.
- **`idea_analyses`**: authenticated INSERT is revoked. Rows are inserted only
  through the SECURITY DEFINER RPC `persist_idea_analysis(...)` which
  re-checks editor permission and same-project / same-idea-version links and
  records `auth.uid()` as `created_by` (the repository attaches the version
  number with a follow-up RLS-scoped read). The RPC is in the exposed RPC set
  asserted by `tests/integration/database.test.ts`.

## Linearized list endpoints (lineage / audit / ledger)

Besides the page-number endpoints above, several aggregate/history endpoint
families were re-checked in the Phase P re-audit:

- **Lineage graph** (`/api/projects/[id]/lineage` and `/lineage/path`): see
  the pagination note above (paged edge read; `truncated` covers the edge
  ceiling).
- **Audit / history reads** (`/activity`, `/activity/summary`,
  `/contributors`, `/analyses/[id]/reviews`,
  `/concepts/[id]/reviews`, `/elements/[id]/reviews`, `/lineage`,
  `/lineage/path`, and the AI/ledger history lists) all resolve the resource
  first, then call `requireProjectPermission(..., "content:read")`:
  anonymous `401`, non-member `404` (no existence leak), viewer `200`.
  Audit **decisions** (`POST .../reviews`) require `content:write`: anonymous
  `401`, outsider `404`, viewer `403`, and the reviewer is always the verified
  session user.
- The rate-limited AI routes are unchanged (see the rate-limiting section).

## Security headers & client hardening

- `next.config.ts` sets on every response: `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`,
  `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and a
  same-origin CSP (`default-src 'self'`; `script-src 'self' 'unsafe-inline'`;
  `style-src 'self' 'unsafe-inline'`; `img-src 'self' data: https:`;
  `connect-src 'self'`; `frame-ancestors 'none'`; `base-uri 'self'`;
  `form-action 'self'`). `X-Powered-By` is disabled.
- The login page only follows same-origin relative `?next=` paths (protocol-
  relative `//host` and absolute URLs fall back to `/projects`).
- API responses keep `Cache-Control: private, no-store`.

## UI entry points added in Phase P

- Concept page: remove a branch link (child concept preserved).
- Project page: owner-only delete project (with confirmation).
- Idea page: owner-only delete idea (with confirmation).
- Reference page: edit/delete reference; edit/delete an extracted element.
- Evaluations tab: delete a human evaluation, delete evidence, delete an
  assumption (AI predictions remain read-only; verified_fact/evidence rules
  still apply).
- Members tab and comment moderation buttons are role-aware, matching the
  backend rules (admins see controls only for members strictly below their
  role; comment delete only for the author or a manager).


---

# Phase RC — Final security & release-candidate audit changes (migrations 0038–0039)

- **Rate limiting**: `consume_http_rate_limit` now counts only events inside
  the requested window and prunes with a fixed 24-hour retention (the
  caller-supplied window can no longer prune events; regression test
  `http-rate-limit-db.test.ts`). The subject digest is always HMAC'd (configured
  `HTTP_RATE_LIMIT_PEPPER`, else `SUPABASE_SERVICE_ROLE_KEY`, else a per-process
  random secret — in that last case buckets are per-instance; configure a
  shared secret for shared limits).
- **AI provenance attestation**: session users (auth.uid() present) cannot
  create AI-origin content or AI run rows without a recorded successful
  provider attempt in `ai_usage_logs` for the same user, project, feature and
  request group:
  - `idea_analyses`, `concept_generation_runs`, `reference_extractions`,
    `reference_discovery_runs`, `element_transformation_runs`,
    `evaluation_suggestion_runs`, `assistant_queries`, `blueprints`
    (generation_type = 'ai') — insert requires an attested group;
  - `concepts` (origin ai_suggestion) requires `generation_run_id`;
    `extracted_elements` (origin ai_suggestion) requires `extraction_run_id`;
    `references` (origin ai_suggestion) requires `source_suggestion_id`;
    `assumptions` cannot be inserted as ai_suggestion; `evaluations`
    (ai_prediction) requires `suggestion_run_id` matching the run's model.
  - Privileged contexts (service role/admin, auth.uid() null) are unchanged.
  - Note: attestation binds user/project/feature/request group, not the exact
    model string (the ledger records the requested model; a provider may echo
    a dated alias).
- **Human-decision invalidation on edit** (0039): a substantive edit of an
  approved reference reverts it to `suggested` and clears the approver; a
  validated assumption's statement change reverts it to `unverified`; editing
  verified evidence reverts verification to `unverified` (unless it is the
  last verified evidence of a `verified_fact` evaluation, in which case the
  edit is refused with 409).
- **Pagination**: every paged list appends `order id` after the primary sort
  for deterministic page boundaries. The lineage path search returns
  `truncated: true` when the BFS traversal cap (2000 edges) is reached.
  `executeAllPagesQuery` is not a transactional snapshot: concurrent writes
  between page requests can shift rows (documented in the module).
- **Environment**: blank optional values (`KEY=` in `.env.example`) are treated
  as unset instead of failing validation; non-empty invalid values still fail.
