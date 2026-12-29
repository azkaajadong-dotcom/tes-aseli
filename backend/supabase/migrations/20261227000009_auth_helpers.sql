-- KARSAVENA — 0009: authorization helper functions
--
-- Security model
-- --------------
-- * Every table is protected by Row Level Security (migration 0010).
-- * Policies call the SECURITY DEFINER helpers below so membership checks do
--   not recurse through project_members' own RLS policy.
-- * Helpers live in the non-exposed `private` schema. They read the caller
--   identity from auth.uid() and never trust user-supplied ids without
--   verifying membership.
-- * Role hierarchy: owner > admin > editor > viewer.
--     viewer  — read-only
--     editor  — create/update/delete project content
--     admin   — editor + manage project settings and members
--     owner   — admin + delete project; the single protected owner membership

create schema if not exists private;

revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Role lookups
-- ---------------------------------------------------------------------------

create function private.current_user_role(p_project_id uuid)
returns public.project_role
language sql
stable
security definer
set search_path = ''
as $$
  select pm.role
  from public.project_members pm
  where pm.project_id = p_project_id
    and pm.user_id = (select auth.uid())
  limit 1;
$$;

create function private.has_project_role(p_project_id uuid, p_roles public.project_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.project_members pm
    where pm.project_id = p_project_id
      and pm.user_id = (select auth.uid())
      and pm.role = any (p_roles)
  );
$$;

-- Any member of the project (read access).
create function private.is_project_member(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_project_role(
    p_project_id,
    array['owner', 'admin', 'editor', 'viewer']::public.project_role[]
  );
$$;

-- Members who may modify project content.
create function private.can_edit_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_project_role(
    p_project_id,
    array['owner', 'admin', 'editor']::public.project_role[]
  );
$$;

-- Members who may manage project settings and membership.
create function private.can_manage_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_project_role(
    p_project_id,
    array['owner', 'admin']::public.project_role[]
  );
$$;

create function private.is_project_owner(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_project_role(p_project_id, array['owner']::public.project_role[]);
$$;

-- ---------------------------------------------------------------------------
-- Cross-table lookups used by policies
-- ---------------------------------------------------------------------------

-- Resolve the owning project of an idea version row.
create function private.idea_project_id(p_idea_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select i.project_id from public.ideas i where i.id = p_idea_id;
$$;

-- Profiles are visible to the user themselves and to anyone who shares at
-- least one project with them.
create function private.shares_project_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id = (select auth.uid())
    or exists (
      select 1
      from public.project_members me
      join public.project_members them
        on them.project_id = me.project_id
      where me.user_id = (select auth.uid())
        and them.user_id = p_user_id
    );
$$;

-- Lock down execute privileges: only authenticated callers may invoke helpers.
revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;
