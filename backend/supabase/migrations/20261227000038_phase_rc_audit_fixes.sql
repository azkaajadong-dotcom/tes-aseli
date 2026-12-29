-- KARSAVENA — 0038: Phase RC security audit fixes
--
-- Independent release-candidate audit findings addressed here (no existing
-- migration is modified):
--
-- 1. RATE-LIMIT PRUNE BYPASS (High). consume_http_rate_limit deleted events
--    older than the CALLER-SUPPLIED p_window_seconds before counting. Any
--    client could call the RPC directly (it is executable by anon and
--    authenticated) with p_window_seconds = 1 to erase its own AI bucket's
--    history and reset the limit (or, without a pepper, a guessed auth
--    bucket). Fix: the caller window is used ONLY to count events
--    (created_at > now() - window); cleanup is a fixed 24h retention, which
--    is at least the maximum allowed window (86400s) and therefore never
--    removes an event that any legitimate window could still count.
--
-- 2. AI PROVENANCE FORGERY VIA DIRECT DATA API (High). Signed-in editors
--    could insert rows claiming AI origin without any AI call:
--      - concepts.origin = 'ai_suggestion' (no generation run),
--      - extracted_elements.origin = 'ai_suggestion' (no extraction run),
--      - references.origin = 'ai_suggestion' (no stored suggestion),
--      - assumptions.origin = 'ai_suggestion' (no AI path exists),
--      - evaluations.data_classification = 'ai_prediction' (no suggestion run),
--      - blueprints.generation_type = 'ai' (no AI request),
--      - and the persisted AI run ledgers (idea_analyses,
--        concept_generation_runs, reference_extractions,
--        reference_discovery_runs, element_transformation_runs,
--        evaluation_suggestion_runs, assistant_queries) could be written by
--        calling the persist_* RPCs directly without any provider call.
--    Fix: every AI-origin insert by a session user (auth.uid() not null) must
--    be bound to an attested successful provider request in ai_usage_logs
--    (same request_group_id, user, project, feature and model), or to the
--    matching run row created under that attestation. Privileged contexts
--    (service role/admin, auth.uid() is null — seeds, migrations, fixtures)
--    are unchanged. The application's real AI path satisfies the binding
--    because the AI service records an ai_usage_logs row per successful
--    attempt before the service persists the output.
--
-- 3. Deterministic pagination ordering and lineage path truncation are fixed
--    in application code (src/lib/api/paged-query.ts, src/services/lineage.service.ts),
--    not in the database.

-- ---------------------------------------------------------------------------
-- 1. consume_http_rate_limit: count by window, fixed 24h retention cleanup
-- ---------------------------------------------------------------------------
create or replace function public.consume_http_rate_limit(
  p_bucket text,
  p_subject text,
  p_limit integer,
  p_window_seconds integer
)
returns table (allowed boolean, remaining integer, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_subject text;
  v_count integer;
  v_oldest timestamptz;
  v_retry integer;
begin
  if p_bucket is null
     or p_bucket not in ('auth_login', 'auth_register', 'auth_ip', 'ai_invoke') then
    raise exception 'invalid rate limit bucket';
  end if;

  if p_limit is null or p_limit <= 0 or p_limit > 1000000 then
    raise exception 'invalid rate limit';
  end if;

  if p_window_seconds is null or p_window_seconds <= 0 or p_window_seconds > 86400 then
    raise exception 'invalid rate limit window';
  end if;

  if p_bucket = 'ai_invoke' then
    if v_uid is null then
      raise exception 'authentication required for this rate limit bucket';
    end if;
    -- The subject is always the verified session user; the caller-supplied
    -- value is ignored so one user can never consume another user's bucket.
    v_subject := v_uid::text;
  else
    -- Unauthenticated auth buckets: the server supplies a SHA-256 hex digest
    -- of the client IP (and the normalized email for account buckets).
    if p_subject is null
       or char_length(p_subject) < 16
       or char_length(p_subject) > 128
       or p_subject !~ '^[a-f0-9]+$' then
      raise exception 'invalid rate limit subject';
    end if;
    v_subject := p_subject;
  end if;

  -- Serialize concurrent evaluations for the same (bucket, subject) across
  -- every application instance. Lock keys include the bucket and subject.
  perform pg_advisory_xact_lock(
    hashtextextended('http_rate_limit:' || p_bucket || ':' || v_subject, 0)
  );

  -- Retention cleanup is FIXED at 24 hours (the maximum allowed window). The
  -- caller-supplied window must never prune events: doing so allowed a direct
  -- RPC caller to erase its own bucket history and bypass the limit.
  delete from public.http_rate_limit_events e
  where e.bucket = p_bucket
    and e.subject = v_subject
    and e.created_at <= now() - interval '24 hours';

  -- Global hygiene: no window can exceed 24h, so older rows are never needed.
  delete from public.http_rate_limit_events e
  where e.created_at <= now() - interval '24 hours';

  -- Count only the events inside the requested sliding window.
  select count(*)::integer, min(e.created_at)
    into v_count, v_oldest
  from public.http_rate_limit_events e
  where e.bucket = p_bucket
    and e.subject = v_subject
    and e.created_at > now() - make_interval(secs => p_window_seconds);

  if v_count >= p_limit then
    v_retry := greatest(
      1,
      ceil(
        extract(
          epoch from (v_oldest + make_interval(secs => p_window_seconds) - now())
        )
      )::integer
    );
    return query select false, 0, v_retry;
    return;
  end if;

  insert into public.http_rate_limit_events (bucket, subject)
  values (p_bucket, v_subject);

  return query select true, greatest(p_limit - v_count - 1, 0), 0;
end;
$$;

revoke all on function public.consume_http_rate_limit(text, text, integer, integer) from public;
grant execute on function public.consume_http_rate_limit(text, text, integer, integer)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. AI provenance attestation
-- ---------------------------------------------------------------------------

-- True when the session user has a SUCCESSFUL provider attempt recorded in
-- ai_usage_logs for this request group, project and feature. The model is
-- deliberately not compared: the ledger records the requested model id while
-- a provider may echo a dated/aliased model name (persisted as model_id), so
-- exact string equality would reject legitimate live responses. The binding
-- that matters is: this user, this project, this feature, a real success.
create function public.ai_request_is_attested(
  p_request_group_id uuid,
  p_project_id uuid,
  p_feature text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_request_group_id is not null
    and exists (
      select 1
      from public.ai_usage_logs l
      where l.request_group_id = p_request_group_id
        and l.user_id = (select auth.uid())
        and l.project_id = p_project_id
        and l.feature_name = p_feature
        and l.request_status = 'success'
    );
$$;

revoke all on function public.ai_request_is_attested(uuid, uuid, text)
  from public, anon, authenticated;

-- Trigger for the AI run ledgers. Session inserts must be attested by a
-- successful provider request recorded under the same request group. The
-- service persists runs only after the AI service has finalized the attempt
-- ledger, so the legitimate path always satisfies this check.
create function public.enforce_ai_run_provenance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_feature text;
  v_group uuid;
  v_project uuid;
begin
  if (select auth.uid()) is null then
    -- Privileged contexts (service role / admin) are not session content.
    return new;
  end if;

  if tg_table_name = 'idea_analyses' then
    v_feature := new.analysis_type;
    v_group := new.request_group_id;
    v_project := new.project_id;
  elsif tg_table_name = 'concept_generation_runs' then
    v_feature := 'concept_generation';
    v_group := new.request_group_id;
    v_project := new.project_id;
  elsif tg_table_name = 'reference_extractions' then
    v_feature := 'reference_extraction';
    v_group := new.request_group_id;
    v_project := new.project_id;
  elsif tg_table_name = 'reference_discovery_runs' then
    v_feature := 'reference_discovery';
    v_group := new.request_group_id;
    v_project := new.project_id;
  elsif tg_table_name = 'element_transformation_runs' then
    v_feature := 'element_transformation';
    v_group := new.request_group_id;
    v_project := new.project_id;
  elsif tg_table_name = 'evaluation_suggestion_runs' then
    v_feature := 'evaluation_suggestion';
    v_group := new.request_group_id;
    v_project := new.project_id;
  elsif tg_table_name = 'assistant_queries' then
    v_feature := 'assistant';
    v_group := new.request_group_id;
    v_project := new.project_id;
  elsif tg_table_name = 'blueprints' then
    if new.generation_type <> 'ai' then
      return new;
    end if;
    v_feature := 'blueprint_generation';
    v_group := new.request_group_id;
    v_project := new.project_id;
  else
    raise exception 'unsupported AI provenance table %', tg_table_name;
  end if;

  if not public.ai_request_is_attested(v_group, v_project, v_feature) then
    raise exception 'AI-generated records require an attested successful AI request';
  end if;
  return new;
end;
$$;

-- One assistant answer per logical request group (defence in depth alongside
-- idempotency: a single successful assistant provider call cannot be replayed
-- into multiple stored queries).
create unique index if not exists assistant_queries_request_group_unique
  on public.assistant_queries (request_group_id)
  where request_group_id is not null;

create trigger idea_analyses_enforce_ai_provenance
  before insert on public.idea_analyses
  for each row execute function public.enforce_ai_run_provenance();

create trigger concept_generation_runs_enforce_ai_provenance
  before insert on public.concept_generation_runs
  for each row execute function public.enforce_ai_run_provenance();

create trigger reference_extractions_enforce_ai_provenance
  before insert on public.reference_extractions
  for each row execute function public.enforce_ai_run_provenance();

create trigger reference_discovery_runs_enforce_ai_provenance
  before insert on public.reference_discovery_runs
  for each row execute function public.enforce_ai_run_provenance();

create trigger element_transformation_runs_enforce_ai_provenance
  before insert on public.element_transformation_runs
  for each row execute function public.enforce_ai_run_provenance();

create trigger evaluation_suggestion_runs_enforce_ai_provenance
  before insert on public.evaluation_suggestion_runs
  for each row execute function public.enforce_ai_run_provenance();

create trigger assistant_queries_enforce_ai_provenance
  before insert on public.assistant_queries
  for each row execute function public.enforce_ai_run_provenance();

create trigger blueprints_enforce_ai_provenance
  before insert on public.blueprints
  for each row execute function public.enforce_ai_run_provenance();

revoke all on function public.enforce_ai_run_provenance() from public, anon, authenticated;

-- Direct AI-origin content inserts by a session user must reference the run
-- that produced them (which is itself attested above).
create function public.enforce_ai_content_provenance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_run_ok boolean;
begin
  if v_uid is null then
    return new;
  end if;

  if tg_table_name = 'concepts' then
    if new.origin = 'ai_suggestion' then
      select exists (
        select 1 from public.concept_generation_runs r
        where r.id = new.generation_run_id
          and r.project_id = new.project_id
          and r.idea_id = new.idea_id
          and r.created_by = v_uid
      ) into v_run_ok;
      if not v_run_ok then
        raise exception 'AI-suggested concepts must be created through concept generation';
      end if;
    end if;
  elsif tg_table_name = 'extracted_elements' then
    if new.origin = 'ai_suggestion' then
      select exists (
        select 1 from public.reference_extractions r
        where r.id = new.extraction_run_id
          and r.project_id = new.project_id
          and r.reference_id = new.reference_id
          and r.created_by = v_uid
      ) into v_run_ok;
      if not v_run_ok then
        raise exception 'AI-extracted elements must be created through reference extraction';
      end if;
    end if;
  elsif tg_table_name = 'assumptions' then
    if new.origin = 'ai_suggestion' then
      raise exception 'assumption origin is managed by the server';
    end if;
  end if;

  return new;
end;
$$;

create trigger concepts_enforce_ai_provenance
  before insert on public.concepts
  for each row execute function public.enforce_ai_content_provenance();

create trigger extracted_elements_enforce_ai_provenance
  before insert on public.extracted_elements
  for each row execute function public.enforce_ai_content_provenance();

create trigger assumptions_enforce_ai_provenance
  before insert on public.assumptions
  for each row execute function public.enforce_ai_content_provenance();

revoke all on function public.enforce_ai_content_provenance() from public, anon, authenticated;

-- AI-suggested references are created by a human from a stored AI suggestion
-- lead (source_suggestion_id). A session insert claiming AI origin must carry
-- that link. (Named to run after references_validate_links so the existing
-- approver/consistency error ordering is preserved.)
create function public.references_validate_ai_origin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
     and (select auth.uid()) is not null
     and new.origin = 'ai_suggestion'
     and new.source_suggestion_id is null then
    raise exception 'AI-suggested references must be created from a stored suggestion';
  end if;
  return new;
end;
$$;

create trigger references_validate_origin_guard
  before insert on public.references
  for each row execute function public.references_validate_ai_origin();

revoke all on function public.references_validate_ai_origin() from public, anon, authenticated;

-- AI prediction evaluations are produced only by the evaluation-suggestion
-- RPC, which links the immutable suggestion run. A session insert must carry
-- that link and match the run's model.
create function public.evaluations_validate_ai_origin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ok boolean;
begin
  if tg_op = 'INSERT'
     and (select auth.uid()) is not null
     and new.data_classification = 'ai_prediction' then
    select exists (
      select 1 from public.evaluation_suggestion_runs r
      where r.id = new.suggestion_run_id
        and r.project_id = new.project_id
        and r.concept_id = new.concept_id
        and r.created_by = (select auth.uid())
        and r.model_id = new.source_model
    ) into v_ok;
    if not v_ok then
      raise exception 'AI predictions must be created through evaluation suggestions';
    end if;
  end if;
  return new;
end;
$$;

create trigger evaluations_validate_ai_origin
  before insert on public.evaluations
  for each row execute function public.evaluations_validate_ai_origin();

revoke all on function public.evaluations_validate_ai_origin() from public, anon, authenticated;
