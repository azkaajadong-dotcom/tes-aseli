-- KARSAVENA — 0015: Phase 4A.5 quota, usage security & billing hardening
--
-- Confirmed findings addressed (migration 0014 is historical and untouched):
-- 1. consume_ai_quota serialized only per user; two users in the same project
--    could race past the project daily limit. Now acquires advisory locks in
--    a deterministic order (project, then user) so both limits are safe.
-- 2. Reservation expiry was an arbitrary 5 minutes with no bound on total
--    request duration. Now the lease length is supplied by the server and is
--    guaranteed to exceed the bounded request deadline; a request cannot
--    outlive its reservation. complete_ai_quota only transitions in_flight
--    rows owned by the caller (returns boolean) so it cannot be double-applied
--    or applied by another user.
-- 3. ai_usage_logs_insert_own allowed any authenticated user to fabricate
--    usage rows through the Data API. Dropped; INSERT/UPDATE/DELETE revoked
--    from authenticated. Usage rows are written server-side only (service
--    role after authorization). SELECT isolation is unchanged.
-- 4. Per-attempt usage accounting: added request_group_id and attempt_index
--    so every provider attempt (retry, fallback) is recorded as its own row.
-- 5. New idempotency table + SECURITY DEFINER functions for upcoming AI
--    endpoints (DB-backed, multi-instance safe).

-- ---------------------------------------------------------------------------
-- 1. ai_usage_logs: server-only writes + per-attempt columns
-- ---------------------------------------------------------------------------
drop policy if exists "ai_usage_logs_insert_own" on public.ai_usage_logs;
revoke insert, update, delete on table public.ai_usage_logs from authenticated;

alter table public.ai_usage_logs
  add column if not exists request_group_id uuid,
  add column if not exists attempt_index integer not null default 0;

alter table public.ai_usage_logs
  add constraint ai_usage_logs_attempt_index_nonnegative check (attempt_index >= 0);

create index if not exists ai_usage_logs_request_group_idx
  on public.ai_usage_logs (request_group_id, attempt_index);

-- ---------------------------------------------------------------------------
-- 2. Quota functions: deterministic lock order + server-supplied lease
-- ---------------------------------------------------------------------------
drop function if exists public.consume_ai_quota(uuid, uuid, text, integer, integer, integer);
drop function if exists public.complete_ai_quota(uuid, text);

create function public.consume_ai_quota(
  p_user_id uuid,
  p_project_id uuid,
  p_feature_name text,
  p_user_daily_limit integer,
  p_project_daily_limit integer,
  p_concurrent_limit integer,
  p_lease_seconds integer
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

  if p_lease_seconds is null or p_lease_seconds <= 0 then
    return query select false, 'invalid_limit'::text, null::uuid;
    return;
  end if;

  -- Deterministic lock order: project first, then user. Every caller follows
  -- the same order, so concurrent requests cannot deadlock, and both the
  -- per-project and per-user limits are serialized across users/instances.
  if p_project_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('ai_quota:project:' || p_project_id::text, 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ai_quota:user:' || p_user_id::text, 0));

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

  insert into public.ai_quota_reservations (user_id, project_id, feature_name, expires_at)
  values (p_user_id, p_project_id, p_feature_name, now() + make_interval(secs => p_lease_seconds))
  returning id into v_id;

  return query select true, null::text, v_id;
end;
$$;

-- Transition a reservation out of in_flight. Only the owner may complete it,
-- and only once (a completed/failed reservation cannot be flipped again).
create function public.complete_ai_quota(
  p_reservation_id uuid,
  p_status text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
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
    and user_id = (select auth.uid())
    and status = 'in_flight';

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

revoke all on function public.consume_ai_quota(uuid, uuid, text, integer, integer, integer, integer) from public, anon;
revoke all on function public.complete_ai_quota(uuid, text) from public, anon;
grant execute on function public.consume_ai_quota(uuid, uuid, text, integer, integer, integer, integer) to authenticated, service_role;
grant execute on function public.complete_ai_quota(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. AI idempotency keys (DB-backed, multi-instance safe)
-- ---------------------------------------------------------------------------
create table public.ai_idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  project_id uuid references public.projects (id) on delete cascade,
  scope text not null check (char_length(btrim(scope)) between 1 and 120),
  idempotency_key text not null check (char_length(btrim(idempotency_key)) between 1 and 200),
  request_hash text not null check (char_length(request_hash) between 16 and 128),
  status text not null default 'in_progress' check (status in ('in_progress', 'completed', 'failed')),
  response jsonb,
  error_code text check (error_code is null or char_length(error_code) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint ai_idempotency_keys_scope_key_unique
    unique nulls not distinct (user_id, project_id, scope, idempotency_key)
);

create index ai_idempotency_keys_user_expires_idx
  on public.ai_idempotency_keys (user_id, expires_at);

alter table public.ai_idempotency_keys enable row level security;
alter table public.ai_idempotency_keys force row level security;

create policy "ai_idempotency_keys_select_own"
  on public.ai_idempotency_keys for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.ai_idempotency_keys from anon, public;
grant select on table public.ai_idempotency_keys to authenticated;
grant all on table public.ai_idempotency_keys to service_role;

-- Atomically claim an idempotency key.
-- Returns state: 'started' | 'in_progress' | 'completed' | 'conflict'.
create function public.begin_ai_idempotency(
  p_user_id uuid,
  p_project_id uuid,
  p_scope text,
  p_key text,
  p_request_hash text,
  p_lease_seconds integer
)
returns table (state text, record_id uuid, response jsonb)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.ai_idempotency_keys%rowtype;
  v_id uuid;
begin
  if (select auth.uid()) is null or p_user_id <> (select auth.uid()) then
    raise exception 'idempotency request must match the authenticated user';
  end if;
  if p_project_id is not null and not private.is_project_member(p_project_id) then
    raise exception 'idempotency project is not available to this user';
  end if;
  if p_scope is null or char_length(btrim(p_scope)) = 0
     or p_key is null or char_length(btrim(p_key)) = 0
     or p_request_hash is null or char_length(btrim(p_request_hash)) < 16 then
    raise exception 'invalid idempotency request';
  end if;
  if p_lease_seconds is null or p_lease_seconds <= 0 then
    raise exception 'invalid idempotency lease';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      'ai_idem:' || p_user_id::text || ':' || coalesce(p_project_id::text, '-') || ':' || p_scope || ':' || p_key,
      0
    )
  );

  select k.* into v_row
  from public.ai_idempotency_keys k
  where k.user_id = p_user_id
    and k.project_id is not distinct from p_project_id
    and k.scope = p_scope
    and k.idempotency_key = p_key
  for update;

  if not found then
    insert into public.ai_idempotency_keys
      (user_id, project_id, scope, idempotency_key, request_hash, status, expires_at)
    values
      (p_user_id, p_project_id, p_scope, p_key, p_request_hash, 'in_progress',
       now() + make_interval(secs => p_lease_seconds))
    returning id into v_id;
    return query select 'started'::text, v_id, null::jsonb;
    return;
  end if;

  -- Stale lease (crashed/abandoned request): allow a fresh takeover.
  if v_row.expires_at <= now() then
    update public.ai_idempotency_keys k
       set status = 'in_progress',
           request_hash = p_request_hash,
           response = null,
           error_code = null,
           updated_at = now(),
           expires_at = now() + make_interval(secs => p_lease_seconds)
     where k.id = v_row.id;
    return query select 'started'::text, v_row.id, null::jsonb;
    return;
  end if;

  -- Key reused with a different payload: always a conflict.
  if v_row.request_hash <> p_request_hash then
    return query select 'conflict'::text, v_row.id, null::jsonb;
    return;
  end if;

  if v_row.status = 'completed' then
    return query select 'completed'::text, v_row.id, v_row.response;
    return;
  end if;

  if v_row.status = 'in_progress' then
    return query select 'in_progress'::text, v_row.id, null::jsonb;
    return;
  end if;

  -- Previously failed with the same payload: allow a retry.
  update public.ai_idempotency_keys k
     set status = 'in_progress',
         response = null,
         error_code = null,
         updated_at = now(),
         expires_at = now() + make_interval(secs => p_lease_seconds)
   where k.id = v_row.id;
  return query select 'started'::text, v_row.id, null::jsonb;
end;
$$;

create function public.finish_ai_idempotency(
  p_record_id uuid,
  p_status text,
  p_response jsonb,
  p_error_code text,
  p_retention_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required';
  end if;
  if p_status not in ('completed', 'failed') then
    raise exception 'invalid idempotency status';
  end if;
  if p_retention_seconds is null or p_retention_seconds <= 0 then
    raise exception 'invalid idempotency retention';
  end if;

  update public.ai_idempotency_keys k
     set status = p_status,
         response = case when p_status = 'completed' then p_response else null end,
         error_code = case when p_status = 'failed' then p_error_code else null end,
         updated_at = now(),
         expires_at = now() + make_interval(secs => p_retention_seconds)
   where k.id = p_record_id
     and k.user_id = (select auth.uid())
     and k.status = 'in_progress';

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

revoke all on function public.begin_ai_idempotency(uuid, uuid, text, text, text, integer) from public, anon;
revoke all on function public.finish_ai_idempotency(uuid, text, jsonb, text, integer) from public, anon;
grant execute on function public.begin_ai_idempotency(uuid, uuid, text, text, text, integer) to authenticated, service_role;
grant execute on function public.finish_ai_idempotency(uuid, text, jsonb, text, integer) to authenticated, service_role;
