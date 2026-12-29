-- KARSAVENA — 0013: concept integrity, branching engine, decision immutability, concept selection
--
-- Phase 3C audit findings addressed (all verified against the live local DB):
-- 1. concept_branches allowed cross-project edges and cycles (A -> B -> C -> A
--    inserted successfully) and had no same-project validation.
-- 2. concepts allowed a self-parent and a parent from another project; the
--    concept's project_id could be changed; concept creator could be forged.
-- 3. decisions allowed cross-project concept references, allowed a forged
--    decided_by, and were freely UPDATE/DELETE-able by editors.
-- 4. Deleting a concept cascaded its branches and unlinked decisions; there
--    was no protection for dependent creative history.
-- 5. Ordinary idea hard-delete by any editor destroyed idea version history
--    and unlinked concepts/references/evaluations. Deletion is now owner-only
--    and refused while dependent history exists (archive instead).
-- 6. Selection had no schema support -> append-only concept_selections table.
-- 7. Added ordering indexes for decisions.

-- ---------------------------------------------------------------------------
-- Graph helper: is `p_to` reachable from `p_from` via branch edges or the
-- parent_concept_id hierarchy? UNION (distinct) makes the recursive CTE
-- terminate even if the graph already contains a cycle.
-- ---------------------------------------------------------------------------
create function private.concept_path_exists(p_from uuid, p_to uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive reachable(id) as (
    select p_from
    union
    select nxt.id
    from reachable r
    cross join lateral (
      select cb.target_concept_id as id
      from public.concept_branches cb
      where cb.source_concept_id = r.id
      union
      select c.id
      from public.concepts c
      where c.parent_concept_id = r.id
    ) nxt
  )
  select exists (select 1 from reachable where id = p_to);
$$;

revoke all on function private.concept_path_exists(uuid, uuid) from public, anon;
grant execute on function private.concept_path_exists(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 1. concepts integrity: same-project idea/parent, no self-parent, no cycles,
--    immutable project/idea link, creator must be the authenticated user.
-- ---------------------------------------------------------------------------
create function public.validate_concept_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  idea_project uuid;
  parent_project uuid;
begin
  if tg_op = 'UPDATE' and new.project_id <> old.project_id then
    raise exception 'concepts cannot be moved between projects';
  end if;

  if new.idea_id is not null then
    select i.project_id into idea_project from public.ideas i where i.id = new.idea_id;
    if idea_project is null or idea_project <> new.project_id then
      raise exception 'concept idea is not available in this project';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    -- idea_id is immutable except when the idea is deleted (ON DELETE SET NULL).
    if new.idea_id is distinct from old.idea_id then
      if new.idea_id is null
         and old.idea_id is not null
         and not exists (select 1 from public.ideas i where i.id = old.idea_id) then
        null;
      else
        raise exception 'concept idea cannot be changed';
      end if;
    end if;
  end if;

  if new.parent_concept_id is not null then
    if new.id = new.parent_concept_id then
      raise exception 'a concept cannot be its own parent';
    end if;

    select c.project_id into parent_project
    from public.concepts c
    where c.id = new.parent_concept_id;
    if parent_project is null or parent_project <> new.project_id then
      raise exception 'parent concept is not available in this project';
    end if;

    if tg_op = 'INSERT' or new.parent_concept_id is distinct from old.parent_concept_id then
      -- Serialize graph mutations per project so concurrent reparenting cannot
      -- race past the cycle check.
      perform pg_advisory_xact_lock(hashtextextended(new.project_id::text, 0));
      if private.concept_path_exists(new.id, new.parent_concept_id) then
        raise exception 'concept hierarchy cannot contain a cycle';
      end if;
    end if;
  end if;

  if tg_op = 'INSERT' then
    if new.created_by is null then
      raise exception 'concept creator is required';
    end if;
    if (select auth.uid()) is not null and new.created_by <> (select auth.uid()) then
      raise exception 'concept creator must match the authenticated user';
    end if;
  end if;

  return new;
end;
$$;

create trigger concepts_validate_links
  before insert or update of project_id, idea_id, parent_concept_id, created_by
  on public.concepts
  for each row execute function public.validate_concept_links();

-- ---------------------------------------------------------------------------
-- 2. concept_branches: same-project endpoints, no self/duplicate edges,
--    cycle prevention, append-only rows, creator must be the authenticated user.
-- ---------------------------------------------------------------------------
create function public.validate_concept_branch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  source_project uuid;
  target_project uuid;
begin
  if tg_op = 'UPDATE' then
    -- Allow only the FK cascade that clears created_by when a user is deleted.
    if new.id = old.id
       and new.project_id = old.project_id
       and new.source_concept_id = old.source_concept_id
       and new.target_concept_id = old.target_concept_id
       and new.branch_reason is not distinct from old.branch_reason
       and new.created_at = old.created_at
       and new.created_by is null and old.created_by is not null then
      return new;
    end if;
    raise exception 'concept branches are append-only and cannot be modified';
  end if;

  -- Serialize branch creation per project. The trigger function is VOLATILE,
  -- so the recursive query below runs with a fresh READ COMMITTED snapshot
  -- after the lock is acquired and sees edges committed by the prior holder.
  perform pg_advisory_xact_lock(hashtextextended(new.project_id::text, 0));

  select c.project_id into source_project from public.concepts c where c.id = new.source_concept_id;
  select c.project_id into target_project from public.concepts c where c.id = new.target_concept_id;

  if source_project is null or target_project is null
     or source_project <> new.project_id or target_project <> new.project_id then
    raise exception 'branch concepts are not available in this project';
  end if;

  if new.source_concept_id = new.target_concept_id then
    raise exception 'a concept cannot branch into itself';
  end if;

  if private.concept_path_exists(new.target_concept_id, new.source_concept_id) then
    raise exception 'concept branch would create a cycle';
  end if;

  if new.created_by is null then
    raise exception 'branch creator is required';
  end if;
  if (select auth.uid()) is not null and new.created_by <> (select auth.uid()) then
    raise exception 'branch creator must match the authenticated user';
  end if;

  return new;
end;
$$;

create trigger concept_branches_validate
  before insert or update on public.concept_branches
  for each row execute function public.validate_concept_branch();

-- ---------------------------------------------------------------------------
-- 3. decisions: same-project concept, actor must be the authenticated user,
--    append-only (only FK nulling cascades allowed on update; delete only via
--    project cascade).
-- ---------------------------------------------------------------------------
create function public.validate_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  concept_project uuid;
begin
  if tg_op = 'INSERT' then
    if new.decided_by is null then
      raise exception 'decision actor is required';
    end if;
    if (select auth.uid()) is not null and new.decided_by <> (select auth.uid()) then
      raise exception 'decision actor must match the authenticated user';
    end if;

    if new.concept_id is not null then
      select c.project_id into concept_project from public.concepts c where c.id = new.concept_id;
      if concept_project is null or concept_project <> new.project_id then
        raise exception 'decision concept is not available in this project';
      end if;
    end if;

    return new;
  end if;

  if tg_op = 'UPDATE' then
    -- Only allow FK cascades that null decided_by or concept_id.
    if new.id = old.id
       and new.project_id = old.project_id
       and new.title = old.title
       and new.rationale = old.rationale
       and new.outcome is not distinct from old.outcome
       and new.decided_at = old.decided_at
       and (new.decided_by is not distinct from old.decided_by or (new.decided_by is null and old.decided_by is not null))
       and (new.concept_id is not distinct from old.concept_id or (new.concept_id is null and old.concept_id is not null))
       and (
         (new.decided_by is null and old.decided_by is not null)
         or (new.concept_id is null and old.concept_id is not null)
       ) then
      return new;
    end if;
    raise exception 'decisions are append-only and cannot be modified';
  end if;

  -- DELETE: allow only the cascade from deleting the project.
  if not exists (select 1 from public.projects p where p.id = old.project_id) then
    return old;
  end if;
  raise exception 'decisions are append-only and cannot be deleted';
end;
$$;

create trigger decisions_validate
  before insert or update or delete on public.decisions
  for each row execute function public.validate_decision();

-- Ordering indexes for decision history.
create index decisions_project_decided_idx
  on public.decisions (project_id, decided_at desc);
create index decisions_concept_decided_idx
  on public.decisions (concept_id, decided_at desc);

-- ---------------------------------------------------------------------------
-- 4. Protect creative history from concept hard-deletion.
--    A concept with branches, child concepts, decisions or selections cannot
--    be deleted (archive it instead). Deletion through project cascade is
--    still allowed.
-- ---------------------------------------------------------------------------
create function public.protect_concept_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.projects p where p.id = old.project_id) then
    return old; -- project cascade
  end if;

  if exists (select 1 from public.concept_branches b
             where b.source_concept_id = old.id or b.target_concept_id = old.id)
     or exists (select 1 from public.concepts c where c.parent_concept_id = old.id)
     or exists (select 1 from public.decisions d where d.concept_id = old.id)
     or exists (select 1 from public.concept_selections s where s.concept_id = old.id) then
    raise exception 'concept has dependent history and cannot be deleted; archive it instead';
  end if;

  return old;
end;
$$;

create trigger concepts_protect_deletion
  before delete on public.concepts
  for each row execute function public.protect_concept_deletion();

-- ---------------------------------------------------------------------------
-- 5. Idea deletion policy (traceability): hard deletion is refused while the
--    idea has dependent concepts, references or evaluations. Archive instead.
--    Project deletion cascades are still allowed.
-- ---------------------------------------------------------------------------
create function public.protect_idea_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.projects p where p.id = old.project_id) then
    return old; -- project cascade
  end if;

  if exists (select 1 from public.concepts c where c.idea_id = old.id)
     or exists (select 1 from public.references r where r.idea_id = old.id)
     or exists (select 1 from public.evaluations e where e.idea_id = old.id) then
    raise exception 'idea has dependent history and cannot be deleted; archive it instead';
  end if;

  return old;
end;
$$;

create trigger ideas_protect_deletion
  before delete on public.ideas
  for each row execute function public.protect_idea_deletion();

-- ---------------------------------------------------------------------------
-- 6. Concept selection (append-only history; latest row per idea is current).
-- ---------------------------------------------------------------------------
create table public.concept_selections (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  idea_id uuid not null references public.ideas (id) on delete cascade,
  concept_id uuid not null references public.concepts (id) on delete restrict,
  selected_by uuid references public.profiles (id) on delete set null,
  reason text not null check (char_length(btrim(reason)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index concept_selections_idea_created_idx
  on public.concept_selections (idea_id, created_at desc);
create index concept_selections_project_id_idx
  on public.concept_selections (project_id);
create index concept_selections_concept_id_idx
  on public.concept_selections (concept_id);

create function public.validate_concept_selection()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  idea_project uuid;
  concept_project uuid;
  concept_idea uuid;
begin
  if tg_op = 'INSERT' then
    if new.selected_by is null then
      raise exception 'selection actor is required';
    end if;
    if (select auth.uid()) is not null and new.selected_by <> (select auth.uid()) then
      raise exception 'selection actor must match the authenticated user';
    end if;

    select i.project_id into idea_project from public.ideas i where i.id = new.idea_id;
    if idea_project is null or idea_project <> new.project_id then
      raise exception 'selection idea is not available in this project';
    end if;

    select c.project_id, c.idea_id into concept_project, concept_idea
    from public.concepts c where c.id = new.concept_id;
    if concept_project is null or concept_project <> new.project_id
       or concept_idea is distinct from new.idea_id then
      raise exception 'selected concept is not available for this idea';
    end if;

    return new;
  end if;

  if tg_op = 'UPDATE' then
    -- Allow only the FK cascade that clears selected_by when a user is deleted.
    if new.id = old.id
       and new.project_id = old.project_id
       and new.idea_id = old.idea_id
       and new.concept_id = old.concept_id
       and new.reason = old.reason
       and new.created_at = old.created_at
       and new.selected_by is null and old.selected_by is not null then
      return new;
    end if;
    raise exception 'concept selections are append-only and cannot be modified';
  end if;

  -- DELETE: allow only cascades from deleting the idea or project.
  if not exists (select 1 from public.ideas i where i.id = old.idea_id)
     or not exists (select 1 from public.projects p where p.id = old.project_id) then
    return old;
  end if;
  raise exception 'concept selections are append-only and cannot be deleted';
end;
$$;

create trigger concept_selections_validate
  before insert or update or delete on public.concept_selections
  for each row execute function public.validate_concept_selection();

alter table public.concept_selections enable row level security;
alter table public.concept_selections force row level security;

create policy "concept_selections_select_member"
  on public.concept_selections for select to authenticated
  using (private.is_project_member(project_id));

create policy "concept_selections_insert_editor"
  on public.concept_selections for insert to authenticated
  with check (
    private.can_edit_project(project_id)
    and selected_by = (select auth.uid())
  );

-- Least privilege: authenticated users may only read and append selections.
revoke all on table public.concept_selections from anon, public;
grant select, insert on table public.concept_selections to authenticated;
grant all on table public.concept_selections to service_role;

-- ---------------------------------------------------------------------------
-- 7. Trigger functions need no EXECUTE grant for triggers to fire.
-- ---------------------------------------------------------------------------
revoke all on function public.validate_concept_links() from public, anon, authenticated;
revoke all on function public.validate_concept_branch() from public, anon, authenticated;
revoke all on function public.validate_decision() from public, anon, authenticated;
revoke all on function public.protect_concept_deletion() from public, anon, authenticated;
revoke all on function public.protect_idea_deletion() from public, anon, authenticated;
revoke all on function public.validate_concept_selection() from public, anon, authenticated;
