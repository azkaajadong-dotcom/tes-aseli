-- KARSAVENA — 0032: creative lineage completeness
--
-- The lineage graph had gaps: human-created concepts produced no CONCEPT node
-- (only AI-generated ones did), decisions produced no DECISION nodes, and
-- idea versions got a RAW_IDEA node only lazily when an analysis/concept was
-- recorded. This migration makes the graph complete and eager:
--
-- 1. idea_versions AFTER INSERT -> RAW_IDEA lineage node (human, approved),
--    for v1 (idea creation) and every later content version. Removal on
--    version delete (idea cascade) cleans the node up.
-- 2. concepts AFTER INSERT -> CONCEPT lineage node for every concept not
--    already recorded by the concept-generation trigger (human concepts and
--    AI concepts without a generation run), plus a DERIVED_FROM edge to its
--    parent concept node when parent_concept_id is set, otherwise to the
--    idea's current version RAW_IDEA node. Generated concepts keep exactly
--    one node (the generation trigger runs first and creates its own edge to
--    the pinned version).
-- 3. decisions AFTER INSERT -> DECISION lineage node (human, approved, actor
--    = decided_by) with a DERIVED_FROM edge to the concept node when the
--    decision is attached to a concept. Project-level decisions get a node
--    with no edge.
-- 4. Deletion cleanup: RAW_IDEA nodes are removed when their idea_version is
--    deleted (idea cascade); DECISION nodes when the decision is removed
--    (project cascade). CONCEPT nodes are already cleaned up by
--    concepts_cleanup_lineage_on_delete.
--
-- No existing node/edge is rewritten; the triggers are idempotent (existence
-- checks + per-version advisory lock) so an already-present node is never
-- duplicated.

-- ---------------------------------------------------------------------------
-- 1. Idea versions: eager RAW_IDEA node
-- ---------------------------------------------------------------------------
create function public.record_idea_version_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
  v_node_id uuid;
begin
  select i.project_id into v_project from public.ideas i where i.id = new.idea_id;
  if v_project is null then
    return new; -- idea is being cascaded away
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('lineage:idea_version:' || new.id::text, 0)
  );

  select n.id into v_node_id
  from public.lineage_nodes n
  where n.project_id = v_project
    and n.node_type = 'RAW_IDEA'
    and n.ref_table = 'idea_versions'
    and n.ref_id = new.id
  order by n.created_at asc
  limit 1;

  if v_node_id is null then
    insert into public.lineage_nodes
      (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
    values (
      v_project, 'RAW_IDEA',
      left('Idea version ' || new.version_number::text || ': ' || coalesce(new.title, 'Untitled'), 300),
      'idea_versions', new.id, 'human', new.created_by,
      jsonb_build_object('idea_id', new.idea_id, 'version_number', new.version_number)
    );
  end if;

  return new;
end;
$$;

create trigger idea_versions_record_lineage
  after insert on public.idea_versions
  for each row execute function public.record_idea_version_lineage();

create function public.cleanup_idea_version_lineage_on_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Runs whenever an idea_version row is deleted (idea deletion cascade or
  -- project cascade). Delete by ref_id only: the parent idea row may already
  -- be gone in the same statement, so it cannot be used to resolve project.
  delete from public.lineage_nodes
  where ref_table = 'idea_versions'
    and ref_id = old.id;
  return old;
end;
$$;

create trigger idea_versions_cleanup_lineage_on_delete
  after delete on public.idea_versions
  for each row execute function public.cleanup_idea_version_lineage_on_delete();

-- ---------------------------------------------------------------------------
-- 2. Concepts: CONCEPT node + DERIVED_FROM edge (human or non-run concepts)
-- ---------------------------------------------------------------------------
create function public.record_concept_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_node_id uuid;
  v_parent_node_id uuid;
  v_source_node_id uuid;
  v_identity public.lineage_origin;
  v_label text;
  v_metadata jsonb;
begin
  -- Generated concepts (with a run) are recorded by
  -- record_concept_generation_lineage with an edge to the pinned version.
  if new.generation_run_id is not null then
    return new;
  end if;

  -- Guard against cascades/removed rows.
  if not exists (select 1 from public.projects p where p.id = new.project_id)
     or not exists (select 1 from public.concepts c where c.id = new.id) then
    return new;
  end if;

  v_identity := case when new.origin = 'ai_suggestion' then 'ai_suggestion' else 'human' end;
  v_label := left(
    (case when new.origin = 'ai_suggestion' then 'AI concept: ' else 'Concept: ' end) || new.title,
    300
  );
  v_metadata := jsonb_build_object(
    'idea_id', new.idea_id,
    'origin', new.origin,
    'status', new.status,
    'parent_concept_id', new.parent_concept_id
  );

  select n.id into v_node_id
  from public.lineage_nodes n
  where n.project_id = new.project_id
    and n.node_type = 'CONCEPT'
    and n.ref_table = 'concepts'
    and n.ref_id = new.id
  order by n.created_at asc
  limit 1;

  if v_node_id is null then
    insert into public.lineage_nodes
      (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
    values (
      new.project_id, 'CONCEPT', v_label, 'concepts', new.id,
      new.origin, coalesce(new.created_by, new.approved_by), v_metadata
    )
    returning id into v_node_id;
  end if;

  -- Source: parent concept when this is a branch child, else the idea's
  -- current version RAW_IDEA node. (Was a lineage node already created for
  -- this concept by another trigger with an edge? Then keep it untouched.)
  if exists (
    select 1 from public.lineage_edges e
    where e.source_node_id = v_node_id and e.edge_type = 'DERIVED_FROM'
  ) then
    return new;
  end if;

  if new.parent_concept_id is not null then
    select n.id into v_parent_node_id
    from public.lineage_nodes n
    where n.project_id = new.project_id
      and n.node_type = 'CONCEPT'
      and n.ref_table = 'concepts'
      and n.ref_id = new.parent_concept_id
    order by n.created_at asc
    limit 1;
    v_source_node_id := v_parent_node_id;
  end if;

  if v_source_node_id is null and new.idea_id is not null then
    select n.id into v_source_node_id
    from public.idea_versions iv
    join public.lineage_nodes n
      on n.project_id = new.project_id
     and n.node_type = 'RAW_IDEA'
     and n.ref_table = 'idea_versions'
     and n.ref_id = iv.id
    where iv.idea_id = new.idea_id
    order by iv.version_number desc
    limit 1;
  end if;

  if v_source_node_id is not null then
    insert into public.lineage_edges
      (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
    values (
      new.project_id, v_node_id, v_source_node_id, 'DERIVED_FROM', v_identity,
      coalesce(new.created_by, new.approved_by),
      jsonb_build_object('concept_id', new.id)
    )
    on conflict (source_node_id, target_node_id, edge_type) do nothing;
  end if;

  return new;
end;
$$;

create trigger concepts_record_lineage
  after insert on public.concepts
  for each row execute function public.record_concept_lineage();

-- ---------------------------------------------------------------------------
-- 3. Decisions: DECISION node + DERIVED_FROM edge to the concept node
-- ---------------------------------------------------------------------------
create function public.record_decision_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_node_id uuid;
  v_concept_node_id uuid;
begin
  if not exists (select 1 from public.projects p where p.id = new.project_id)
     or not exists (select 1 from public.decisions d where d.id = new.id) then
    return new;
  end if;

  select n.id into v_node_id
  from public.lineage_nodes n
  where n.project_id = new.project_id
    and n.node_type = 'DECISION'
    and n.ref_table = 'decisions'
    and n.ref_id = new.id
  order by n.created_at asc
  limit 1;

  if v_node_id is null then
    insert into public.lineage_nodes
      (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
    values (
      new.project_id, 'DECISION',
      left('Decision: ' || coalesce(new.title, 'Untitled'), 300),
      'decisions', new.id, 'human', new.decided_by,
      jsonb_build_object('concept_id', new.concept_id, 'outcome', new.outcome)
    )
    returning id into v_node_id;
  end if;

  if new.concept_id is not null then
    v_concept_node_id := public.ensure_concept_lineage_node(new.project_id, new.concept_id);
    if v_concept_node_id is not null then
      insert into public.lineage_edges
        (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
      values (
        new.project_id, v_node_id, v_concept_node_id, 'DERIVED_FROM', 'human',
        new.decided_by, jsonb_build_object('decision_id', new.id)
      )
      on conflict (source_node_id, target_node_id, edge_type) do nothing;
    end if;
  end if;

  return new;
end;
$$;

create trigger decisions_record_lineage
  after insert on public.decisions
  for each row execute function public.record_decision_lineage();

create function public.cleanup_decision_lineage_on_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.projects p where p.id = old.project_id) then
    return old; -- project cascade removes the nodes
  end if;
  delete from public.lineage_nodes
  where project_id = old.project_id
    and ref_table = 'decisions'
    and ref_id = old.id;
  return old;
end;
$$;

create trigger decisions_cleanup_lineage_on_delete
  after delete on public.decisions
  for each row execute function public.cleanup_decision_lineage_on_delete();

-- ---------------------------------------------------------------------------
-- 4. Trigger function execute grants
-- ---------------------------------------------------------------------------
revoke all on function public.record_idea_version_lineage() from public, anon, authenticated;
revoke all on function public.cleanup_idea_version_lineage_on_delete() from public, anon, authenticated;
revoke all on function public.record_concept_lineage() from public, anon, authenticated;
revoke all on function public.record_decision_lineage() from public, anon, authenticated;
revoke all on function public.cleanup_decision_lineage_on_delete() from public, anon, authenticated;
