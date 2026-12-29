-- KARSAVENA — 0018: Phase 4B.1 concept/idea analysis persistence + lineage
--
-- Audit findings addressed:
-- 1. The ideas table only has a single mutable `analysis`/`analysis_model`/
--    `analysis_prompt_version`/`analysis_generated_at` slot. It cannot store
--    immutable analysis runs or keep previous analyses after an idea changes.
--    New immutable `idea_analyses` table (one row per analysis run), keyed to
--    the exact `idea_version_id` it analysed; the legacy `ideas.analysis*`
--    columns are left untouched and unused by the new flow.
-- 2. The lineage graph had no node type that can faithfully represent an AI
--    analysis artifact (EVALUATION is for evaluations, not analyses). Add the
--    `ANALYSIS` node type, allow `idea_analyses` as a lineage ref table, and
--    record the traceability chain atomically on analysis insert:
--        idea_version (RAW_IDEA node)  <-- DERIVED_FROM --  analysis (ANALYSIS node)
--    Both the analysis node and the DERIVED_FROM edge are marked
--    origin = 'ai_suggestion' with approval_status = 'pending' (human review
--    comes later; nothing is auto-approved).
-- 3. Idea hard-deletion protection now also considers idea analyses as
--    dependent history (archive-first).

-- ---------------------------------------------------------------------------
-- 1. Lineage vocabulary: ANALYSIS node type + idea_analyses ref table
-- ---------------------------------------------------------------------------
alter type public.lineage_node_type add value if not exists 'ANALYSIS';

alter table public.lineage_nodes drop constraint lineage_nodes_ref_table_check;
alter table public.lineage_nodes add constraint lineage_nodes_ref_table_check check (ref_table in (
  'ideas', 'idea_versions', 'references', 'extracted_elements', 'concepts',
  'decisions', 'evaluations', 'evidence_records', 'blueprints', 'idea_analyses'
));

create or replace function public.validate_lineage_node_ref()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_project_id uuid;
begin
  if new.ref_id is null then
    return new;
  end if;

  case new.ref_table
    when 'ideas' then
      select project_id into row_project_id from public.ideas where id = new.ref_id;
    when 'idea_versions' then
      select i.project_id into row_project_id
      from public.idea_versions iv
      join public.ideas i on i.id = iv.idea_id
      where iv.id = new.ref_id;
    when 'references' then
      select project_id into row_project_id from public.references where id = new.ref_id;
    when 'extracted_elements' then
      select project_id into row_project_id from public.extracted_elements where id = new.ref_id;
    when 'concepts' then
      select project_id into row_project_id from public.concepts where id = new.ref_id;
    when 'decisions' then
      select project_id into row_project_id from public.decisions where id = new.ref_id;
    when 'evaluations' then
      select project_id into row_project_id from public.evaluations where id = new.ref_id;
    when 'evidence_records' then
      select project_id into row_project_id from public.evidence_records where id = new.ref_id;
    when 'blueprints' then
      select project_id into row_project_id from public.blueprints where id = new.ref_id;
    when 'idea_analyses' then
      select project_id into row_project_id from public.idea_analyses where id = new.ref_id;
    else
      raise exception 'unsupported lineage node ref_table %', new.ref_table;
  end case;

  -- Single error message for "missing" and "other project" so the trigger
  -- cannot be used to probe for the existence of rows in other projects.
  if row_project_id is null or row_project_id <> new.project_id then
    raise exception 'lineage_nodes ref record is not available in this project';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Immutable AI analysis runs
-- ---------------------------------------------------------------------------
create table public.idea_analyses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  idea_id uuid not null references public.ideas (id) on delete cascade,
  -- The exact immutable snapshot that was analysed.
  idea_version_id uuid not null references public.idea_versions (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  analysis_type text not null default 'idea_analysis'
    check (analysis_type = 'idea_analysis'),
  -- Always an AI-generated suggestion; never a verified fact or approval.
  origin public.lineage_origin not null default 'ai_suggestion'
    check (origin = 'ai_suggestion'),
  output jsonb not null,
  prompt_id text not null check (char_length(btrim(prompt_id)) between 1 and 120),
  prompt_version text not null check (char_length(btrim(prompt_version)) between 1 and 60),
  model_id text not null check (char_length(btrim(model_id)) between 1 and 200),
  request_group_id uuid,
  corrected boolean not null default false,
  -- Human review is a later workflow; every new analysis starts unreviewed.
  review_status text not null default 'unreviewed'
    check (review_status in ('unreviewed', 'accepted', 'rejected', 'revised')),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index idea_analyses_idea_created_idx
  on public.idea_analyses (idea_id, created_at desc);
create index idea_analyses_project_idx
  on public.idea_analyses (project_id);
create index idea_analyses_version_idx
  on public.idea_analyses (idea_version_id);
create index idea_analyses_request_group_idx
  on public.idea_analyses (request_group_id);
-- One persisted analysis per logical AI request group (defence in depth
-- alongside idempotency: a request group can never produce two analyses).
create unique index idea_analyses_request_group_unique
  on public.idea_analyses (request_group_id)
  where request_group_id is not null;

alter table public.idea_analyses enable row level security;
alter table public.idea_analyses force row level security;

create policy "idea_analyses_select_member"
  on public.idea_analyses for select to authenticated
  using (private.is_project_member(project_id));

create policy "idea_analyses_insert_editor"
  on public.idea_analyses for insert to authenticated
  with check (
    private.can_edit_project(project_id)
    and created_by = (select auth.uid())
  );

-- No update/delete policies: analysis runs are immutable for authenticated
-- users. Review metadata updates arrive with the human review workflow.
revoke all on table public.idea_analyses from anon, public;
grant select, insert on table public.idea_analyses to authenticated;
grant all on table public.idea_analyses to service_role;

-- Validate same-project / same-idea links and the acting user on insert.
create function public.validate_idea_analysis()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_idea_project uuid;
  v_version_idea uuid;
begin
  select i.project_id into v_idea_project from public.ideas i where i.id = new.idea_id;
  if v_idea_project is null or v_idea_project <> new.project_id then
    raise exception 'idea analysis idea is not available in this project';
  end if;

  select iv.idea_id into v_version_idea
  from public.idea_versions iv where iv.id = new.idea_version_id;
  if v_version_idea is null or v_version_idea <> new.idea_id then
    raise exception 'idea analysis version does not belong to this idea';
  end if;

  if new.created_by is null then
    raise exception 'idea analysis actor is required';
  end if;
  if (select auth.uid()) is not null and new.created_by <> (select auth.uid()) then
    raise exception 'idea analysis actor must match the authenticated user';
  end if;

  return new;
end;
$$;

create trigger idea_analyses_validate
  before insert on public.idea_analyses
  for each row execute function public.validate_idea_analysis();

-- Analysis runs are immutable: output/provenance/identity fields can never be
-- changed. Only review metadata may be updated (future human-review workflow),
-- and FK cascades that null created_by / reviewed_by are allowed.
create function public.protect_idea_analysis_mutation()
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
     or new.created_at <> old.created_at
     or (new.created_by is distinct from old.created_by and new.created_by is not null) then
    raise exception 'idea analyses are immutable; only review metadata may change';
  end if;

  return new;
end;
$$;

create trigger idea_analyses_protect_mutation
  before update or delete on public.idea_analyses
  for each row execute function public.protect_idea_analysis_mutation();

-- ---------------------------------------------------------------------------
-- 3. Traceable creative evolution: record the analysis in the lineage graph
--    atomically with its persistence.
--      idea version node (RAW_IDEA, ref idea_versions)
--          ^ DERIVED_FROM (ai_suggestion, pending)
--      analysis node (ANALYSIS, ref idea_analyses, ai_suggestion, pending)
-- ---------------------------------------------------------------------------
create function public.record_idea_analysis_lineage()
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

  insert into public.lineage_nodes
    (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
  values (
    new.project_id, 'ANALYSIS',
    left('AI analysis of: ' || coalesce(v_title, 'Untitled'), 300),
    'idea_analyses', new.id, 'ai_suggestion', new.created_by,
    jsonb_build_object(
      'idea_id', new.idea_id,
      'idea_version_id', new.idea_version_id,
      'version_number', v_version_number,
      'analysis_type', new.analysis_type,
      'prompt_id', new.prompt_id,
      'prompt_version', new.prompt_version,
      'model_id', new.model_id,
      'request_group_id', new.request_group_id
    )
  )
  returning id into v_analysis_node_id;

  insert into public.lineage_edges
    (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
  values (
    new.project_id, v_analysis_node_id, v_version_node_id, 'DERIVED_FROM',
    'ai_suggestion', new.created_by,
    jsonb_build_object('idea_analysis_id', new.id)
  );

  return new;
end;
$$;

create trigger idea_analyses_record_lineage
  after insert on public.idea_analyses
  for each row execute function public.record_idea_analysis_lineage();

-- ---------------------------------------------------------------------------
-- 4. Idea deletion protection includes analysis history
-- ---------------------------------------------------------------------------
create or replace function public.protect_idea_deletion()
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
     or exists (select 1 from public.evaluations e where e.idea_id = old.id)
     or exists (select 1 from public.idea_analyses a where a.idea_id = old.id) then
    raise exception 'idea has dependent history and cannot be deleted; archive it instead';
  end if;

  return old;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Trigger functions need no EXECUTE grant for triggers to fire.
-- ---------------------------------------------------------------------------
revoke all on function public.validate_idea_analysis() from public, anon, authenticated;
revoke all on function public.protect_idea_analysis_mutation() from public, anon, authenticated;
revoke all on function public.record_idea_analysis_lineage() from public, anon, authenticated;
