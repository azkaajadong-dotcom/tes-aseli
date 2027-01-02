-- KARSAVENA — 0042: Auth recovery buckets + profile age/consent persistence
--
-- Additive migration (existing migrations are never edited):
--
--  A. Wider HTTP rate-limit buckets: confirmation resend and password reset
--     join the existing auth buckets so the new unauthenticated endpoints are
--     protected by the same database-backed sliding window
--     (public.consume_http_rate_limit). The bucket CHECK constraint and the
--     function's allow-list are both widened; the ai_invoke subject rule and
--     the hash-format rule for anonymous buckets are unchanged.
--
--  B. profiles.age_group / profiles.guardian_consent: the age group declared
--     at sign-up and the guardian consent recorded for minors are persisted
--     on the profile (summary attributes only — never a copy of the guardian
--     e-mail address). They are copied from the auth signUp metadata by the
--     handle_new_user trigger for new accounts and can only be set once:
--     a trigger refuses to change age_group afterwards, so a minor cannot
--     self-promote to "18-plus" through the API. Accounts that predate this
--     migration stay NULL (unknown).

-- ---------------------------------------------------------------------------
-- A. Rate-limit buckets: auth_resend + auth_recovery
-- ---------------------------------------------------------------------------

alter table public.http_rate_limit_events
  drop constraint if exists http_rate_limit_events_bucket_check;

alter table public.http_rate_limit_events
  add constraint http_rate_limit_events_bucket_check
  check (bucket in (
    'auth_login', 'auth_register', 'auth_ip', 'ai_invoke',
    'auth_resend', 'auth_recovery'
  ));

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
     or p_bucket not in (
       'auth_login', 'auth_register', 'auth_ip', 'ai_invoke',
       'auth_resend', 'auth_recovery'
     ) then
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
    -- Unauthenticated auth buckets: the server supplies an HMAC-SHA256 hex
    -- digest of the client IP (and the normalized email for account buckets).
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
-- B. profiles.age_group + profiles.guardian_consent
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists age_group text
    check (age_group is null or age_group in ('under-13', '13-17', '18-plus')),
  add column if not exists guardian_consent jsonb;

-- The consent object stores only the summary needed to record that a guardian
-- agreed: the guardian's display name, whether consent was given and when.
-- The guardian e-mail address is deliberately NOT stored. Shape is validated
-- so arbitrary jsonb cannot be attached to the profile.
alter table public.profiles
  drop constraint if exists profiles_guardian_consent_shape;
alter table public.profiles
  add constraint profiles_guardian_consent_shape
  check (
    guardian_consent is null
    or (
      jsonb_typeof(guardian_consent) = 'object'
      and (guardian_consent ->> 'guardianName') is not null
      and char_length(btrim(guardian_consent ->> 'guardianName')) between 2 and 80
      and (guardian_consent ->> 'confirmedAt') is not null
      and (guardian_consent ->> 'confirmedAt') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      and (guardian_consent ->> 'guardianName') = btrim(guardian_consent ->> 'guardianName')
    )
  );

-- Age group / consent may only be set once (migration from NULL to a value)
-- and are immutable afterwards. A minor can therefore never self-promote to
-- "18-plus" by calling PATCH /api/auth/profile or the Data API directly.
create function public.protect_profile_age_attributes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.age_group is distinct from old.age_group
     and old.age_group is not null then
    raise exception 'age_group cannot be changed once recorded';
  end if;
  if new.guardian_consent is distinct from old.guardian_consent
     and old.guardian_consent is not null then
    raise exception 'guardian_consent cannot be changed once recorded';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_age_attributes on public.profiles;
create trigger profiles_protect_age_attributes
  before update on public.profiles
  for each row execute function public.protect_profile_age_attributes();

revoke all on function public.protect_profile_age_attributes() from public, anon, authenticated;

-- Copy the age declaration made at sign-up from the Supabase Auth user
-- metadata into the profile row. Metadata keys are written only by the
-- backend register service (user-controlled fields are never trusted for
-- anything else). Invalid values are ignored (column stays NULL).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_age text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'age_group', '')), '');
  v_consent jsonb := null;
  v_guardian text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'guardian_name', '')), '');
begin
  if v_age not in ('under-13', '13-17', '18-plus') then
    v_age := null;
  end if;

  -- Only minors can carry a guardian consent summary.
  if v_age in ('under-13', '13-17')
     and v_guardian is not null
     and char_length(v_guardian) between 2 and 80 then
    v_consent := jsonb_build_object(
      'guardianName', v_guardian,
      'confirmedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );
  end if;

  insert into public.profiles (id, display_name, avatar_url, age_group, guardian_consent)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'User'
    ),
    nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
    v_age,
    v_consent
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
