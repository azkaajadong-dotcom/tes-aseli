-- KARSAVENA — 0020: least-privilege table grants for authenticated
--
-- Confirmed during Phase 4B.2 verification:
-- Supabase grants ALL table privileges to authenticated (and anon) on every
-- new table in the public schema via default privileges. Migrations 0013,
-- 0014, 0015 and 0018 only wrote `revoke all ... from anon, public` — which
-- does not touch the `authenticated` role — so their intended
-- `grant select[, insert] ... to authenticated` never removed the default
-- grants. As a result authenticated held UPDATE/DELETE/TRUNCATE on the
-- restricted ledgers and TRUNCATE/REFERENCES/TRIGGER on every public table.
--
-- TRUNCATE bypasses Row Level Security and row-level BEFORE triggers, so an
-- authenticated user could wipe the immutable idea_analyses ledger, quota
-- state or idempotency records. This migration restores the intended grants:
--   * baseline (migration 0010): select, insert, update, delete on all tables
--     for authenticated — RLS still narrows every row;
--   * least-privilege ledgers: exactly what their migrations intended;
--   * no TRUNCATE / REFERENCES / TRIGGER / MAINTAIN for authenticated anywhere.
-- It does not weaken any RLS policy, changes no API contract, and every
-- legitimate authenticated path keeps working (RLS and SECURITY DEFINER
-- functions remain the only writers of the restricted ledgers).

-- 1. Drop the Supabase-default ALL grants, then re-apply the 0010 baseline.
revoke all on all tables in schema public from authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- 2. Least-privilege ledgers (match the intent of their originating migrations).
--    idea_analyses (0018): members read; editors insert as themselves; rows are
--    immutable (no UPDATE/DELETE/TRUNCATE for authenticated).
revoke insert, update, delete, truncate, references, trigger on table public.idea_analyses from authenticated;
grant select, insert on table public.idea_analyses to authenticated;

--    concept_selections (0013): members read; editors append as themselves.
revoke insert, update, delete, truncate, references, trigger on table public.concept_selections from authenticated;
grant select, insert on table public.concept_selections to authenticated;

--    ai_quota_reservations (0014): read own; writes via SECURITY DEFINER RPCs only.
revoke insert, update, delete, truncate, references, trigger on table public.ai_quota_reservations from authenticated;
grant select on table public.ai_quota_reservations to authenticated;

--    ai_idempotency_keys (0015): read own; writes via SECURITY DEFINER RPCs only.
revoke insert, update, delete, truncate, references, trigger on table public.ai_idempotency_keys from authenticated;
grant select on table public.ai_idempotency_keys to authenticated;

--    ai_usage_logs (0015): read own/manager; server-only writes (service role).
revoke insert, update, delete, truncate, references, trigger on table public.ai_usage_logs from authenticated;
grant select on table public.ai_usage_logs to authenticated;
