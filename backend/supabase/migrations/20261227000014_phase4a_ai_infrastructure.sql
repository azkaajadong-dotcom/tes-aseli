-- KARSAVENA — 0014: AI infrastructure (Phase 4A)
--
-- Audit findings addressed:
-- 1. ai_usage_logs lacked prompt identity/version, task tier, retry count,
--    fallback metadata, pricing version and a safe error code. Added as
--    nullable / defaulted columns (existing rows stay valid).
-- 2. ai_usage_logs had only a SELECT policy; server-side logging with the
--    authenticated client needs an INSERT policy that binds the row to the
--    caller and a project they belong to. Added without weakening SELECT.
-- 3. No quota/rate-limit storage existed. Added an atomic, DB-backed quota
--    reservation ledger + SECURITY DEFINER functions (advisory-lock
--    serialized per user) so serverless instances share state.

-- ---------------------------------------------------------------------------
-- 1. ai_usage_logs extensions
-- ---------------------------------------------------------------------------
alter table public.ai_usage_logs
  add column if not exists prompt_id text,
  add column if not exists prompt_version text,
  add column if not exists task_tier text,
  add column if not exists retry_count integer not null default 0,
  add column if not exists fallback_used boolean not null default false,
  add column if not exists fallback_from_model text,
  add column if not exists pricing_version text,
  add column if not exists error_code text;

alter table public.ai_usage_logs
  add constraint ai_usage_logs_retry_count_nonnegative check (retry_count >= 0),
  add constraint ai_usage_logs_prompt_id_len check (prompt_id is null or char_length(prompt_id) between 1 and 120),
  add constraint ai_usage_logs_prompt_version_len check (prompt_version is null or char_length(prompt_version) between 1 and 60),
  add constraint ai_usage_logs_error_code_len check (error_code is null or char_length(error_code) between 1 and 80),
  add constraint ai_usage_logs_pricing_version_len check (pricing_version is null or char_length(pricing_version) between 1 and 60);

create index if not exists ai_usage_logs_feature_idx
  on public.ai_usage_logs (feature_name, created_at desc);

-- Authenticated users may append usage rows only for themselves and only for
-- a project they are a member of. Existing SELECT policy is unchanged.
create policy "ai_usage_logs_insert_own"
  on public.ai_usage_logs for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (project_id is null or private.is_project_member(project_id))
  );

-- ---------------------------------------------------------------------------
-- 2. Atomic quota ledger
-- ---------------------------------------------------------------------------
create table public.ai_quota_reservations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  project_id uuid references public.projects (id) on delete cascade,
  feature_name text not null check (char_length(btrim(feature_name)) between 1 and 80),
  status text not null default 'in_flight' check (status in ('in_flight', 'completed', 'failed')),
  created_at timestamptz not null default now(),
  -- An in-flight reservation that is never completed stops counting toward the
  -- concurrency limit after this time (crash protection).
  expires_at timestamptz not null default now() + interval '5 minutes'
);

create index ai_quota_reservations_user_created_idx
  on public.ai_quota_reservations (user_id, created_at desc);
create index ai_quota_reservations_project_created_idx
  on public.ai_quota_reservations (project_id, created_at desc);
create index ai_quota_reservations_user_inflight_idx
  on public.ai_quota_reservations (user_id, status, expires_at);

alter table public.ai_quota_reservations enable row level security;
alter table public.ai_quota_reservations force row level security;

create policy "ai_quota_reservations_select_own"
  on public.ai_quota_reservations for select to authenticated
  using (user_id = (select auth.uid()));

-- Writes happen only through the SECURITY DEFINER functions below.
revoke all on table public.ai_quota_reservations from anon, public;
grant select on table public.ai_quota_reservations to authenticated;
grant all on table public.ai_quota_reservations to service_role;

-- Atomically reserve one AI request for the authenticated user.
-- Limits are passed by the server (configured, conservative defaults) so they
-- can be tuned without a migration. Serialized per user with an advisory
-- transaction lock so concurrent requests cannot exceed limits.
create function public.consume_ai_quota(
  p_user_id uuid,
  p_project_id uuid,
  p_feature_name text,
  p_user_daily_limit integer,
  p_project_daily_limit integer,
  p_concurrent_limit integer
)
returns table (allowed boolean, reason text, reservation_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_used integer;
  v_project_used integer;
  v_inflight integer;
  v_id uuid;
begin
  if (select auth.uid()) is null or p_user_id <> (select auth.uid()) then
    raise exception 'quota request must match the authenticated user';
  end if;

  if p_project_id is not null and not private.is_project_member(p_project_id) then
    raise exception 'quota project is not available to this user';
  end if;

  if p_user_daily_limit <= 0 or p_project_daily_limit <= 0 or p_concurrent_limit <= 0 then
    return query select false, 'invalid_limit'::text, null::uuid;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai_quota:' || p_user_id::text, 0));

  select count(*)::integer into v_user_used
  from public.ai_quota_reservations r
  where r.user_id = p_user_id
    and r.created_at > now() - interval '24 hours';

  if v_user_used >= p_user_daily_limit then
    return query select false, 'user_daily_limit'::text, null::uuid;
    return;
  end if;

  if p_project_id is not null then
    select count(*)::integer into v_project_used
    from public.ai_quota_reservations r
    where r.project_id = p_project_id
      and r.created_at > now() - interval '24 hours';

    if v_project_used >= p_project_daily_limit then
      return query select false, 'project_daily_limit'::text, null::uuid;
      return;
    end if;
  end if;

  select count(*)::integer into v_inflight
  from public.ai_quota_reservations r
  where r.user_id = p_user_id
    and r.status = 'in_flight'
    and r.expires_at > now();

  if v_inflight >= p_concurrent_limit then
    return query select false, 'concurrent_limit'::text, null::uuid;
    return;
  end if;

  insert into public.ai_quota_reservations (user_id, project_id, feature_name)
  values (p_user_id, p_project_id, p_feature_name)
  returning id into v_id;

  return query select true, null::text, v_id;
end;
$$;

-- Mark a reservation finished. Only the owner of the reservation may complete
-- it; expired/missing rows are a no-op.
create function public.complete_ai_quota(
  p_reservation_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required';
  end if;
  if p_status not in ('completed', 'failed') then
    raise exception 'invalid quota status';
  end if;

  update public.ai_quota_reservations
  set status = p_status
  where id = p_reservation_id
    and user_id = (select auth.uid());
end;
$$;

revoke all on function public.consume_ai_quota(uuid, uuid, text, integer, integer, integer) from public, anon;
revoke all on function public.complete_ai_quota(uuid, text) from public, anon;
grant execute on function public.consume_ai_quota(uuid, uuid, text, integer, integer, integer) to authenticated, service_role;
grant execute on function public.complete_ai_quota(uuid, text) to authenticated, service_role;
