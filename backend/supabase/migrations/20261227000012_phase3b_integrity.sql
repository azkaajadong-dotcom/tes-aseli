-- KARSAVENA — 0012: idea/reference integrity hardening (Phase 3B)
--
-- Findings addressed (verified against the Phase 3B schema audit):
-- 1. idea_versions had no UPDATE/DELETE policy, so RLS filtered authenticated
--    writes, but the table owner / service_role could still rewrite history.
--    Enforce immutability in a trigger. Deletes are allowed only when the
--    parent idea is gone (ON DELETE CASCADE); created_by may be nulled by the
--    FK's ON DELETE SET NULL when a user account is deleted.
-- 2. references.idea_id and extracted_elements.reference_id were checked only
--    by foreign keys, which bypass RLS and ignore project ownership. A user
--    with edit rights in project B could link to a record in project A by id.
--    Enforce same-project integrity in triggers.
-- 3. ideas, references and extracted_elements could be moved to another
--    project by updating project_id. Project ownership is immutable.
-- 4. AI-suggested references must not be inserted as already approved.

-- ---------------------------------------------------------------------------
-- 1. idea_versions are immutable
-- ---------------------------------------------------------------------------
create function public.prevent_idea_version_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- Allow only the FK cascade that clears created_by when a user is deleted.
    if new.created_by is null
       and old.created_by is not null
       and new.id = old.id
       and new.idea_id = old.idea_id
       and new.version_number = old.version_number
       and new.title = old.title
       and new.raw_idea = old.raw_idea
       and new.problem_description is not distinct from old.problem_description
       and new.target_users is not distinct from old.target_users
       and new.change_summary is not distinct from old.change_summary
       and new.created_at = old.created_at then
      return new;
    end if;
    raise exception 'idea_versions are immutable and cannot be modified';
  end if;

  -- DELETE: allow only the cascade from deleting the parent idea.
  if not exists (select 1 from public.ideas i where i.id = old.idea_id) then
    return old;
  end if;
  raise exception 'idea_versions are immutable and cannot be deleted';
end;
$$;

create trigger idea_versions_prevent_mutation
  before update or delete on public.idea_versions
  for each row execute function public.prevent_idea_version_mutation();

-- ---------------------------------------------------------------------------
-- 2. ideas cannot change project
-- ---------------------------------------------------------------------------
create function public.prevent_idea_project_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.project_id <> old.project_id then
    raise exception 'ideas cannot be moved between projects';
  end if;
  return new;
end;
$$;

create trigger ideas_prevent_project_change
  before update of project_id on public.ideas
  for each row execute function public.prevent_idea_project_change();

-- ---------------------------------------------------------------------------
-- 3. references: same-project idea link, immutable project, no AI self-approval
-- ---------------------------------------------------------------------------
create function public.validate_reference_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  idea_project_id uuid;
begin
  if tg_op = 'UPDATE' and new.project_id <> old.project_id then
    raise exception 'references cannot be moved between projects';
  end if;

  if new.idea_id is not null then
    select i.project_id into idea_project_id
    from public.ideas i
    where i.id = new.idea_id;

    -- Single message for missing and other-project ideas: no existence oracle.
    if idea_project_id is null or idea_project_id <> new.project_id then
      raise exception 'reference idea is not available in this project';
    end if;
  end if;

  if new.origin = 'ai_suggestion'
     and new.status = 'approved'
     and (tg_op = 'INSERT' or old.status is distinct from 'approved')
     and new.approved_by is null then
    raise exception 'AI-suggested references cannot be approved without a human approver';
  end if;

  return new;
end;
$$;

create trigger references_validate_links
  before insert or update of project_id, idea_id, status, origin, approved_by
  on public.references
  for each row execute function public.validate_reference_links();

-- ---------------------------------------------------------------------------
-- 4. extracted_elements: same-project reference link and immutable project
-- ---------------------------------------------------------------------------
create function public.validate_extracted_element_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reference_project_id uuid;
begin
  if tg_op = 'UPDATE' and new.project_id <> old.project_id then
    raise exception 'extracted elements cannot be moved between projects';
  end if;

  select r.project_id into reference_project_id
  from public.references r
  where r.id = new.reference_id;

  -- Single message for missing and other-project references.
  if reference_project_id is null or reference_project_id <> new.project_id then
    raise exception 'extracted element reference is not available in this project';
  end if;

  return new;
end;
$$;

create trigger extracted_elements_validate_links
  before insert or update of project_id, reference_id
  on public.extracted_elements
  for each row execute function public.validate_extracted_element_links();

-- ---------------------------------------------------------------------------
-- Trigger functions need no EXECUTE grant for triggers to fire.
-- ---------------------------------------------------------------------------
revoke all on function public.prevent_idea_version_mutation() from public, anon, authenticated;
revoke all on function public.prevent_idea_project_change() from public, anon, authenticated;
revoke all on function public.validate_reference_links() from public, anon, authenticated;
revoke all on function public.validate_extracted_element_links() from public, anon, authenticated;
