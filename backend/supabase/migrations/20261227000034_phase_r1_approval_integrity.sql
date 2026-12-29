-- KARSAVENA — 0034: Phase R1 follow-up — approval & provenance integrity
--
-- Gap analysis (verified with rollback-safe probes) found these holes in the
-- Phase R1 content-approval workflow and the surrounding provenance tables:
--
-- 1. INSERT bypass: the approval guard only ran on UPDATE, so an editor could
--    insert a concept / extracted element already marked approved (and even a
--    human-origin row carrying an approver). The guard now runs on INSERT too
--    and requires approval fields to be NULL at creation.
-- 2. Direct un-approval: the "FK cascade" branch of the guard accepted ANY
--    update that only nulled approved_by. It now requires that the previous
--    approver profile no longer exists (the real ON DELETE SET NULL case).
-- 3. Direct ledger fabrication: authenticated held INSERT on content_approvals
--    and idea_analysis_reviews, so a client could write an audit row (which
--    also emitted an activity record) without using the SECURITY DEFINER RPC.
--    Both tables are now SELECT-only for authenticated; writes come only
--    from the RPCs / triggers.
-- 4. Direct lineage tampering: authenticated held INSERT/UPDATE/DELETE on
--    lineage_nodes / lineage_edges and could set approval_status = 'approved'
--    directly. The lineage graph is now read-only for authenticated
--    (SELECT only); all writes happen through SECURITY DEFINER triggers/RPCs.
-- 5. No invalidation state: approved AI content could be edited silently and
--    kept its approval. A BEFORE UPDATE trigger now records an `invalidated`
--    ledger row, clears approved_by/approved_at, and returns the lineage node
--    and its edges to pending when reviewable content fields change.
-- 6. Provenance was mutable: concepts.origin / generation_* and
--    extracted_elements.origin / extraction_run_id / created_by and
--    references.origin could be rewritten by an editor. Provenance is now
--    immutable (created_by may only be nulled by the FK cascade when the
--    creator's account is deleted).
-- 7. Reference approval attribution: an editor could set approved_by to a
--    different user. The approver must now match the authenticated user.
-- 8. Unattributed approval remained after the approver's account was deleted:
--    the entity reverted to unapproved but its lineage node stayed approved.
--    An AFTER UPDATE trigger now returns the AI lineage node/edges to pending
--    when the approval was cleared by the FK cascade (not by a review RPC).
-- 9. Lineage edges were never synced with an approval decision (node became
--    approved while its ai_suggestion edge stayed pending). The review RPC
--    and the analysis review sync now mirror the decision onto the affected
--    ai_suggestion edges as well.
--
-- No historical migration is modified; all objects are re-created or added.

-- ---------------------------------------------------------------------------
-- 1. Content approval ledger: allow the `invalidated` decision
-- ---------------------------------------------------------------------------
alter table public.content_approvals drop constraint if exists content_approvals_decision_check;
alter table public.content_approvals
  add constraint content_approvals_decision_check
  check (decision in ('approved', 'rejected', 'invalidated'));

-- Reviewer attribution: required for human decisions (auth.uid() present);
-- system invalidations performed outside an authenticated session may carry a
-- NULL reviewer.
create or replace function public.validate_content_approval()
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
    if (select auth.uid()) is not null then
      raise exception 'content approval reviewer is required';
    end if;
  elsif (select auth.uid()) is not null and new.reviewer_id <> (select auth.uid()) then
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

-- Append-only: the reviewer FK cascade is only honoured when the reviewer
-- profile really no longer exists.
create or replace function public.protect_content_approval_mutation()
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
     and not exists (select 1 from public.profiles p where p.id = old.reviewer_id)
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

-- ---------------------------------------------------------------------------
-- 2. Approval field guard: INSERT included; stricter cascade condition
-- ---------------------------------------------------------------------------
create or replace function public.guard_content_approval_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entity_type text;
begin
  if tg_op = 'INSERT' then
    if new.approved_by is not null or new.approved_at is not null then
      raise exception 'content must start unapproved; use the approval workflow';
    end if;
    return new;
  end if;

  if new.approved_by is not distinct from old.approved_by
     and new.approved_at is not distinct from old.approved_at then
    return new;
  end if;

  v_entity_type := case tg_table_name
    when 'concepts' then 'concept'
    else 'extracted_element'
  end;

  -- An approval row written in this transaction authorises the change.
  if exists (
    select 1 from public.content_approvals a
    where a.entity_type = v_entity_type
      and a.entity_id = new.id
      and a.audit_xid = pg_current_xact_id()
  ) then
    return new;
  end if;

  -- FK cascade when the approver's account is deleted: revert to unapproved.
  if new.approved_by is null
     and old.approved_by is not null
     and new.approved_at is not distinct from old.approved_at
     and not exists (select 1 from public.profiles p where p.id = old.approved_by) then
    new.approved_at := null;
    return new;
  end if;

  raise exception 'content approval must be recorded through the approval workflow';
end;
$$;

drop trigger if exists concepts_guard_approval on public.concepts;
create trigger concepts_guard_approval
  before insert or update of approved_by, approved_at on public.concepts
  for each row execute function public.guard_content_approval_fields();

drop trigger if exists extracted_elements_guard_approval on public.extracted_elements;
create trigger extracted_elements_guard_approval
  before insert or update of approved_by, approved_at on public.extracted_elements
  for each row execute function public.guard_content_approval_fields();

-- ---------------------------------------------------------------------------
-- 3. Invalidation: editing approved AI content clears the approval
-- ---------------------------------------------------------------------------
create function public.invalidate_content_approval_on_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entity_type text := case tg_table_name when 'concepts' then 'concept' else 'extracted_element' end;
  v_changed boolean;
  v_node_id uuid;
begin
  if old.origin <> 'ai_suggestion' or old.approved_by is null then
    return new;
  end if;

  if tg_table_name = 'concepts' then
    v_changed := new.title is distinct from old.title
      or new.description is distinct from old.description
      or new.differences is distinct from old.differences
      or new.benefits is distinct from old.benefits
      or new.limitations is distinct from old.limitations
      or new.next_steps is distinct from old.next_steps;
  else
    v_changed := new.label is distinct from old.label
      or new.element_type is distinct from old.element_type
      or new.content is distinct from old.content
      or new.rationale is distinct from old.rationale
      or new.source_excerpt is distinct from old.source_excerpt;
  end if;
  if not v_changed then
    return new;
  end if;

  -- Record the invalidation in the append-only ledger first (same xid) so the
  -- approval-field guard accepts the cleared columns below.
  insert into public.content_approvals
    (project_id, entity_type, entity_id, reviewer_id, decision, rationale)
  values
    (old.project_id, v_entity_type, old.id, (select auth.uid()), 'invalidated',
     'Content edited after human approval; approval invalidated');

  new.approved_by := null;
  new.approved_at := null;

  if tg_table_name = 'concepts' then
    select n.id into v_node_id
    from public.lineage_nodes n
    where n.project_id = old.project_id
      and n.ref_table = 'concepts'
      and n.ref_id = old.id
    order by n.created_at asc
    limit 1;
  else
    select n.id into v_node_id
    from public.lineage_nodes n
    where n.project_id = old.project_id
      and n.ref_table = 'extracted_elements'
      and n.ref_id = old.id
    order by n.created_at asc
    limit 1;
  end if;

  if v_node_id is not null then
    update public.lineage_nodes
       set approval_status = 'pending',
           approved_by = null,
           approved_at = null
     where id = v_node_id
       and origin = 'ai_suggestion';
    update public.lineage_edges
       set approval_status = 'pending',
           approved_by = null,
           approved_at = null
     where project_id = old.project_id
       and origin = 'ai_suggestion'
       and (source_node_id = v_node_id or target_node_id = v_node_id);
  end if;

  return new;
end;
$$;

create trigger concepts_approval_invalidate
  before update of title, description, differences, benefits, limitations, next_steps
  on public.concepts
  for each row execute function public.invalidate_content_approval_on_edit();

create trigger extracted_elements_approval_invalidate
  before update of label, element_type, content, rationale, source_excerpt
  on public.extracted_elements
  for each row execute function public.invalidate_content_approval_on_edit();

-- ---------------------------------------------------------------------------
-- 4. Revert unattributed lineage approvals when the approver account dies
-- ---------------------------------------------------------------------------
create function public.revert_content_approval_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entity_type text := case tg_table_name when 'concepts' then 'concept' else 'extracted_element' end;
  v_node_id uuid;
begin
  if old.approved_by is null or new.approved_by is not null then
    return new;
  end if;

  -- A decision recorded in this transaction (rejected / invalidated) already
  -- synced the lineage node; nothing to revert.
  if exists (
    select 1 from public.content_approvals a
    where a.entity_type = v_entity_type
      and a.entity_id = new.id
      and a.audit_xid = pg_current_xact_id()
  ) then
    return new;
  end if;

  if tg_table_name = 'concepts' then
    select n.id into v_node_id
    from public.lineage_nodes n
    where n.project_id = new.project_id
      and n.ref_table = 'concepts'
      and n.ref_id = new.id
    order by n.created_at asc
    limit 1;
  else
    select n.id into v_node_id
    from public.lineage_nodes n
    where n.project_id = new.project_id
      and n.ref_table = 'extracted_elements'
      and n.ref_id = new.id
    order by n.created_at asc
    limit 1;
  end if;

  if v_node_id is not null then
    update public.lineage_nodes
       set approval_status = 'pending',
           approved_by = null,
           approved_at = null
     where id = v_node_id
       and origin = 'ai_suggestion'
       and approval_status = 'approved';
    update public.lineage_edges
       set approval_status = 'pending',
           approved_by = null,
           approved_at = null
     where project_id = new.project_id
       and origin = 'ai_suggestion'
       and (source_node_id = v_node_id or target_node_id = v_node_id)
       and approval_status = 'approved';
  end if;

  return new;
end;
$$;

create trigger concepts_revert_approval_lineage
  after update of approved_by on public.concepts
  for each row execute function public.revert_content_approval_lineage();

create trigger extracted_elements_revert_approval_lineage
  after update of approved_by on public.extracted_elements
  for each row execute function public.revert_content_approval_lineage();

-- ---------------------------------------------------------------------------
-- 5. Review RPC: mirror the decision onto the node's ai_suggestion edges
-- ---------------------------------------------------------------------------
create or replace function public.review_content_approval(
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
  v_edge_status public.approval_status;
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

    v_edge_status := 'approved';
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

    v_edge_status := 'rejected';
  end if;

  if v_node_id is not null then
    update public.lineage_nodes
       set approval_status = v_edge_status,
           approved_by = v_uid,
           approved_at = now()
     where id = v_node_id;

    -- Mirror the decision onto the node's AI-suggested edges so the graph
    -- shows consistent approval state (human edges are approved by default).
    update public.lineage_edges
       set approval_status = v_edge_status,
           approved_by = v_uid,
           approved_at = now()
     where project_id = v_project
       and origin = 'ai_suggestion'
       and (source_node_id = v_node_id or target_node_id = v_node_id);
  end if;

  return next v_approval;
  return;
end;
$$;

revoke all on function public.review_content_approval(text, uuid, text, text) from public, anon;
grant execute on function public.review_content_approval(text, uuid, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Activity for the invalidated decision
-- ---------------------------------------------------------------------------
create or replace function public.activity_on_content_approval_insert()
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
      when new.decision = 'invalidated' and new.entity_type = 'concept' then 'concept.approval_invalidated'
      when new.decision = 'invalidated' then 'extracted_element.approval_invalidated'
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

-- ---------------------------------------------------------------------------
-- 7. Provenance immutability (concepts, extracted_elements)
-- ---------------------------------------------------------------------------
create function public.protect_content_provenance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'concepts' then
    if new.origin is distinct from old.origin
       or new.generation_model is distinct from old.generation_model
       or new.generation_prompt_version is distinct from old.generation_prompt_version
       or new.generation_instructions is distinct from old.generation_instructions
       or new.generation_run_id is distinct from old.generation_run_id then
      raise exception 'concept provenance cannot be changed';
    end if;
  elsif tg_table_name = 'extracted_elements' then
    if new.origin is distinct from old.origin
       or new.extraction_run_id is distinct from old.extraction_run_id then
      raise exception 'extracted element provenance cannot be changed';
    end if;
  end if;

  -- created_by is immutable; it may only be nulled by the FK cascade when
  -- the creator's account has been deleted.
  if new.created_by is distinct from old.created_by then
    if not (
      new.created_by is null
      and old.created_by is not null
      and not exists (select 1 from public.profiles p where p.id = old.created_by)
    ) then
      raise exception 'content creator cannot be changed';
    end if;
  end if;

  return new;
end;
$$;

create trigger concepts_protect_provenance
  before update of origin, created_by, generation_model, generation_prompt_version,
    generation_instructions, generation_run_id
  on public.concepts
  for each row execute function public.protect_content_provenance();

create trigger extracted_elements_protect_provenance
  before update of origin, created_by, extraction_run_id
  on public.extracted_elements
  for each row execute function public.protect_content_provenance();

-- ---------------------------------------------------------------------------
-- 8. References: immutable origin, approver must be the session user
-- ---------------------------------------------------------------------------
create or replace function public.validate_reference_links()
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

  if tg_op = 'UPDATE' and new.origin <> old.origin then
    raise exception 'reference origin cannot be changed';
  end if;

  -- Approver account deleted: approval loses its attributable approver.
  if tg_op = 'UPDATE'
     and new.status = 'approved'
     and new.approved_by is null
     and old.approved_by is not null
     and new.approved_at is not distinct from old.approved_at then
    new.status := 'suggested';
    new.approved_at := null;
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

  -- The recorded approver must be the authenticated user (human decision).
  if new.approved_by is not null and (select auth.uid()) is not null then
    if new.approved_by <> (select auth.uid()) then
      raise exception 'reference approver must match the authenticated user';
    end if;
  end if;

  return new;
end;
$$;

-- The approvals workflow already records reviewer matches; lineage review
-- sync also mirrors the outcome onto the analysis' ai_suggestion edges and
-- reverts an unattributed approval when the reviewer account is deleted.
create or replace function public.sync_analysis_lineage_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_node_id uuid;
  v_status public.approval_status;
  v_uid uuid;
  v_at timestamptz;
begin
  -- FK cascade: the reviewer account was deleted; the review is no longer
  -- attributable, so the AI node/edges return to pending.
  if old.reviewed_by is not null and new.reviewed_by is null
     and new.review_status = old.review_status then
    select n.id into v_node_id
    from public.lineage_nodes n
    where n.project_id = new.project_id
      and n.ref_table = 'idea_analyses'
      and n.ref_id = new.id
    order by n.created_at asc
    limit 1;
    if v_node_id is not null then
      update public.lineage_nodes
         set approval_status = 'pending', approved_by = null, approved_at = null
       where id = v_node_id and origin = 'ai_suggestion';
      update public.lineage_edges
         set approval_status = 'pending', approved_by = null, approved_at = null
       where project_id = new.project_id
         and origin = 'ai_suggestion'
         and (source_node_id = v_node_id or target_node_id = v_node_id);
    end if;
    return new;
  end if;

  if new.review_status is distinct from old.review_status then
    if new.review_status = 'accepted' then
      v_status := 'approved';
    elsif new.review_status = 'rejected' then
      v_status := 'rejected';
    else
      v_status := 'pending';
    end if;
    v_uid := case when v_status = 'pending' then null else new.reviewed_by end;
    v_at := case when v_status = 'pending' then null else coalesce(new.reviewed_at, now()) end;

    select n.id into v_node_id
    from public.lineage_nodes n
    where n.project_id = new.project_id
      and n.ref_table = 'idea_analyses'
      and n.ref_id = new.id
    order by n.created_at asc
    limit 1;
    if v_node_id is not null then
      update public.lineage_nodes
         set approval_status = v_status, approved_by = v_uid, approved_at = v_at
       where id = v_node_id;
      update public.lineage_edges
         set approval_status = v_status, approved_by = v_uid, approved_at = v_at
       where project_id = new.project_id
         and origin = 'ai_suggestion'
         and (source_node_id = v_node_id or target_node_id = v_node_id);
    end if;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Read-only lineage and approval ledgers for authenticated (defence in depth)
-- ---------------------------------------------------------------------------
-- Lineage nodes/edges are written only by SECURITY DEFINER triggers/RPCs.
drop policy if exists "lineage_nodes_insert_editor" on public.lineage_nodes;
drop policy if exists "lineage_nodes_update_editor" on public.lineage_nodes;
drop policy if exists "lineage_nodes_delete_editor" on public.lineage_nodes;
drop policy if exists "lineage_edges_insert_editor" on public.lineage_edges;
drop policy if exists "lineage_edges_update_editor" on public.lineage_edges;
drop policy if exists "lineage_edges_delete_editor" on public.lineage_edges;

revoke all on table public.lineage_nodes from anon, public, authenticated;
grant select on table public.lineage_nodes to authenticated;
grant all on table public.lineage_nodes to service_role;

revoke all on table public.lineage_edges from anon, public, authenticated;
grant select on table public.lineage_edges to authenticated;
grant all on table public.lineage_edges to service_role;

-- Approval ledgers: append via SECURITY DEFINER RPC only, never by clients.
drop policy if exists "content_approvals_insert_editor" on public.content_approvals;
revoke all on table public.content_approvals from anon, public, authenticated;
grant select on table public.content_approvals to authenticated;
grant all on table public.content_approvals to service_role;

drop policy if exists "idea_analysis_reviews_insert_editor" on public.idea_analysis_reviews;
revoke all on table public.idea_analysis_reviews from anon, public, authenticated;
grant select on table public.idea_analysis_reviews to authenticated;
grant all on table public.idea_analysis_reviews to service_role;

-- ---------------------------------------------------------------------------
-- 10. Trigger function execute grants
-- ---------------------------------------------------------------------------
revoke all on function public.invalidate_content_approval_on_edit() from public, anon, authenticated;
revoke all on function public.revert_content_approval_lineage() from public, anon, authenticated;
revoke all on function public.protect_content_provenance() from public, anon, authenticated;
