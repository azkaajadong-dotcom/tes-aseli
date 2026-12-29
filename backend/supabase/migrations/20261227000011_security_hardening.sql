-- KARSAVENA — 0011: security hardening
--
-- Findings addressed:
-- 1. Trigger functions created in the public schema received PostgreSQL's
--    default EXECUTE grant to PUBLIC, which includes anon/authenticated.
--    Trigger functions do not need EXECUTE for triggers to fire, so revoke it
--    (defense in depth; they are also not callable via PostgREST because they
--    return type trigger).
-- 2. activity_logs was append-only only at the RLS layer: the table owner and
--    service_role could still UPDATE or DELETE rows. Enforce append-only in a
--    trigger so the audit trail cannot be rewritten. Deletes caused by
--    ON DELETE CASCADE from projects are still allowed.
-- 3. Ensure no PUBLIC/anon EXECUTE on the private schema helpers (already
--    revoked in 0009; re-asserted idempotently).

-- ---------------------------------------------------------------------------
-- 1. Revoke EXECUTE on trigger functions in public from PUBLIC/anon/authenticated
-- ---------------------------------------------------------------------------
do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype = 'trigger'::regtype
  loop
    execute format(
      'revoke all on function %s from public, anon, authenticated',
      fn.signature
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Append-only activity_logs enforced by trigger
-- ---------------------------------------------------------------------------
create function public.prevent_activity_log_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    -- Allow deletes triggered by ON DELETE CASCADE when the owning project is
    -- already gone; block direct deletion otherwise.
    if not exists (
      select 1 from public.projects p where p.id = old.project_id
    ) then
      return old;
    end if;
    raise exception 'activity_logs are append-only and cannot be deleted';
  end if;

  -- Allow the FK cascade from deleting a user (actor_id -> null) only when
  -- nothing else changed. Any other update is rejected.
  if new.actor_id is null
     and old.actor_id is not null
     and new.id = old.id
     and new.project_id = old.project_id
     and new.action = old.action
     and new.entity_type is not distinct from old.entity_type
     and new.entity_id is not distinct from old.entity_id
     and new.metadata = old.metadata
     and new.created_at = old.created_at then
    return new;
  end if;

  raise exception 'activity_logs are append-only and cannot be updated';
end;
$$;

revoke all on function public.prevent_activity_log_mutation() from public, anon, authenticated;

create trigger activity_logs_prevent_mutation
  before update or delete on public.activity_logs
  for each row execute function public.prevent_activity_log_mutation();

-- ---------------------------------------------------------------------------
-- 3. Re-assert function execute grants in the private schema
-- ---------------------------------------------------------------------------
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
