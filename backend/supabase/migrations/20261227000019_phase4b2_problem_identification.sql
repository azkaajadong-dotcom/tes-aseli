-- KARSAVENA — 0019: Phase 4B.2 Problem Identification persistence
--
-- Audit findings addressed without touching historical migration 0018:
-- 1. idea_analyses.analysis_type was CHECK-constrained to 'idea_analysis' only.
--    The table is the immutable AI-analysis ledger (one row per analysis run),
--    so Problem Identification reuses it with analysis_type =
--    'problem_identification' instead of creating a duplicate table. Widening
--    the CHECK is backward compatible: every existing row already satisfies it.
-- 2. Added validation_status to record that a persisted output passed schema
--    validation in the service. Only 'schema_validated' is persisted — outputs
--    that fail validation are never stored.
-- 3. The immutability trigger now also guards validation_status; the lineage
--    trigger labels problem-identification nodes distinctly (still an
--    ANALYSIS node referencing idea_analyses in the same DERIVED_FROM chain).
-- 4. Added a composite index for type-filtered listing.

-- ---------------------------------------------------------------------------
-- 1. Allow the problem_identification analysis type + validation status
-- ---------------------------------------------------------------------------
alter table public.idea_analyses drop constraint if exists idea_analyses_analysis_type_check;
alter table public.idea_analyses
  add constraint idea_analyses_analysis_type_check
  check (analysis_type in ('idea_analysis', 'problem_identification'));

alter table public.idea_analyses
  add column if not exists validation_status text not null default 'schema_validated';

alter table public.idea_analyses
  add constraint idea_analyses_validation_status_check
  check (validation_status = 'schema_validated');

create index if not exists idea_analyses_idea_type_created_idx
  on public.idea_analyses (idea_id, analysis_type, created_at desc);

-- ---------------------------------------------------------------------------
-- 2. Immutability: also protect validation_status
-- ---------------------------------------------------------------------------
create or replace function public.protect_idea_analysis_mutation()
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
    raise exception 'idea analyses are immutable and cannot be deleted';
  end if;

  if new.id <> old.id
     or new.project_id <> old.project_id
     or new.idea_id <> old.idea_id
     or new.idea_version_id <> old.idea_version_id
     or new.analysis_type <> old.analysis_type
     or new.origin <> old.origin
     or new.output is distinct from old.output
     or new.prompt_id <> old.prompt_id
     or new.prompt_version <> old.prompt_version
     or new.model_id <> old.model_id
     or new.request_group_id is distinct from old.request_group_id
     or new.corrected <> old.corrected
     or new.validation_status <> old.validation_status
     or new.created_at <> old.created_at
     or (new.created_by is distinct from old.created_by and new.created_by is not null) then
    raise exception 'idea analyses are immutable; only review metadata may change';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Lineage: distinct label per analysis type; same traceability chain
--      idea version node (RAW_IDEA, ref idea_versions)
--          ^ DERIVED_FROM (ai_suggestion, pending)
--      analysis node (ANALYSIS, ref idea_analyses, ai_suggestion, pending)
-- ---------------------------------------------------------------------------
create or replace function public.record_idea_analysis_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version_node_id uuid;
  v_analysis_node_id uuid;
  v_title text;
  v_version_number integer;
  v_version_author uuid;
  v_label text;
begin
  -- Serialize per idea version so a single version never gets duplicate nodes.
  perform pg_advisory_xact_lock(
    hashtextextended('lineage:idea_version:' || new.idea_version_id::text, 0)
  );

  select iv.title, iv.version_number, iv.created_by
    into v_title, v_version_number, v_version_author
  from public.idea_versions iv where iv.id = new.idea_version_id;

  select n.id into v_version_node_id
  from public.lineage_nodes n
  where n.project_id = new.project_id
    and n.node_type = 'RAW_IDEA'
    and n.ref_table = 'idea_versions'
    and n.ref_id = new.idea_version_id
  order by n.created_at asc
  limit 1;

  if v_version_node_id is null then
    insert into public.lineage_nodes
      (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
    values (
      new.project_id, 'RAW_IDEA',
      left('Idea version ' || coalesce(v_version_number::text, '?') || ': ' || coalesce(v_title, 'Untitled'), 300),
      'idea_versions', new.idea_version_id, 'human',
      coalesce(v_version_author, new.created_by),
      jsonb_build_object('idea_id', new.idea_id, 'version_number', v_version_number)
    )
    returning id into v_version_node_id;
  end if;

  v_label := left(
    (case new.analysis_type
       when 'problem_identification' then 'AI problem identification of: '
       else 'AI analysis of: '
     end) || coalesce(v_title, 'Untitled'),
    300
  );

  insert into public.lineage_nodes
    (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
  values (
    new.project_id, 'ANALYSIS', v_label,
    'idea_analyses', new.id, 'ai_suggestion', new.created_by,
    jsonb_build_object(
      'idea_id', new.idea_id,
      'idea_version_id', new.idea_version_id,
      'version_number', v_version_number,
      'analysis_type', new.analysis_type,
      'prompt_id', new.prompt_id,
      'prompt_version', new.prompt_version,
      'model_id', new.model_id,
      'request_group_id', new.request_group_id,
      'validation_status', new.validation_status
    )
  )
  returning id into v_analysis_node_id;

  insert into public.lineage_edges
    (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
  values (
    new.project_id, v_analysis_node_id, v_version_node_id, 'DERIVED_FROM',
    'ai_suggestion', new.created_by,
    jsonb_build_object('idea_analysis_id', new.id, 'analysis_type', new.analysis_type)
  );

  return new;
end;
$$;

revoke all on function public.protect_idea_analysis_mutation() from public, anon, authenticated;
revoke all on function public.record_idea_analysis_lineage() from public, anon, authenticated;
