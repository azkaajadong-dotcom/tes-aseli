-- KARSAVENA — 0017: Phase 4A.6 durable attempt lifecycle on ai_usage_logs
--
-- Depends on migration 0016 (enum value 'started' added in its own migration
-- so it is committed before use, as PostgreSQL requires).

-- ---------------------------------------------------------------------------
-- 1. Durable attempt lifecycle on ai_usage_logs (the single accounting ledger)
-- ---------------------------------------------------------------------------
alter table public.ai_usage_logs
  add column if not exists started_at timestamptz not null default now(),
  add column if not exists finished_at timestamptz;

create index if not exists ai_usage_logs_unfinished_idx
  on public.ai_usage_logs (started_at)
  where request_status = 'started';

-- A row may be finalized only once: from 'started' to a terminal status.
-- This trigger guards against duplicate/invalid finalization even for the
-- service role, and preserves the original start timestamp.
create function public.protect_ai_usage_log_lifecycle()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Allow the FK cascades that null user_id (user deleted) or project_id
  -- (project deleted) without changing any other field, in any status.
  -- At least one of user_id / project_id must actually transition to null.
  if ((new.user_id is null and old.user_id is not null)
      or (new.project_id is null and old.project_id is not null))
     and new.id = old.id
     and new.request_status = old.request_status
     and new.feature_name = old.feature_name
     and new.model_id = old.model_id
     and new.request_group_id is not distinct from old.request_group_id
     and new.attempt_index = old.attempt_index
     and new.started_at = old.started_at
     and new.finished_at is not distinct from old.finished_at
     and new.input_tokens is not distinct from old.input_tokens
     and new.output_tokens is not distinct from old.output_tokens
     and new.total_tokens is not distinct from old.total_tokens
     and new.estimated_cost is not distinct from old.estimated_cost
     and (new.user_id is not distinct from old.user_id or new.user_id is null)
     and (new.project_id is not distinct from old.project_id or new.project_id is null) then
    return new;
  end if;

  if old.request_status <> 'started' then
    raise exception 'AI usage record is already finalized and cannot be modified';
  end if;
  if new.request_status = 'started' then
    raise exception 'finalization must set a terminal request_status';
  end if;
  if new.id <> old.id
     or new.user_id is distinct from old.user_id
     or new.project_id is distinct from old.project_id
     or new.feature_name <> old.feature_name
     or new.model_id <> old.model_id
     or new.request_group_id is distinct from old.request_group_id
     or new.attempt_index <> old.attempt_index
     or new.started_at <> old.started_at then
    raise exception 'AI usage record identity fields cannot be changed on finalization';
  end if;
  return new;
end;
$$;

create trigger ai_usage_logs_protect_lifecycle
  before update on public.ai_usage_logs
  for each row execute function public.protect_ai_usage_log_lifecycle();

revoke all on function public.protect_ai_usage_log_lifecycle() from public, anon, authenticated;
