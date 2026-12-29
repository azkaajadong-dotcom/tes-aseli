-- KARSAVENA — 0035: Phase R2 follow-up — lineage relations completeness
--
-- The R2 lineage graph recorded nodes but three real relationships were not
-- represented as edges (verified with rollback-safe probes):
--
-- 1. Idea version succession: creating version N produced a RAW_IDEA node but
--    no link to version N-1. Now a DERIVED_FROM edge (vN node -> v(N-1) node,
--    human) is recorded; the version history becomes navigable in the graph.
-- 2. Concept branches between existing concepts: a concept_branches row is an
--    actual recorded relationship but produced no lineage edge. Each branch
--    now records an INSPIRED_BY edge (child/target concept node -> source
--    concept node, human, actor = branch creator, metadata branch_id). If the
--    branch row is deleted through the API, its edge is removed (the
--    relationship no longer exists); the concepts themselves are untouched.
-- 3. Concept selection: a concept_selections row is a human decision but had
--    no edge. Each selection records a SELECTED_AS edge (selected concept
--    node -> the idea version RAW_IDEA node current at selection time, human,
--    actor = selected_by, metadata selection_id/reason). Existing selections
--    are append-only; edges cascade with their nodes.
--
-- All triggers are idempotent (existence checks) and only create edges that
-- correspond to rows actually stored in the database — nothing is inferred.

-- ---------------------------------------------------------------------------
-- 1. Idea version succession edge
-- ---------------------------------------------------------------------------
create or replace function public.record_idea_version_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
  v_node_id uuid;
  v_prev_node_id uuid;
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
    )
    returning id into v_node_id;
  end if;

  -- Succession: version N was derived from version N-1 (same idea).
  if new.version_number > 1 then
    select n.id into v_prev_node_id
    from public.idea_versions iv
    join public.lineage_nodes n
      on n.project_id = v_project
     and n.node_type = 'RAW_IDEA'
     and n.ref_table = 'idea_versions'
     and n.ref_id = iv.id
    where iv.idea_id = new.idea_id
      and iv.version_number = new.version_number - 1
    order by n.created_at asc
    limit 1;

    if v_prev_node_id is not null and v_prev_node_id <> v_node_id then
      insert into public.lineage_edges
        (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
      values (
        v_project, v_node_id, v_prev_node_id, 'DERIVED_FROM', 'human', new.created_by,
        jsonb_build_object('idea_id', new.idea_id, 'from_version', new.version_number,
                           'to_version', new.version_number - 1)
      )
      on conflict (source_node_id, target_node_id, edge_type) do nothing;
    end if;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Concept branch edge (INSPIRED_BY)
-- ---------------------------------------------------------------------------
create function public.record_concept_branch_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source_node_id uuid;
  v_target_node_id uuid;
begin
  if not exists (select 1 from public.projects p where p.id = new.project_id)
     or not exists (select 1 from public.concept_branches cb where cb.id = new.id) then
    return new; -- cascaded away
  end if;

  -- Reuse existing nodes; ensure_concept_lineage_node is idempotent.
  v_source_node_id := public.ensure_concept_lineage_node(new.project_id, new.source_concept_id);
  v_target_node_id := public.ensure_concept_lineage_node(new.project_id, new.target_concept_id);
  if v_source_node_id is null or v_target_node_id is null then
    return new;
  end if;

  -- child/target concept INSPIRED_BY source/parent concept.
  insert into public.lineage_edges
    (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
  values (
    new.project_id, v_target_node_id, v_source_node_id, 'INSPIRED_BY', 'human', new.created_by,
    jsonb_build_object('branch_id', new.id, 'source_concept_id', new.source_concept_id,
                       'target_concept_id', new.target_concept_id)
  )
  on conflict (source_node_id, target_node_id, edge_type) do nothing;

  return new;
end;
$$;

create trigger concept_branches_record_lineage
  after insert on public.concept_branches
  for each row execute function public.record_concept_branch_lineage();

create function public.cleanup_concept_branch_lineage_on_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.projects p where p.id = old.project_id) then
    return old; -- project cascade; nodes/edges disappear with the project
  end if;
  delete from public.lineage_edges
  where project_id = old.project_id
    and edge_type = 'INSPIRED_BY'
    and metadata->>'branch_id' = old.id::text;
  return old;
end;
$$;

create trigger concept_branches_cleanup_lineage_on_delete
  after delete on public.concept_branches
  for each row execute function public.cleanup_concept_branch_lineage_on_delete();

-- ---------------------------------------------------------------------------
-- 3. Concept selection edge (SELECTED_AS)
-- ---------------------------------------------------------------------------
create function public.record_concept_selection_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_concept_node_id uuid;
  v_version_id uuid;
  v_version_node_id uuid;
begin
  if not exists (select 1 from public.projects p where p.id = new.project_id)
     or not exists (select 1 from public.concept_selections s where s.id = new.id) then
    return new; -- cascaded away
  end if;

  v_concept_node_id := public.ensure_concept_lineage_node(new.project_id, new.concept_id);
  if v_concept_node_id is null then
    return new;
  end if;

  -- Target: the idea version that was current when the selection was made
  -- (the graph is a history; the selection row itself pins idea_id).
  select iv.id into v_version_id
  from public.ideas i
  join public.idea_versions iv
    on iv.idea_id = i.id and iv.version_number = i.current_version
  where i.id = new.idea_id
  limit 1;

  if v_version_id is null then
    select iv.id into v_version_id
    from public.idea_versions iv
    where iv.idea_id = new.idea_id
    order by iv.version_number desc
    limit 1;
  end if;
  if v_version_id is null then
    return new;
  end if;

  v_version_node_id := public.ensure_idea_version_lineage_node(new.project_id, v_version_id);
  if v_version_node_id is null then
    return new;
  end if;

  insert into public.lineage_edges
    (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
  values (
    new.project_id, v_concept_node_id, v_version_node_id, 'SELECTED_AS', 'human', new.selected_by,
    jsonb_build_object('selection_id', new.id, 'idea_id', new.idea_id,
                       'concept_id', new.concept_id, 'reason', new.reason)
  )
  on conflict (source_node_id, target_node_id, edge_type) do nothing;

  return new;
end;
$$;

create trigger concept_selections_record_lineage
  after insert on public.concept_selections
  for each row execute function public.record_concept_selection_lineage();

-- ---------------------------------------------------------------------------
-- 4. Trigger function execute grants
-- ---------------------------------------------------------------------------
revoke all on function public.record_concept_branch_lineage() from public, anon, authenticated;
revoke all on function public.cleanup_concept_branch_lineage_on_delete() from public, anon, authenticated;
revoke all on function public.record_concept_selection_lineage() from public, anon, authenticated;
