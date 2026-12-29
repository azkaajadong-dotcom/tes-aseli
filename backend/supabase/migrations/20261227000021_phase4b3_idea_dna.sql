-- KARSAVENA — 0021: Phase 4B.3 Idea DNA analysis type
--
-- The shared immutable `idea_analyses` ledger (0018) already supports multiple
-- analysis types via its CHECK constraint (widened in 0019). Idea DNA reuses
-- the same ledger, RLS, immutability trigger and lineage chain — only the
-- allowed analysis_type values and the lineage label need extending.

alter table public.idea_analyses drop constraint if exists idea_analyses_analysis_type_check;
alter table public.idea_analyses
  add constraint idea_analyses_analysis_type_check
  check (analysis_type in ('idea_analysis', 'problem_identification', 'idea_dna'));

-- Lineage trigger: distinct label for idea_dna nodes; the rest of the
-- traceability chain (RAW_IDEA version node <- DERIVED_FROM <- ANALYSIS node)
-- is unchanged.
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
       when 'idea_dna' then 'AI idea DNA of: '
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

revoke all on function public.record_idea_analysis_lineage() from public, anon, authenticated;
