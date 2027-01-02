# KARSAVENA AI Infrastructure (Phase 4A)

Centralized LLM infrastructure behind one NexRouter client. Product AI features
(Idea Intelligence, Reference Extraction, Concept Generation, Assistant) are
built on top of this layer in later subphases.

## Protocol

- **OpenAI-compatible Chat Completions** via the official `openai` SDK
  (`baseURL` = `NEXROUTER_BASE_URL`), server-only.
- Claude Code's development configuration (`ANTHROPIC_BASE_URL=https://api.nexrouter.ai`)
  is separate and never used by the runtime.
- The SDK's internal retry loop is disabled; retries are explicit so counts,
  `Retry-After` handling and fallback usage are observable.

## Module layout

```
src/lib/nexrouter/
  config.ts     server config + AI limits (tier output caps, context cap)
  client.ts     single provider client: timeout, bounded retries, fallback
  errors.ts     provider error classification → safe AppError
  models.ts     model registry + task→tier routing + capabilities
  pricing.ts    externalized cost estimation
  usage.ts      provider usage normalization
  types.ts      shared types

src/services/
  ai.service.ts           generateText / generateStructured / generateWithContext
  ai-usage.service.ts     ai_usage_logs writer (RLS-bound, metadata only)
  ai-quota.service.ts     atomic DB quota reservation
  ai-context.service.ts   bounded, source-identified, RLS-scoped project context

src/prompts/              version-controlled prompts with Zod output schemas
```

## Model routing

Task → tier (defaults): `idea_analysis`, `problem_identification`, `idea_dna`,
`reference_extraction`, `reference_discovery`, `element_transformation`,
`concept_generation`, `concept_comparison`, `blueprint_generation`,
`evaluation_suggestion`, `assistant` → `balanced`.
Task-specific model overrides: `NEXROUTER_MODEL_IDEA_ANALYSIS`,
`NEXROUTER_MODEL_PROBLEM_IDENTIFICATION`, `NEXROUTER_MODEL_IDEA_DNA`,
`NEXROUTER_MODEL_REFERENCE_EXTRACTION`, `NEXROUTER_MODEL_REFERENCE_DISCOVERY`,
`NEXROUTER_MODEL_ELEMENT_TRANSFORMATION`, `NEXROUTER_MODEL_CONCEPT_GENERATION`,
`NEXROUTER_MODEL_CONCEPT_COMPARISON`, `NEXROUTER_MODEL_BLUEPRINT_GENERATION`,
`NEXROUTER_MODEL_EVALUATION_SUGGESTION`, `NEXROUTER_MODEL_ASSISTANT`.

Resolution order for a task:
1. task override `NEXROUTER_MODEL_<TASK>`
2. tier model `NEXROUTER_MODEL_FAST|BALANCED|REASONING`
3. legacy aliases `NEXROUTER_MODEL_ECONOMY` (fast) / `_STANDARD` (balanced)
4. `NEXROUTER_MODEL`

No model ID is hardcoded. No automatic cross-model switching: an explicit
`NEXROUTER_FALLBACK_MODEL` is tried at most once after a retryable failure and
logged with `fallback_used` / `fallback_from_model`.

Model capabilities (structured outputs, JSON mode, temperature, max-token
parameter) default conservatively and can be overridden per model via
`NEXROUTER_MODEL_CAPABILITIES`. Unsupported parameters are never sent.

## Prompts

Every prompt has a unique `id`, semantic `version`, purpose, input/output
specification, limitations and a Zod output schema. The prompt id and version
are written to `ai_usage_logs` (`prompt_id`, `prompt_version`) on every call.
Prompts are internal and never returned to clients. Shared preambles enforce
anti-fabrication rules and treat user/project content as untrusted data.

## Structured output

`generateStructured` requests `json_schema` when the model profile supports
it, else `json_object`, else plain JSON. Responses are parsed and validated
with the prompt's Zod schema. On invalid output it makes **at most one**
controlled correction attempt (temperature 0, validation errors supplied); if
that still fails it throws `AI_INVALID_OUTPUT` and logs
`request_status = 'invalid_output'` — invalid output is never turned into
fabricated data. A response cut off by the output-token cap (`finish_reason`
`length`, or invalid JSON that consumed the whole output budget) is recorded
as `error_code = output_truncated` and **skips** the correction retry, since
re-sending the same schema at the same cap cannot repair it. Failure logs
carry only safe diagnostics (`finishReason`, `outputUsed`, `outputBudget`,
`responseMode`, `failureReason`, validation summary) — never raw model output,
prompt text, API keys or secrets.

Prompt fields that must satisfy a database length limit while the provider
JSON schema stays strict-mode safe (no `minLength`/`maxLength`) use
`z.string().overwrite(normalize).describe(limit).refine(...)`: `.describe()`
tells the model the limit (emitted as `description`), and `.overwrite()`
deterministically normalizes the value before validation. The discovery
prompt's `sourceType` (1–60 chars) is the reference example.

## Token & cost accounting

- Provider usage is normalized (`prompt_tokens`/`completion_tokens` or
  `input_tokens`/`output_tokens`); missing values are stored as `null`.
- `estimated_cost` is computed only when `NEXROUTER_PRICING` defines the model
  and token counts exist; otherwise `null`. Pricing has `version` and
  `effectiveDate`. Cached input tokens use the cached rate when provided.
- Estimated cost is **not** a guaranteed spend limit; reconcile actual charges
  against the NexRouter billing dashboard.

## Budget protection

Limits are configured via env and enforced atomically in the database by
`public.consume_ai_quota` (migration 0015). Advisory transaction locks are
acquired in a deterministic order — project first, then user — so both the
per-user and the per-project daily limits are concurrency-safe across users
and serverless instances and cannot deadlock. A reservation is created per
logical request and finalized with `complete_ai_quota` (only the owning user,
only once, only while `in_flight`).

**Reservation lease:** the lease is supplied by the server as
`ceil(AI_REQUEST_DEADLINE_MS/1000) + AI_RESERVATION_MARGIN_SECONDS`, and the
client enforces `AI_REQUEST_DEADLINE_MS` as a hard overall deadline across all
attempts, retries, Retry-After waits and fallback. Because the lease is always
longer than the deadline, an active request cannot silently lose its
concurrency slot. Expired leases (crashed processes) are ignored for the
concurrency count so slots recover automatically.

Limits: `AI_QUOTA_USER_DAILY`, `AI_QUOTA_PROJECT_DAILY`, `AI_QUOTA_CONCURRENT`,
`AI_MAX_INPUT_CHARS`, `AI_MAX_OUTPUT_TOKENS_{FAST,BALANCED,REASONING}`,
`AI_CONTEXT_MAX_CHARS`, `AI_REQUEST_DEADLINE_MS`, `AI_RESERVATION_MARGIN_SECONDS`,
`AI_IDEMPOTENCY_TTL_SECONDS`. Exceeding a quota returns `RATE_LIMITED` (429).

**HTTP request rate limit (Phase P, migration 0036):** in addition to the
request-count/budget quotas above, every AI-invoking route is protected by a
database-backed per-session-user sliding-window limit
(`HTTP_RATE_LIMIT_AI_MAX`, default 60 requests per `HTTP_RATE_LIMIT_AI_WINDOW_SECONDS`,
default 60 s). The bucket subject is the verified user id derived inside
`public.consume_http_rate_limit` from `auth.uid()` — the application cannot
choose or spoof the subject — and the check runs after authentication and
input validation but before the idempotency claim or any provider work. A
tripped limit returns `429 RATE_LIMITED` with `Retry-After`. The HTTP limiter
is complementary: `consume_ai_quota` (request count, concurrency, estimated
cost) still runs and may independently return 429. Authentication routes have
separate per-IP and per-account limits (see `docs/api.md`).

## Monetary budget protection (Phase 4A.6)

Quota request counts are complemented by rolling-24h **estimated-cost** budgets
per user (`AI_BUDGET_USER_DAILY_USD`, default 5) and per project
(`AI_BUDGET_PROJECT_DAILY_USD`, default 20).

- Before a provider call, `runProviderPreflight` (preflight.ts) verifies the
  mandatory prerequisites (API key, model, capabilities, service-role logging
  client, known pricing for primary **and** fallback model) and computes a
  conservative worst-case reservation covering all retries, the fallback model
  and the structured-output correction invocation.
- `consume_ai_quota` (migration 0016) atomically checks request count,
  concurrency and the monetary budget under the same deterministic advisory
  locks (project then user), and inserts a reservation carrying
  `reserved_cost_usd`. Exceeding a budget returns `RATE_LIMITED` (429).
- After the request, `complete_ai_quota(..., settled_cost_usd)` reconciles:
  the settled value is the sum of actual per-attempt estimated costs when every
  attempt's usage is known; otherwise `null` is stored and the reservation
  stays counted at its reserved (worst-case) amount. Expired in-flight
  reservations also stay counted at their reserved amount (money may have been
  spent).
- Unknown pricing for the configured model or fallback model is a **hard
  preflight failure** — an unpriced model cannot bypass budget protection.

**Token-estimation limits:** `estimateInputTokens` (pricing.ts) is a heuristic,
not the provider tokenizer. ASCII is assumed ~4 chars/token; non-ASCII BMP
characters (CJK, accented Latin) are charged 2 tokens per character and astral
code points (emoji) 4 tokens per code point, plus framing overheads — so
non-English content is deliberately over-estimated. Combining marks and
zero-width characters may still be under-counted. Because real tokenizers,
cached/reasoning tokens and JSON-schema framing differ, the reservation is a
conservative estimate and **never a guarantee of the maximum actual provider
cost**.

**Failure handling:** known pre-provider failures (missing key, unknown
pricing, missing logging client, quota/budget denied, input too large, missing
model) fail before any reservation or provider call. A request that fails after
the reservation is settled as `failed`; if every attempt reported usage the
settled cost is the actual sum, otherwise `null` keeps the reservation counted
at its reserved (worst-case) amount. Unknown provider outcomes therefore stay
conservatively accounted for.

**Estimates vs. billing:** these are application-side estimates computed from
`NEXROUTER_PRICING`. They are NOT NexRouter billing and not a guaranteed spend
cap. Reconcile actual charges against the NexRouter usage/billing dashboard and
configure provider-side spending limits as an additional control.

## Provider preflight

Every paid call passes through `runProviderPreflight` before any reservation
or outbound request. A failure throws a safe `AI_UNAVAILABLE` AppError and no
provider request is made:
- no usable provider account: neither `NEXROUTER_API_KEY` (reason
  `missing_api_key`, historical) nor an enabled entry in `NEXROUTER_ACCOUNTS`
  (reason `no_usable_provider_account`);
- model not configured (thrown earlier by model resolution);
- required JSON capability not supported and not conservatively available;
- `SUPABASE_SERVICE_ROLE_KEY` / admin client unavailable (usage logging);
- pricing unknown for primary or fallback model.

## Multi-account configuration (Phase A — identity only, failover OFF)

`NEXROUTER_ACCOUNTS` is an optional server-only JSON array of operator
configured accounts: `[{"id":"primary","apiKey":"…","enabled":true}]`.
`id` is an opaque lowercase label (never an email, name or secret) and must
be unique; `enabled` defaults to true (false excludes it from routing).
When `NEXROUTER_ACCOUNTS` is set it is authoritative and the legacy
`NEXROUTER_API_KEY` is ignored for routing; when unset, `NEXROUTER_API_KEY`
becomes the single account `"default"` (fully backward compatible).
`getNexRouterConfig().apiKey` remains populated (first enabled account or
legacy key) for existing callers and the live test.

Account pinning: `resolveAccountPlan()` runs ONCE per logical request (after
preflight, before the quota reservation, inside the idempotency-guarded
`run()`), pinning the first enabled account. Every attempt of that request —
retry, model fallback and the structured-output correction invocation — stays
on the pinned account. The correction invocation reuses the account id of the
first successful outcome and has `failoverMax = 0` (no hidden account
rotation). Idempotent replays never resolve or record an account.

Phase A does **not** enable account failover: the effective failover budget
is 0, no account state table exists, and no HTTP status triggers a switch to
another account. Failover remains gated on verified NexRouter billing
semantics (separate phase).

Budget reservation formula (with `accountFailoverMax = F`, per logical
request, added OUTSIDE the invocations multiplier):

```
reserved = ceil_micro_usd( I * ((1 + R) * P + Q) + F * max(P, Q) )
```

`I` = invocations (1 or 2), `R` = maxRetries, `P`/`Q` = per-attempt primary /
fallback estimate. With `F = 0` this is numerically identical to the previous
formula. It bounds the number of attempts based on an estimate — it is not a
guarantee of the maximum actual provider cost (see the token-estimation
limits above).

Ledger: migration 0041 adds `provider_account_id`, `account_failover_used`
and `account_failover_from` to `ai_usage_logs` (nullable / default false,
opaque labels only — no keys). They are immutable on finalization and
preserved on FK cascade updates (trigger uses `IS DISTINCT FROM`), so older
code stays compatible after the migration.

## Durable attempt lifecycle

`ai_usage_logs` is the single accounting ledger. `startAttempt`
(`ai-usage.service.ts`) inserts a row with `request_status = 'started'` BEFORE
the outbound provider call; if that insert fails the provider is not called.
`finalizeAttempt` updates the row in place once with status, tokens, provider
request id, duration, retry/fallback metadata and estimated cost. A trigger
(migration 0017) only permits the transition from `'started'` to a terminal
status and rejects identity-field changes, so duplicate finalization is
rejected. The client invokes the observer before/after every attempt (initial,
retry, fallback, correction).

**Limitation:** the provider HTTP call and PostgreSQL do not share a
transaction. If the process dies after the provider responds (and may have
billed) but before finalization, the row remains `'started'` with null tokens
and estimated cost — visible for reconciliation, never silently dropped.

## Idempotency

`src/services/ai-idempotency.service.ts` + `public.ai_idempotency_keys` +
`begin_ai_idempotency` / `finish_ai_idempotency` (migration 0015) provide a
DB-backed, multi-instance-safe idempotency guard. Keys are scoped to
`(user_id, project_id, scope, key)` and bound to a canonical payload hash.
States: `started` (perform the request), `in_progress` (409), `completed`
(replay the stored response — no new provider call, no quota consumed),
`conflict` (409, same key different payload), failed requests may be retried
with the same payload, and stale leases may be taken over after expiry.

## Usage-log write security

Usage rows are written server-side only (`ai-usage.service.ts` uses the
service-role client after authentication/authorization). Migration 0015
removed the `ai_usage_logs_insert_own` policy and revoked INSERT/UPDATE/DELETE
from `authenticated`; an ordinary authenticated client can no longer fabricate
or modify usage rows through the Data API. SELECT isolation is unchanged.

## Per-attempt usage accounting

The data model is **one `ai_usage_logs` row per provider attempt**. The client
records every attempt (initial, retry, fallback, and correction attempt) with
its own model, token usage, provider request id, retry/fallback metadata and
estimated cost; rows of one logical request share `request_group_id` and are
ordered by `attempt_index`. Attempts that returned a response but failed schema
validation are recorded as `invalid_output`; attempts that failed before any
response carry null token counts (never invented).

## Prompt-injection hardening

`generateWithContext` uses `buildUntrustedUserMessage` (prompt-safety.ts): a
random per-request nonce in the delimiters (`<untrusted_data_<nonce>>`),
neutralization of delimiter-like markers and the nonce inside user content, and
an explicit "treat as data" instruction. When `authorizedSourceKeys` is passed,
assistant citations are validated against the exact source ids included in the
context; citations to forged or unauthorized ids are removed and counted
(`validateAssistantCitations`).

The Phase 4E project assistant (`assistant.project`, prompt v2.0.0) is the
first consumer of `generateWithContext`: the context is built by
`prepareProjectContext` (RLS-scoped, bounded to `AI_CONTEXT_MAX_CHARS`, each
item tagged with its `sourceType` and `id`; reference items expose the
reference's own `source_type` as `referenceSourceType` so the section
`sourceType = "reference"` is never overwritten). The model must cite only
keys from the context; the output also carries an explicit
`confidence{level, rationale}` and `limitations` for uncertainty.

## Usage logging

`ai_usage_logs` records user, project, feature, task tier, model, prompt id +
version, token counts, duration, status, retry count, fallback info, estimated
cost + pricing version, provider request id and a safe error code. It never
stores prompts, content, API keys or secrets. The INSERT RLS policy only allows
a caller to log rows for themselves and projects they belong to; there are no
UPDATE/DELETE policies (usage rows are append-only for authenticated users).

## Live provider verification

`tests/integration/nexrouter-live.test.ts` runs only when `NEXROUTER_API_KEY`
and a model ID are configured. Without credentials it is explicitly NOT RUN.
Set `KARSAVENA_LIVE_AI=1` to make missing credentials a hard failure.


## Phase 4C reference intelligence prompts

- `references.element_extraction` **v2.0.0**: extracts elements from
  user-supplied reference text (or the stored reference summary) only. Every
  element must carry a verbatim `sourceExcerpt`; the service checks each
  excerpt against the supplied text after whitespace/case normalization and
  removes (and counts in `rejectedCount`) any element whose quote is not
  grounded. Persisted elements are `origin = ai_suggestion`.
- `references.discovery` **v1.1.0**: proposes research leads (kind of source,
  search keywords, what to look for, verification steps) only. The output
  schema has no URL, author or publication fields — the model cannot fabricate
  a concrete source identity. Leads are stored in `reference_suggestions`, not
  in `references`; a human must create a real reference with actual source
  information (optionally linking `sourceSuggestionId`, which marks the
  reference `origin = ai_suggestion` and pending until explicit approval).
- `references.transformation_opportunity` **v1.0.0**: proposes how one
  extracted element might be adapted, keeping the original source
  characteristic, the proposed transformation (AI suggestion) and a possible
  resulting concept direction distinct. Nothing is created as a concept and
  nothing is auto-approved.


## Phase 7 blueprint narrative prompt

- `blueprints.generation` **v1.0.0**: writes the narrative blueprint
  (executive summary, value proposition, functional overview, technical
  considerations, risks, assumptions, unresolved questions, next steps)
  strictly grounded in the deterministic project snapshot. The snapshot
  carries an explicit `missing` list of sections with no recorded data and the
  prompt instructs the model to say so instead of speculating. The step
  requires an `Idempotency-Key` (scope `blueprint_generation`) and records
  usage under `feature_name = 'blueprint_generation'`.


## Phase R3 AI evaluation suggestion prompt

- `evaluations.suggestion` **v1.0.0**: proposes qualitative evaluation
  suggestions (feasibility, risk, sustainability, improvement…) for one concept
  from the stored concept, its idea, defined criteria and a classified summary
  of recorded evaluations/evidence. Output carries assumptions, limitations,
  questions to validate, confidence with rationale and provenance; it never
  produces scores, measurements, evidence or verified results. Persisted rows
  are `data_classification = 'ai_prediction'` with `source_model` set and are
  immutable. Requires an `Idempotency-Key` (scope `evaluation_suggestion`);
  usage is logged under `feature_name = 'evaluation_suggestion'`.


## Concept generation prompt v3.0.0 (approval-integrity follow-up)

`concepts.generation` **v3.0.0** adds an optional problem-identification
analysis (`problemAnalysisId`, an unreviewed or accepted run of the same idea)
to the untrusted input block alongside Idea DNA and extracted elements. The
service refuses `rejected` / `revised` analyses (`422`) for both
problem-identification and DNA inputs, and accepts AI-extracted elements only
after human approval (`origin = 'ai_suggestion'` requires `approvedBy`).
Rejected/revised runs are never supplied to the model.
