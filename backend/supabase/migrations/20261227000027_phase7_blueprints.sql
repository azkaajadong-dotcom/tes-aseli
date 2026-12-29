-- KARSAVENA — 0027: Phase 7 innovation blueprint
--
-- Completes the innovation blueprint generator on top of the existing
-- `blueprints` table (0008):
--
-- 1. blueprints additions:
--    - source_blueprint_id: previous version a regeneration was based on
--      (history chain; never overwrites the earlier version).
--    - idea_id / concept_id: the primary idea/concept the blueprint describes.
--    - request_group_id + corrected: AI request provenance (when the AI
--      narrative step ran).
--    - snapshot_hash: deterministic hash of the assembled project snapshot so
--      identical source state is detectable.
--    Blueprints are historical versions: `blueprints_project_version_key`
--    already makes (project_id, version) unique. A trigger assigns the next
--    version, enforces that the recorded content sources belong to the same
--    project, and keeps the content immutable once a later version exists.
-- 2. blueprint_generation(job) columns are not needed: generation is
--    synchronous (deterministic snapshot from actual project records, with an
--    optional AI narrative step through the centralized AI service).
-- 3. `blueprints` RLS stays member-select / editor-write (0010). Grants are
--    unchanged by 0020's baseline (select/insert/update/delete for
--    authenticated, no TRUNCATE/REFERENCES/TRIGGER).
-- 4. Lineage: a BLUEPRINT-like OUTCOME node is NOT invented. Blueprints are
--    represented in the lineage graph as OUTCOME nodes (ref blueprints) linked
--    from the selected concept / pinned idea version with a DERIVED_FROM edge
--    when generation_type = 'ai' (ai_suggestion/pending), and human/approved
--    when generated manually.
--
-- The blueprint content is always assembled server-side from actual stored
-- records and never presents missing information as established fact: every
-- section carries its source ids / counts and explicit "missing" markers.

-- ---------------------------------------------------------------------------
-- 1. Blueprint columns
-- ---------------------------------------------------------------------------
alter table public.blueprints
  add column if not exists source_blueprint_id uuid
    references public.blueprints (id) on delete set null,
  add column if not exists idea_id uuid references public.ideas (id) on delete set null,
  add column if not exists concept_id uuid references public.concepts (id) on delete set null,
  add column if not exists request_group_id uuid,
  add column if not exists corrected boolean not null default false,
  add column if not exists snapshot_hash text
    check (snapshot_hash is null or char_length(snapshot_hash) between 16 and 128);

create index if not exists blueprints_idea_id_idx on public.blueprints (idea_id);
create index if not exists blueprints_concept_id_idx on public.blueprints (concept_id);
create index if not exists blueprints_source_blueprint_id_idx on public.blueprints (source_blueprint_id);
create index if not exists blueprints_request_group_idx on public.blueprints (request_group_id);

-- New AI blueprint runs are unique per request group (defence in depth with
-- idempotency: a request group never produces two blueprint rows).
create unique index if not exists blueprints_request_group_unique
  on public.blueprints (request_group_id)
  where request_group_id is not null;

-- ---------------------------------------------------------------------------
-- 2. Validation + history integrity
-- ---------------------------------------------------------------------------
-- Blueprint content is an immutable historical snapshot once written: edits
-- are limited to nothing (history is append-only; regeneration creates a new
-- version). The trigger still allows FK cascades that null created_by /
-- idea_id / concept_id / source_blueprint_id.
create function public.protect_blueprint_mutation()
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
    raise exception 'blueprints are historical versions and cannot be deleted; regenerate a new version instead';
  end if;

  if new.content is distinct from old.content
     or new.title <> old.title
     or new.version <> old.version
     or new.project_id <> old.project_id
     or new.generation_type <> old.generation_type
     or new.generation_model is distinct from old.generation_model
     or new.generation_prompt_version is distinct from old.generation_prompt_version
     or new.source_generated_at <> old.source_generated_at
     or new.snapshot_hash is distinct from old.snapshot_hash
     or new.request_group_id is distinct from old.request_group_id
     or new.corrected <> old.corrected
     or (new.created_by is distinct from old.created_by and new.created_by is not null)
     or (new.idea_id is distinct from old.idea_id and new.idea_id is not null)
     or (new.concept_id is distinct from old.concept_id and new.concept_id is not null)
     or (new.source_blueprint_id is distinct from old.source_blueprint_id
         and new.source_blueprint_id is not null) then
    raise exception 'blueprints are immutable historical versions';
  end if;

  return new;
end;
$$;

create trigger blueprints_protect_mutation
  before update or delete on public.blueprints
  for each row execute function public.protect_blueprint_mutation();

-- Validate links and assign the next version atomically on insert.
create function public.validate_blueprint()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
  v_next integer;
begin
  if new.concept_id is not null then
    select c.project_id into v_project from public.concepts c where c.id = new.concept_id;
    if v_project is null or v_project <> new.project_id then
      raise exception 'blueprint concept is not available in this project';
    end if;
  end if;

  if new.idea_id is not null then
    select i.project_id into v_project from public.ideas i where i.id = new.idea_id;
    if v_project is null or v_project <> new.project_id then
      raise exception 'blueprint idea is not available in this project';
    end if;
  end if;

  if new.source_blueprint_id is not null then
    select b.project_id into v_project from public.blueprints b where b.id = new.source_blueprint_id;
    if v_project is null or v_project <> new.project_id then
      raise exception 'blueprint source version is not available in this project';
    end if;
  end if;

  if new.generation_type = 'ai' and new.generation_model is null then
    raise exception 'AI blueprints require a generation model';
  end if;

  if new.created_by is not null
     and (select auth.uid()) is not null
     and new.created_by <> (select auth.uid()) then
    raise exception 'blueprint author must match the authenticated user';
  end if;

  -- Serialize version assignment per project; versions are always assigned
  -- server-side (the column default is ignored) so history can never fork or
  -- be overwritten.
  perform pg_advisory_xact_lock(
    hashtextextended('blueprints:project:' || new.project_id::text, 0)
  );
  select coalesce(max(b.version), 0) + 1 into v_next
  from public.blueprints b where b.project_id = new.project_id;
  new.version := v_next;

  new.source_generated_at := coalesce(new.source_generated_at, now());
  return new;
end;
$$;

create trigger blueprints_validate
  before insert on public.blueprints
  for each row execute function public.validate_blueprint();

-- ---------------------------------------------------------------------------
-- 3. Lineage: OUTCOME nodes for blueprints, derived from concept or version
-- ---------------------------------------------------------------------------
create function public.record_blueprint_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_node_id uuid;
  v_origin public.lineage_origin;
  v_source_node uuid;
  v_concept_node uuid;
  v_version_node uuid;
  v_idea_version uuid;
  v_label text;
  v_metadata jsonb;
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.projects p where p.id = old.project_id) then
      return old; -- project cascade
    end if;
    delete from public.lineage_nodes
    where project_id = old.project_id
      and ref_table = 'blueprints'
      and ref_id = old.id;
    return old;
  end if;

  -- The trigger is INSERT-only, but guard against rows removed by a cascade
  -- in the same statement all the same.
  if not exists (select 1 from public.projects p where p.id = new.project_id)
     or not exists (select 1 from public.blueprints b where b.id = new.id) then
    return new;
  end if;

  v_origin := case when new.generation_type = 'ai' then 'ai_suggestion'::public.lineage_origin
                   else 'human'::public.lineage_origin end;
  v_label := left('Blueprint v' || new.version::text || ': ' || new.title, 300);
  v_metadata := jsonb_build_object(
    'version', new.version,
    'generation_type', new.generation_type,
    'source_blueprint_id', new.source_blueprint_id,
    'idea_id', new.idea_id,
    'concept_id', new.concept_id,
    'snapshot_hash', new.snapshot_hash,
    'source_generated_at', new.source_generated_at
  );

  select n.id into v_node_id
  from public.lineage_nodes n
  where n.project_id = new.project_id
    and n.ref_table = 'blueprints'
    and n.ref_id = new.id
  order by n.created_at asc
  limit 1;

  if v_node_id is null then
    insert into public.lineage_nodes
      (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
    values (
      new.project_id, 'OUTCOME', v_label, 'blueprints', new.id,
      v_origin, new.created_by, v_metadata
    )
    returning id into v_node_id;
  else
    update public.lineage_nodes set label = v_label, metadata = v_metadata where id = v_node_id;
  end if;

  v_source_node := null;
  if new.concept_id is not null then
    v_concept_node := public.ensure_concept_lineage_node(new.project_id, new.concept_id);
    v_source_node := v_concept_node;
  elsif new.idea_id is not null then
    select iv.id into v_idea_version
    from public.idea_versions iv
    where iv.idea_id = new.idea_id
    order by iv.version_number desc
    limit 1;
    if v_idea_version is not null then
      v_version_node := public.ensure_idea_version_lineage_node(new.project_id, v_idea_version);
      v_source_node := v_version_node;
    end if;
  end if;

  if v_source_node is not null then
    insert into public.lineage_edges
      (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
    values (
      new.project_id, v_node_id, v_source_node, 'DERIVED_FROM', v_origin,
      new.created_by, jsonb_build_object('blueprint_id', new.id, 'version', new.version)
    )
    on conflict (source_node_id, target_node_id, edge_type) do nothing;
  end if;

  return new;
end;
$$;

create trigger blueprints_record_lineage
  after insert on public.blueprints
  for each row execute function public.record_blueprint_lineage();

create trigger blueprints_cleanup_lineage_on_delete
  after delete on public.blueprints
  for each row execute function public.record_blueprint_lineage();

revoke all on function public.protect_blueprint_mutation() from public, anon, authenticated;
revoke all on function public.validate_blueprint() from public, anon, authenticated;
revoke all on function public.record_blueprint_lineage() from public, anon, authenticated;
