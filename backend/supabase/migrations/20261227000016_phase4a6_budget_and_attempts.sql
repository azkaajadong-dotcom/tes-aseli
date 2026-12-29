-- KARSAVENA — 0016: Phase 4A.6 monetary budget protection & durable attempt ledger
--
-- Migration 0015 is historical and untouched. Findings addressed:
-- 1. Quotas limited request COUNT only; there was no monetary (estimated cost)
--    budget. ai_quota_reservations gains reserved_cost_usd / settled_cost_usd
--    and consume_ai_quota enforces per-user and per-project rolling-24h
--    estimated-cost budgets under the same deterministic advisory locks.
-- 2. complete_ai_quota now accepts the settled (reconciled) estimated cost so
--    unused reservation is released and actual estimated spend is recorded.
-- 3. Provider attempts were only persisted AFTER createChatCompletion
--    finished. ai_usage_logs becomes the durable attempt ledger: the enum
--    gains 'started', rows are inserted with status 'started' BEFORE the
--    outbound provider call and finalized in place afterwards (only rows
--    still in 'started' can be finalized, so duplicate finalization is a
--    no-op). No second ledger table is introduced: one row per attempt stays
--    the single source of accounting truth.
--
-- Budget accounting notes:
-- - Costs are application-side ESTIMATES from NEXROUTER_PRICING; they are not
--   NexRouter billing. Reconcile with the NexRouter dashboard and configure
--   provider-side spending limits as an additional control.
-- - A reservation with settled_cost_usd IS NULL counts at its reserved amount
--   (conservative: unknown actual spend is never released).
-- - Expired in-flight reservations (crashed process) still count at their
--   reserved amount toward the rolling-24h budget (money may have been spent).

-- ---------------------------------------------------------------------------
-- 1. Monetary columns on the quota/reservation ledger
-- ---------------------------------------------------------------------------
alter table public.ai_quota_reservations
  add column if not exists reserved_cost_usd numeric(12, 6) not null default 0,
  add column if not exists settled_cost_usd numeric(12, 6);

alter table public.ai_quota_reservations
  add constraint ai_quota_reservations_reserved_cost_nonneg check (reserved_cost_usd >= 0),
  add constraint ai_quota_reservations_settled_cost_nonneg check (settled_cost_usd is null or settled_cost_usd >= 0);

-- ---------------------------------------------------------------------------
-- 2. consume_ai_quota: add estimated-cost budget enforcement (defaults keep
--    existing callers working: default budget is effectively unlimited).
-- ---------------------------------------------------------------------------
drop function if exists public.consume_ai_quota(uuid, uuid, text, integer, integer, integer, integer);

create function public.consume_ai_quota(
  p_user_id uuid,
  p_project_id uuid,
  p_feature_name text,
  p_user_daily_limit integer,
  p_project_daily_limit integer,
  p_concurrent_limit integer,
  p_lease_seconds integer,
  p_reserved_cost_usd numeric default 0,
  p_user_daily_budget_usd numeric default 1000000,
  p_project_daily_budget_usd numeric default 1000000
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
  v_user_spent numeric;
  v_project_spent numeric;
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

  if p_reserved_cost_usd is null or p_reserved_cost_usd < 0
     or p_user_daily_budget_usd is null or p_user_daily_budget_usd <= 0
     or p_project_daily_budget_usd is null or p_project_daily_budget_usd <= 0 then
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

  -- Rolling-24h estimated spend: settled cost when known, otherwise the
  -- reserved (worst-case) amount. Unknown spend is never released.
  select coalesce(sum(coalesce(r.settled_cost_usd, r.reserved_cost_usd)), 0)
  into v_user_spent
  from public.ai_quota_reservations r
  where r.user_id = p_user_id
    and r.created_at > now() - interval '24 hours';

  if v_user_spent + p_reserved_cost_usd > p_user_daily_budget_usd then
    return query select false, 'user_budget_exceeded'::text, null::uuid;
    return;
  end if;

  if p_project_id is not null then
    select coalesce(sum(coalesce(r.settled_cost_usd, r.reserved_cost_usd)), 0)
    into v_project_spent
    from public.ai_quota_reservations r
    where r.project_id = p_project_id
      and r.created_at > now() - interval '24 hours';

    if v_project_spent + p_reserved_cost_usd > p_project_daily_budget_usd then
      return query select false, 'project_budget_exceeded'::text, null::uuid;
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

  insert into public.ai_quota_reservations
    (user_id, project_id, feature_name, expires_at, reserved_cost_usd)
  values
    (p_user_id, p_project_id, p_feature_name,
     now() + make_interval(secs => p_lease_seconds), p_reserved_cost_usd)
  returning id into v_id;

  return query select true, null::text, v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. complete_ai_quota: record the settled estimated cost (nullable = keep
--    the reserved amount for budget accounting).
-- ---------------------------------------------------------------------------
drop function if exists public.complete_ai_quota(uuid, text);

create function public.complete_ai_quota(
  p_reservation_id uuid,
  p_status text,
  p_settled_cost_usd numeric default null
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
  if p_settled_cost_usd is not null and p_settled_cost_usd < 0 then
    raise exception 'invalid settled cost';
  end if;

  update public.ai_quota_reservations
  set status = p_status,
      settled_cost_usd = p_settled_cost_usd
  where id = p_reservation_id
    and user_id = (select auth.uid())
    and status = 'in_flight';

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

revoke all on function public.consume_ai_quota(uuid, uuid, text, integer, integer, integer, integer, numeric, numeric, numeric) from public, anon;
revoke all on function public.complete_ai_quota(uuid, text, numeric) from public, anon;
grant execute on function public.consume_ai_quota(uuid, uuid, text, integer, integer, integer, integer, numeric, numeric, numeric) to authenticated, service_role;
grant execute on function public.complete_ai_quota(uuid, text, numeric) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Durable attempt lifecycle: new 'started' status value
--    (added in this migration so it is committed before migration 0017 uses it)
-- ---------------------------------------------------------------------------
alter type public.ai_request_status add value if not exists 'started';
