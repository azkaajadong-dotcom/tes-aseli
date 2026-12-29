-- KARSAVENA — 0023: Phase 4D AI concept generation
--
-- Adds provenance for AI-generated concept alternatives and ties them into the
-- existing concepts + lineage architecture:
--   * concept_generation_runs: immutable record of one generation request
--     (pinned idea_version_id, prompt/model metadata, request_group_id, the
--     selected input sources and the full validated output).
--   * concepts.generation_run_id links each generated concept back to its run.
--   * persist_concept_generation(...) SECURITY DEFINER RPC inserts the run and
--     all generated concepts atomically (origin = 'ai_suggestion', status
--     'draft') after checking the caller may edit the project.
--   * A trigger records a CONCEPT lineage node (ai_suggestion, pending) with a
--     DERIVED_FROM edge to the pinned idea-version RAW_IDEA node, and removes
--     the derived node if the concept is later deleted.
--
-- Generated concepts are never auto-approved: origin is always 'ai_suggestion'
-- and approved_by / approved_at stay null until an explicit human decision.

-- ---------------------------------------------------------------------------
-- 1. Immutable generation-run ledger
-- ---------------------------------------------------------------------------
create table public.concept_generation_runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  idea_id uuid not null references public.ideas (id) on delete cascade,
  idea_version_id uuid not null references public.idea_versions (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  prompt_id text not null check (char_length(btrim(prompt_id)) between 1 and 120),
  prompt_version text not null check (char_length(btrim(prompt_version)) between 1 and 60),
  model_id text not null check (char_length(btrim(model_id)) between 1 and 200),
  request_group_id uuid,
  corrected boolean not null default false,
  validation_status text not null default 'schema_validated'
    check (validation_status = 'schema_validated'),
  input_sources jsonb not null default '{}'::jsonb,
  output jsonb not null,
  created_at timestamptz not null default now()
);

create index concept_generation_runs_idea_created_idx
  on public.concept_generation_runs (idea_id, created_at desc);
create index concept_generation_runs_project_idx
  on public.concept_generation_runs (project_id);
create index concept_generation_runs_version_idx
  on public.concept_generation_runs (idea_version_id);
create unique index concept_generation_runs_request_group_unique
  on public.concept_generation_runs (request_group_id)
  where request_group_id is not null;

alter table public.concepts
  add column if not exists generation_run_id uuid
    references public.concept_generation_runs (id) on delete set null;

create index if not exists concepts_generation_run_id_idx
  on public.concepts (generation_run_id);

alter table public.concept_generation_runs enable row level security;
alter table public.concept_generation_runs force row level security;

create policy "concept_generation_runs_select_member"
  on public.concept_generation_runs for select to authenticated
  using (private.is_project_member(project_id));

-- Writes go through the SECURITY DEFINER RPC below; authenticated gets read only.
revoke all on table public.concept_generation_runs from anon, public, authenticated;
grant select on table public.concept_generation_runs to authenticated;
grant all on table public.concept_generation_runs to service_role;

create function public.protect_concept_generation_run_mutation()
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
    raise exception 'concept generation runs are immutable and cannot be deleted';
  end if;

  -- Allow the FK cascade that nulls created_by when a user is deleted.
  if new.created_by is null and old.created_by is not null
     and new.id = old.id
     and new.project_id = old.project_id
     and new.idea_id = old.idea_id
     and new.idea_version_id = old.idea_version_id
     and new.prompt_id = old.prompt_id
     and new.prompt_version = old.prompt_version
     and new.model_id = old.model_id
     and new.request_group_id is not distinct from old.request_group_id
     and new.corrected = old.corrected
     and new.validation_status = old.validation_status
     and new.input_sources is not distinct from old.input_sources
     and new.output is not distinct from old.output
     and new.created_at = old.created_at then
    return new;
  end if;

  raise exception 'concept generation runs are immutable and cannot be modified';
end;
$$;

create trigger concept_generation_runs_protect
  before update or delete on public.concept_generation_runs
  for each row execute function public.protect_concept_generation_run_mutation();

-- ---------------------------------------------------------------------------
-- 2. Atomic persistence: run + generated concepts in one transaction
-- ---------------------------------------------------------------------------
create function public.persist_concept_generation(
  p_project_id uuid,
  p_idea_id uuid,
  p_idea_version_id uuid,
  p_prompt_id text,
  p_prompt_version text,
  p_model_id text,
  p_request_group_id uuid,
  p_corrected boolean,
  p_input_sources jsonb,
  p_output jsonb,
  p_concepts jsonb
)
returns table (run_id uuid, concept_ids uuid[])
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_idea_project uuid;
  v_version_idea uuid;
  v_run_id uuid;
  v_concept jsonb;
  v_id uuid;
  v_title text;
  v_description text;
  v_ids uuid[] := '{}';
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if not private.can_edit_project(p_project_id) then
    raise exception 'not authorized to generate concepts for this project';
  end if;

  select i.project_id into v_idea_project from public.ideas i where i.id = p_idea_id;
  if v_idea_project is null or v_idea_project <> p_project_id then
    raise exception 'idea is not available in this project';
  end if;

  select iv.idea_id into v_version_idea from public.idea_versions iv where iv.id = p_idea_version_id;
  if v_version_idea is null or v_version_idea <> p_idea_id then
    raise exception 'idea version does not belong to this idea';
  end if;

  if p_concepts is null or jsonb_typeof(p_concepts) <> 'array' or jsonb_array_length(p_concepts) < 1 then
    raise exception 'no concepts to persist';
  end if;
  if jsonb_array_length(p_concepts) > 10 then
    raise exception 'too many concepts to persist';
  end if;

  insert into public.concept_generation_runs
    (project_id, idea_id, idea_version_id, created_by, prompt_id, prompt_version,
     model_id, request_group_id, corrected, validation_status, input_sources, output)
  values
    (p_project_id, p_idea_id, p_idea_version_id, v_uid, p_prompt_id, p_prompt_version,
     p_model_id, p_request_group_id, coalesce(p_corrected, false), 'schema_validated',
     coalesce(p_input_sources, '{}'::jsonb), p_output)
  returning id into v_run_id;

  for v_concept in select * from jsonb_array_elements(p_concepts) loop
    v_title := btrim(coalesce(v_concept->>'title', ''));
    v_description := btrim(coalesce(v_concept->>'description', ''));
    if char_length(v_title) < 1 or char_length(v_title) > 200 then
      raise exception 'invalid concept title';
    end if;
    if char_length(v_description) < 1 or char_length(v_description) > 10000 then
      raise exception 'invalid concept description';
    end if;

    insert into public.concepts
      (project_id, idea_id, created_by, title, description, differences,
       benefits, limitations, next_steps, status, origin,
       generation_model, generation_prompt_version, generation_run_id)
    values
      (p_project_id, p_idea_id, v_uid, v_title, v_description,
       nullif(btrim(coalesce(v_concept->>'differences', '')), ''),
       nullif(btrim(coalesce(v_concept->>'benefits', '')), ''),
       nullif(btrim(coalesce(v_concept->>'limitations', '')), ''),
       nullif(btrim(coalesce(v_concept->>'nextSteps', '')), ''),
       'draft', 'ai_suggestion', p_model_id, p_prompt_version, v_run_id)
    returning id into v_id;

    v_ids := array_append(v_ids, v_id);
  end loop;

  return query select v_run_id, v_ids;
end;
$$;

revoke all on function public.persist_concept_generation(
  uuid, uuid, uuid, text, text, text, uuid, boolean, jsonb, jsonb, jsonb
) from public, anon;
grant execute on function public.persist_concept_generation(
  uuid, uuid, uuid, text, text, text, uuid, boolean, jsonb, jsonb, jsonb
) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Lineage: generated concept node derived from the pinned idea version
-- ---------------------------------------------------------------------------
create function public.record_concept_generation_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version_id uuid;
  v_version_number integer;
  v_version_author uuid;
  v_version_title text;
  v_version_node_id uuid;
  v_concept_node_id uuid;
begin
  if new.origin <> 'ai_suggestion' or new.generation_run_id is null then
    return new;
  end if;

  select r.idea_version_id into v_version_id
  from public.concept_generation_runs r where r.id = new.generation_run_id;
  if v_version_id is null then
    return new;
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('lineage:idea_version:' || v_version_id::text, 0)
  );

  select iv.title, iv.version_number, iv.created_by
    into v_version_title, v_version_number, v_version_author
  from public.idea_versions iv where iv.id = v_version_id;

  select n.id into v_version_node_id
  from public.lineage_nodes n
  where n.project_id = new.project_id
    and n.node_type = 'RAW_IDEA'
    and n.ref_table = 'idea_versions'
    and n.ref_id = v_version_id
  order by n.created_at asc
  limit 1;

  if v_version_node_id is null then
    insert into public.lineage_nodes
      (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
    values (
      new.project_id, 'RAW_IDEA',
      left('Idea version ' || coalesce(v_version_number::text, '?') || ': ' || coalesce(v_version_title, 'Untitled'), 300),
      'idea_versions', v_version_id, 'human',
      coalesce(v_version_author, new.created_by),
      jsonb_build_object('idea_id', new.idea_id, 'version_number', v_version_number)
    )
    returning id into v_version_node_id;
  end if;

  insert into public.lineage_nodes
    (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
  values (
    new.project_id, 'CONCEPT',
    left('AI concept: ' || new.title, 300),
    'concepts', new.id, 'ai_suggestion', new.created_by,
    jsonb_build_object(
      'idea_id', new.idea_id,
      'idea_version_id', v_version_id,
      'generation_run_id', new.generation_run_id,
      'model_id', new.generation_model,
      'prompt_version', new.generation_prompt_version
    )
  )
  returning id into v_concept_node_id;

  insert into public.lineage_edges
    (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
  values (
    new.project_id, v_concept_node_id, v_version_node_id, 'DERIVED_FROM',
    'ai_suggestion', new.created_by,
    jsonb_build_object('concept_id', new.id, 'generation_run_id', new.generation_run_id)
  );

  return new;
end;
$$;

create trigger concepts_record_generation_lineage
  after insert on public.concepts
  for each row execute function public.record_concept_generation_lineage();

-- When a concept is deleted (allowed only with no dependent history), its
-- derived lineage node (and edges, via FK cascade) is removed with it.
create function public.cleanup_concept_lineage_on_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.lineage_nodes
  where project_id = old.project_id
    and ref_table = 'concepts'
    and ref_id = old.id;
  return old;
end;
$$;

create trigger concepts_cleanup_lineage_on_delete
  after delete on public.concepts
  for each row execute function public.cleanup_concept_lineage_on_delete();

revoke all on function public.protect_concept_generation_run_mutation() from public, anon, authenticated;
revoke all on function public.record_concept_generation_lineage() from public, anon, authenticated;
revoke all on function public.cleanup_concept_lineage_on_delete() from public, anon, authenticated;
