-- KARSAVENA — 0041: Phase multi-account — provider account identity on the usage ledger
--
-- Additive only. This migration does NOT enable any account failover: it only
-- records which configured provider account served each attempt so estimated
-- cost can be reconciled per account from the ledger. No API key, prefix or
-- other secret is ever stored; provider_account_id is an opaque operator-chosen
-- label from NEXROUTER_ACCOUNTS (or "default" for the legacy single key).
--
-- Backward compatibility:
--   * Existing rows stay valid (provider_account_id / account_failover_from
--     are nullable, account_failover_used defaults to false).
--   * Existing inserts and finalization from older code keep working (they do
--     not touch the new columns, so old value = new value in the trigger).
--   * The lifecycle trigger is recreated so the new columns are immutable
--     identity fields on finalization and preserved on cascade updates.
--     IS DISTINCT FROM is used because a plain <> comparison is NULL when
--     either side is NULL and would silently let a NULL -> value change pass.

alter table public.ai_usage_logs
  add column if not exists provider_account_id text,
  add column if not exists account_failover_used boolean not null default false,
  add column if not exists account_failover_from text;

alter table public.ai_usage_logs
  add constraint ai_usage_logs_provider_account_id_len
    check (provider_account_id is null or char_length(btrim(provider_account_id)) between 1 and 60),
  add constraint ai_usage_logs_account_failover_from_len
    check (account_failover_from is null or char_length(btrim(account_failover_from)) between 1 and 60);

create index if not exists ai_usage_logs_provider_account_idx
  on public.ai_usage_logs (provider_account_id, created_at desc);

create or replace function public.protect_ai_usage_log_lifecycle()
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
     and new.provider_account_id is not distinct from old.provider_account_id
     and new.account_failover_used is not distinct from old.account_failover_used
     and new.account_failover_from is not distinct from old.account_failover_from
     and (new.user_id is not distinct from old.user_id or new.user_id is null)
     and (new.project_id is not distinct from old.project_id or new.project_id is null) then
    return new;
  end if;

  if old.request_status <> 'started' then
    raise exception 'AI usage record is already finalized and cannot be modified';
  end if;
  -- Check identity fields BEFORE the terminal-status check: an update that
  -- both changes an identity field (e.g. tries to alter an account column
  -- alongside a cascade-style NULL of user_id/project_id) and leaves
  -- request_status = 'started' is an identity violation, not merely an
  -- unfinished finalization. Normal finalization (identity unchanged) still
  -- hits the terminal-status check below.
  if new.id <> old.id
     or new.user_id is distinct from old.user_id
     or new.project_id is distinct from old.project_id
     or new.feature_name <> old.feature_name
     or new.model_id <> old.model_id
     or new.request_group_id is distinct from old.request_group_id
     or new.attempt_index <> old.attempt_index
     or new.started_at <> old.started_at
     or new.provider_account_id is distinct from old.provider_account_id
     or new.account_failover_used is distinct from old.account_failover_used
     or new.account_failover_from is distinct from old.account_failover_from then
    raise exception 'AI usage record identity fields cannot be changed on finalization';
  end if;
  if new.request_status = 'started' then
    raise exception 'finalization must set a terminal request_status';
  end if;
  return new;
end;
$$;
