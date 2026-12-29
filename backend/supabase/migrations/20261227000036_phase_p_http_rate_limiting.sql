-- KARSAVENA — 0036: Phase P HTTP rate limiting (database-backed)
--
-- Protects authentication-sensitive and AI-intensive HTTP routes with a
-- rolling-window request limiter that is shared by every application
-- instance. State lives in PostgreSQL (http_rate_limit_events), so limits
-- hold across serverless instances and restarts; no in-memory state is used
-- and no external service is introduced.
--
-- Design:
-- * One append-then-prune event per allowed request; the window is sliding
--   (events older than the window are removed before counting).
-- * A per-(bucket, subject) transaction-scoped advisory lock serializes
--   concurrent requests from any instance, so the limit cannot be raced past.
-- * Buckets:
--     auth_login     — anonymous login attempts, subject = hash(ip|email)
--     auth_register  — anonymous registration attempts, subject = hash(ip|email)
--     auth_ip        — per-client-IP ceiling shared by login + register
--     ai_invoke      — AI routes; the subject is ALWAYS the verified session
--                      user (auth.uid()); callers cannot choose it.
-- * The limiter never replaces the existing AI quota/budget logic (consume_
--   ai_quota) or project authorization; routes keep those checks.
-- * Subjects are SHA-256 hex digests computed server-side; raw IP addresses
--   and email addresses are never stored in this table.
-- * Rows are bounded per (bucket, subject) by pruning on every call. The
--   table is not exposed to clients: RLS is enabled and forced and no table
--   privileges are granted to anon/authenticated; only the SECURITY DEFINER
--   function below reads/writes it.
-- * Grants: the RPC is executable by anon (needed by the unauthenticated
--   login/register routes) and authenticated (AI routes). For anon, only the
--   auth_* buckets are accepted, and the AI bucket always derives its subject
--   from auth.uid(). The AI bucket rejects anonymous callers.

create table public.http_rate_limit_events (
  id bigint generated always as identity primary key,
  bucket text not null check (bucket in ('auth_login', 'auth_register', 'auth_ip', 'ai_invoke')),
  subject text not null check (char_length(subject) between 1 and 200),
  created_at timestamptz not null default now()
);

create index http_rate_limit_events_lookup_idx
  on public.http_rate_limit_events (bucket, subject, created_at);

create index http_rate_limit_events_created_idx
  on public.http_rate_limit_events (created_at);

alter table public.http_rate_limit_events enable row level security;
alter table public.http_rate_limit_events force row level security;

-- The table holds only rate-limit counters and is never read by clients.
-- The inert SELECT policy keeps the "every public table has a policy"
-- invariant; no row is ever visible through it.
create policy "http_rate_limit_events_no_direct_access"
  on public.http_rate_limit_events for select to authenticated
  using (false);

revoke all on table public.http_rate_limit_events from anon, public, authenticated;
grant all on table public.http_rate_limit_events to service_role;

-- Atomic rolling-window limiter.
-- Returns one row: allowed, remaining, retry_after_seconds (0 when allowed).
create function public.consume_http_rate_limit(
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

  -- Bound storage: only events inside the active window are kept for this
  -- subject. (A request can never have more than p_limit rows in the window.)
  delete from public.http_rate_limit_events e
  where e.bucket = p_bucket
    and e.subject = v_subject
    and e.created_at <= now() - make_interval(secs => p_window_seconds);

  -- Global hygiene: no window can exceed 24h, so older rows are never needed.
  delete from public.http_rate_limit_events e
  where e.created_at <= now() - interval '1 day';

  select count(*)::integer, min(e.created_at)
    into v_count, v_oldest
  from public.http_rate_limit_events e
  where e.bucket = p_bucket
    and e.subject = v_subject;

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
