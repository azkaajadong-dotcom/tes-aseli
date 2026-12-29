-- KARSAVENA — 0031: content approval workflow (concepts + extracted elements)
--
-- AI-suggested concepts and AI-extracted elements are created with
-- origin = 'ai_suggestion' and approved_by / approved_at NULL. Until now there
-- was no explicit, auditable human approval path for them (only references and
-- AI analyses had one). This migration adds:
--
-- 1. content_approvals: append-only audit ledger of human approval decisions
--    (approved | rejected) on AI-suggested content (concept | extracted_element).
--    RLS: member select; editor insert as themselves. Authenticated gets
--    SELECT + INSERT only (no UPDATE/DELETE/TRUNCATE). Append-only trigger
--    permits only the project cascade, deletion of the backing extracted
--    element, and the FK cascade that nulls reviewer_id on account deletion.
-- 2. review_content_approval(entity_type, entity_id, decision, rationale):
--    SECURITY DEFINER RPC that re-checks edit permission, requires the entity
--    to be an AI suggestion of the same project, records the audit row,
--    updates the entity's approved_by/approved_at and mirrors the decision
--    onto the entity's lineage node (approved -> approved; rejected ->
--    rejected). Every decision records the reviewer (auth.uid()).
-- 3. Guard triggers on concepts and extracted_elements: approved_by /
--    approved_at may only change when a content_approvals row for that entity
--    was written in the SAME transaction (checked by xid), or through the FK
--    cascade that nulls approved_by when the approver account is deleted.
--    This stops direct PostgREST updates from self-approving AI content.
-- 4. When the approver account is deleted the entity reverts to unapproved
--    (approved_by/approved_at cleared) and its AI lineage node returns to
--    pending — no unattributed approval remains.
-- 5. Concept generation accepts AI-extracted elements only AFTER human
--    approval (enforced in the service; human-origin elements are unaffected).
-- 6. Concepts with approval history cannot be hard-deleted (archive instead);
--    deleting an extracted element removes its approval rows (activity log
--    still records the deletion).
-- 7. Activity history records each approval decision with the reviewer as
--    the actor.

-- ---------------------------------------------------------------------------
-- 1. Append-only content approval ledger
-- ---------------------------------------------------------------------------
create table public.content_approvals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  entity_type text not null check (entity_type in ('concept', 'extracted_element')),
  entity_id uuid not null,
  reviewer_id uuid references public.profiles (id) on delete set null,
  decision text not null check (decision in ('approved', 'rejected')),
  rationale text not null check (char_length(btrim(rationale)) between 1 and 5000),
  -- Transaction id of the approving transaction: the guard triggers on the
  -- entity tables require an approval row written in the same transaction.
  audit_xid xid8 not null default pg_current_xact_id(),
  created_at timestamptz not null default now()
);

create index content_approvals_entity_idx
  on public.content_approvals (entity_type, entity_id, created_at desc);
create index content_approvals_project_idx
  on public.content_approvals (project_id);
create index content_approvals_reviewer_idx
  on public.content_approvals (reviewer_id);

alter table public.content_approvals enable row level security;
alter table public.content_approvals force row level security;

create policy "content_approvals_select_member"
  on public.content_approvals for select to authenticated
  using (private.is_project_member(project_id));

create policy "content_approvals_insert_editor"
  on public.content_approvals for insert to authenticated
  with check (
    private.can_edit_project(project_id)
    and reviewer_id = (select auth.uid())
  );

revoke all on table public.content_approvals from anon, public, authenticated;
grant select, insert on table public.content_approvals to authenticated;
grant all on table public.content_approvals to service_role;

create function public.validate_content_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
  v_origin public.lineage_origin;
begin
  if new.reviewer_id is null then
    raise exception 'content approval reviewer is required';
  end if;
  if (select auth.uid()) is not null and new.reviewer_id <> (select auth.uid()) then
    raise exception 'content approval reviewer must match the authenticated user';
  end if;

  if new.entity_type = 'concept' then
    select c.project_id, c.origin into v_project, v_origin
    from public.concepts c where c.id = new.entity_id;
  elsif new.entity_type = 'extracted_element' then
    select e.project_id, e.origin into v_project, v_origin
    from public.extracted_elements e where e.id = new.entity_id;
  end if;

  if v_project is null or v_project <> new.project_id then
    raise exception 'content approval entity is not available in this project';
  end if;
  if v_origin <> 'ai_suggestion' then
    raise exception 'only AI-suggested content requires human approval';
  end if;

  return new;
end;
$$;

create trigger content_approvals_validate
  before insert on public.content_approvals
  for each row execute function public.validate_content_approval();

create function public.protect_content_approval_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.projects p where p.id = old.project_id) then
      return old; -- project cascade
    end if;
    if old.entity_type = 'extracted_element'
       and not exists (select 1 from public.extracted_elements e where e.id = old.entity_id) then
      return old; -- element deletion cascade
    end if;
    raise exception 'content approvals are append-only and cannot be deleted';
  end if;

  -- Allow only the FK cascade that nulls reviewer_id when a user is deleted.
  if new.reviewer_id is null and old.reviewer_id is not null
     and new.id = old.id
     and new.project_id = old.project_id
     and new.entity_type = old.entity_type
     and new.entity_id = old.entity_id
     and new.decision = old.decision
     and new.rationale = old.rationale
     and new.created_at = old.created_at then
    return new;
  end if;

  raise exception 'content approvals are append-only and cannot be modified';
end;
$$;

create trigger content_approvals_protect
  before update or delete on public.content_approvals
  for each row execute function public.protect_content_approval_mutation();

-- ---------------------------------------------------------------------------
-- 2. Guard triggers on the entity tables
-- ---------------------------------------------------------------------------
-- approved_by / approved_at on AI-suggested concepts and elements may only
-- change when an approval row was written in the same transaction (the RPC
-- below), or when the approver's account is deleted (FK SET NULL, which
-- reverts the entity to unapproved with approved_at cleared).
create function public.guard_content_approval_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entity_type text;
begin
  if tg_op <> 'UPDATE' then
    return new;
  end if;
  if new.approved_by is not distinct from old.approved_by
     and new.approved_at is not distinct from old.approved_at then
    return new;
  end if;

  -- FK cascade when the approver's account is deleted: revert to unapproved.
  if new.approved_by is null
     and old.approved_by is not null
     and new.approved_at is not distinct from old.approved_at then
    new.approved_at := null;
    return new;
  end if;

  v_entity_type := case tg_table_name
    when 'concepts' then 'concept'
    else 'extracted_element'
  end;

  if not exists (
    select 1 from public.content_approvals a
    where a.entity_type = v_entity_type
      and a.entity_id = new.id
      and a.audit_xid = pg_current_xact_id()
  ) then
    raise exception 'content approval must be recorded through the approval workflow';
  end if;

  return new;
end;
$$;

create trigger concepts_guard_approval
  before update of approved_by, approved_at on public.concepts
  for each row execute function public.guard_content_approval_fields();

create trigger extracted_elements_guard_approval
  before update of approved_by, approved_at on public.extracted_elements
  for each row execute function public.guard_content_approval_fields();

-- ---------------------------------------------------------------------------
-- 3. Atomic review RPC (permission + provenance re-checked in the database)
-- ---------------------------------------------------------------------------
create function public.review_content_approval(
  p_entity_type text,
  p_entity_id uuid,
  p_decision text,
  p_rationale text
)
returns setof public.content_approvals
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_project uuid;
  v_origin public.lineage_origin;
  v_node_id uuid;
  v_approval public.content_approvals;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if p_entity_type not in ('concept', 'extracted_element') then
    raise exception 'invalid content approval entity type';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'invalid content approval decision';
  end if;
  if p_rationale is null
     or char_length(btrim(p_rationale)) < 1
     or char_length(btrim(p_rationale)) > 5000 then
    raise exception 'invalid content approval rationale';
  end if;

  if p_entity_type = 'concept' then
    select c.project_id, c.origin into v_project, v_origin
    from public.concepts c where c.id = p_entity_id for update;
  else
    select e.project_id, e.origin into v_project, v_origin
    from public.extracted_elements e where e.id = p_entity_id for update;
  end if;

  if v_project is null then
    raise exception 'content item not found';
  end if;
  if not private.can_edit_project(v_project) then
    raise exception 'not authorized to review this content';
  end if;
  if v_origin <> 'ai_suggestion' then
    raise exception 'only AI-suggested content requires human approval';
  end if;

  -- Record the decision first: the guard trigger requires the approval row in
  -- the same transaction before the entity's approval fields may change.
  insert into public.content_approvals
    (project_id, entity_type, entity_id, reviewer_id, decision, rationale)
  values
    (v_project, p_entity_type, p_entity_id, v_uid, p_decision, btrim(p_rationale))
  returning * into v_approval;

  if p_decision = 'approved' then
    if p_entity_type = 'concept' then
      update public.concepts
         set approved_by = v_uid, approved_at = now()
       where id = p_entity_id;
      v_node_id := public.ensure_concept_lineage_node(v_project, p_entity_id);
    else
      update public.extracted_elements
         set approved_by = v_uid, approved_at = now()
       where id = p_entity_id;
      select n.id into v_node_id
      from public.lineage_nodes n
      where n.project_id = v_project
        and n.ref_table = 'extracted_elements'
        and n.ref_id = p_entity_id
      order by n.created_at asc
      limit 1;
    end if;

    if v_node_id is not null then
      update public.lineage_nodes
         set approval_status = 'approved',
             approved_by = v_uid,
             approved_at = now()
       where id = v_node_id;
    end if;
  else
    if p_entity_type = 'concept' then
      update public.concepts
         set approved_by = null, approved_at = null
       where id = p_entity_id;
      v_node_id := public.ensure_concept_lineage_node(v_project, p_entity_id);
    else
      update public.extracted_elements
         set approved_by = null, approved_at = null
       where id = p_entity_id;
      select n.id into v_node_id
      from public.lineage_nodes n
      where n.project_id = v_project
        and n.ref_table = 'extracted_elements'
        and n.ref_id = p_entity_id
      order by n.created_at asc
      limit 1;
    end if;

    if v_node_id is not null then
      update public.lineage_nodes
         set approval_status = 'rejected',
             approved_by = v_uid,
             approved_at = now()
       where id = v_node_id;
    end if;
  end if;

  return next v_approval;
  return;
end;
$$;

revoke all on function public.review_content_approval(text, uuid, text, text) from public, anon;
grant execute on function public.review_content_approval(text, uuid, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Deletion / cascade interactions
-- ---------------------------------------------------------------------------
-- Deleting an extracted element also removes its approval rows (the element
-- itself is being removed by explicit human action; the deletion is recorded
-- in the append-only activity log).
create function public.cleanup_content_approvals_on_element_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.projects p where p.id = old.project_id) then
    delete from public.content_approvals
    where entity_type = 'extracted_element'
      and entity_id = old.id;
  end if;
  return old;
end;
$$;

create trigger extracted_elements_cleanup_approvals_on_delete
  after delete on public.extracted_elements
  for each row execute function public.cleanup_content_approvals_on_element_delete();

-- Concepts with approval history cannot be hard-deleted (archive instead).
create or replace function public.protect_concept_deletion()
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
     or exists (select 1 from public.concept_selections s where s.concept_id = old.id)
     or exists (select 1 from public.evaluations e where e.concept_id = old.id)
     or exists (select 1 from public.evidence_records ev where ev.concept_id = old.id)
     or exists (select 1 from public.assumptions a where a.concept_id = old.id)
     or exists (select 1 from public.content_approvals ca
                where ca.entity_type = 'concept' and ca.entity_id = old.id) then
    raise exception 'concept has dependent history and cannot be deleted; archive it instead';
  end if;

  return old;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Activity history for approval decisions
-- ---------------------------------------------------------------------------
create function public.activity_on_content_approval_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id,
    new.reviewer_id,
    case
      when new.entity_type = 'concept' and new.decision = 'approved' then 'concept.approved'
      when new.entity_type = 'concept' then 'concept.rejected'
      when new.decision = 'approved' then 'extracted_element.approved'
      else 'extracted_element.rejected'
    end,
    new.entity_type,
    new.entity_id,
    jsonb_build_object('decision', new.decision)
  );
  return new;
end;
$$;

create trigger content_approvals_record_activity
  after insert on public.content_approvals
  for each row execute function public.activity_on_content_approval_insert();

-- ---------------------------------------------------------------------------
-- 6. Trigger/helper execute grants
-- ---------------------------------------------------------------------------
revoke all on function public.validate_content_approval() from public, anon, authenticated;
revoke all on function public.protect_content_approval_mutation() from public, anon, authenticated;
revoke all on function public.guard_content_approval_fields() from public, anon, authenticated;
revoke all on function public.cleanup_content_approvals_on_element_delete() from public, anon, authenticated;
revoke all on function public.activity_on_content_approval_insert() from public, anon, authenticated;
