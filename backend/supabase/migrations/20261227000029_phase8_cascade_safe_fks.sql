-- KARSAVENA — 0029: cascade-safe project foreign keys (Phase 8 hardening)
--
-- Deleting a user account in one statement fires the ON DELETE SET NULL
-- updates on rows the user is attached to (created_by, actor_id, approved_by,
-- …) AND the ON DELETE CASCADE from projects (the user owns a project). The
-- SET NULL updates queue an AFTER ROW foreign-key check against
-- <table>_project_id_fkey; that check can run at the end of the statement
-- AFTER the project cascade has already removed the project row, failing with
-- "Key (project_id) is not present in table projects" even though the child
-- row is itself removed by the cascade in the same statement.
--
-- Fix: every foreign key in the public schema that references `projects` is
-- made DEFERRABLE INITIALLY DEFERRED. The check is then performed at COMMIT
-- time, after all cascades have completed, so account deletion is reliable
-- and referential integrity is still enforced (the constraint is not
-- weakened: a genuinely orphaned row still fails at commit).
--
-- This changes no API contract and no data; it only moves the FK check to the
-- end of the transaction.

do $$
declare
  rec record;
begin
  for rec in
    select con.conname, rel.relname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace n on n.oid = rel.relnamespace
    join pg_class refrel on refrel.oid = con.confrelid
    join pg_namespace rn on rn.oid = refrel.relnamespace
    where con.contype = 'f'
      and n.nspname = 'public'
      and rn.nspname = 'public'
      and refrel.relname = 'projects'
  loop
    execute format(
      'alter table public.%I alter constraint %I deferrable initially deferred',
      rec.relname,
      rec.conname
    );
  end loop;
end;
$$;
