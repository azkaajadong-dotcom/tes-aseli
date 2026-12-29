-- KARSAVENA — 0033: Phase R3 AI evaluation suggestions
--
-- The evaluations table supports `data_classification = 'ai_prediction'`
-- with a `source_model`, and an AI prediction can never be `verified_fact`
-- (0007 check constraint). Nothing produced such rows until now. This
-- migration adds the auditable AI evaluation-suggestion workflow:
--
-- 1. evaluation_suggestion_runs: immutable ledger of one AI evaluation
--    suggestion run on a concept (pinned input snapshot, prompt/model
--    metadata, request_group_id, validated output). RLS member select;
--    authenticated SELECT only; writes via the SECURITY DEFINER RPC below.
-- 2. evaluations.suggestion_run_id links each AI prediction row to its run.
-- 3. AI-generated evaluation rows (source_model is not null) are immutable:
--    a trigger blocks UPDATE/DELETE except FK cascades (criterion/concept/
--    idea/version/creator nulling) and project cascade. They can never be
--    reclassified (data_classification never changes) and never verified_fact.
-- 4. persist_evaluation_suggestions(...) SECURITY DEFINER RPC inserts the run
--    and its evaluations (data_classification = 'ai_prediction', source_model
--    = model id, score NULL) atomically after re-checking edit permission and
--    same-project links.
-- 5. Activity: each inserted suggestion row triggers the existing
--    evaluations activity trigger ('evaluation.created' with the requesting
--    user as actor); lineage: the existing evaluations trigger records an
--    EVALUATION node with origin ai_suggestion/pending.
-- 6. A completed suggestion run leaves the request group unique so the
--    idempotency key cannot be replayed into a second run.

-- ---------------------------------------------------------------------------
-- 1. Immutable run ledger
-- ---------------------------------------------------------------------------
create table public.evaluation_suggestion_runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  concept_id uuid not null references public.concepts (id) on delete cascade,
  idea_id uuid references public.ideas (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  prompt_id text not null check (char_length(btrim(prompt_id)) between 1 and 120),
  prompt_version text not null check (char_length(btrim(prompt_version)) between 1 and 60),
  model_id text not null check (char_length(btrim(model_id)) between 1 and 200),
  request_group_id uuid,
  corrected boolean not null default false,
  validation_status text not null default 'schema_validated'
    check (validation_status = 'schema_validated'),
  input_snapshot jsonb not null default '{}'::jsonb,
  output jsonb not null,
  created_at timestamptz not null default now()
);

create index evaluation_suggestion_runs_concept_created_idx
  on public.evaluation_suggestion_runs (concept_id, created_at desc);
create index evaluation_suggestion_runs_project_idx
  on public.evaluation_suggestion_runs (project_id);
create unique index evaluation_suggestion_runs_request_group_unique
  on public.evaluation_suggestion_runs (request_group_id)
  where request_group_id is not null;

alter table public.evaluations
  add column if not exists suggestion_run_id uuid
    references public.evaluation_suggestion_runs (id) on delete set null;

create index if not exists evaluations_suggestion_run_id_idx
  on public.evaluations (suggestion_run_id);

alter table public.evaluation_suggestion_runs enable row level security;
alter table public.evaluation_suggestion_runs force row level security;

create policy "evaluation_suggestion_runs_select_member"
  on public.evaluation_suggestion_runs for select to authenticated
  using (private.is_project_member(project_id));

revoke all on table public.evaluation_suggestion_runs from anon, public, authenticated;
grant select on table public.evaluation_suggestion_runs to authenticated;
grant all on table public.evaluation_suggestion_runs to service_role;

create function public.protect_evaluation_suggestion_run_mutation()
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
    if not exists (select 1 from public.concepts c where c.id = old.concept_id) then
      return old; -- concept cascade
    end if;
    raise exception 'evaluation suggestion runs are immutable and cannot be deleted';
  end if;

  -- Allow FK cascades that null created_by / idea_id (user/idea deletion).
  if ((new.created_by is null and old.created_by is not null)
      or (new.idea_id is null and old.idea_id is not null))
     and new.id = old.id
     and new.project_id = old.project_id
     and new.concept_id = old.concept_id
     and new.prompt_id = old.prompt_id
     and new.prompt_version = old.prompt_version
     and new.model_id = old.model_id
     and new.request_group_id is not distinct from old.request_group_id
     and new.corrected = old.corrected
     and new.validation_status = old.validation_status
     and new.input_snapshot is not distinct from old.input_snapshot
     and new.output is not distinct from old.output
     and new.created_at = old.created_at
     and (new.created_by is not distinct from old.created_by or new.created_by is null)
     and (new.idea_id is not distinct from old.idea_id or new.idea_id is null) then
    return new;
  end if;

  raise exception 'evaluation suggestion runs are immutable and cannot be modified';
end;
$$;

create trigger evaluation_suggestion_runs_protect
  before update or delete on public.evaluation_suggestion_runs
  for each row execute function public.protect_evaluation_suggestion_run_mutation();

-- ---------------------------------------------------------------------------
-- 2. AI prediction rows are immutable
-- ---------------------------------------------------------------------------
create function public.protect_ai_evaluation_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.source_model is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if not exists (select 1 from public.projects p where p.id = old.project_id) then
      return old; -- project cascade
    end if;
    raise exception 'AI evaluation predictions are immutable and cannot be deleted';
  end if;

  -- Allow FK cascades that only null linked/actor columns.
  if new.id = old.id
     and new.project_id = old.project_id
     and new.evaluation_type = old.evaluation_type
     and new.data_classification = old.data_classification
     and new.validation_outcome is not distinct from old.validation_outcome
     and new.title = old.title
     and new.content = old.content
     and new.score is not distinct from old.score
     and new.source_model = old.source_model
     and new.source_url is not distinct from old.source_url
     and new.suggestion_run_id is not distinct from old.suggestion_run_id
     and new.created_at = old.created_at
     and (new.created_by is not distinct from old.created_by or new.created_by is null)
     and (new.concept_id is not distinct from old.concept_id or new.concept_id is null)
     and (new.idea_id is not distinct from old.idea_id or new.idea_id is null)
     and (new.idea_version_id is not distinct from old.idea_version_id or new.idea_version_id is null)
     and (new.criterion_id is not distinct from old.criterion_id or new.criterion_id is null) then
    return new;
  end if;

  raise exception 'AI evaluation predictions are immutable and cannot be modified';
end;
$$;

create trigger evaluations_protect_ai_prediction
  before update or delete on public.evaluations
  for each row execute function public.protect_ai_evaluation_mutation();

-- ---------------------------------------------------------------------------
-- 3. Atomic persistence RPC
-- ---------------------------------------------------------------------------
create function public.persist_evaluation_suggestions(
  p_project_id uuid,
  p_concept_id uuid,
  p_prompt_id text,
  p_prompt_version text,
  p_model_id text,
  p_request_group_id uuid,
  p_corrected boolean,
  p_input_snapshot jsonb,
  p_output jsonb,
  p_evaluations jsonb
)
returns table (run_id uuid, evaluation_ids uuid[])
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_concept_project uuid;
  v_concept_idea uuid;
  v_run_id uuid;
  v_evaluation jsonb;
  v_id uuid;
  v_type text;
  v_title text;
  v_content text;
  v_ids uuid[] := '{}';
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if not private.can_edit_project(p_project_id) then
    raise exception 'not authorized to request evaluation suggestions for this project';
  end if;

  select c.project_id, c.idea_id into v_concept_project, v_concept_idea
  from public.concepts c where c.id = p_concept_id;
  if v_concept_project is null or v_concept_project <> p_project_id then
    raise exception 'concept is not available in this project';
  end if;

  if p_evaluations is null or jsonb_typeof(p_evaluations) <> 'array' then
    raise exception 'invalid evaluation suggestions';
  end if;
  if jsonb_array_length(p_evaluations) < 1 or jsonb_array_length(p_evaluations) > 10 then
    raise exception 'invalid number of evaluation suggestions';
  end if;

  insert into public.evaluation_suggestion_runs
    (project_id, concept_id, idea_id, created_by, prompt_id, prompt_version,
     model_id, request_group_id, corrected, validation_status, input_snapshot, output)
  values
    (p_project_id, p_concept_id, v_concept_idea, v_uid, p_prompt_id, p_prompt_version,
     p_model_id, p_request_group_id, coalesce(p_corrected, false), 'schema_validated',
     coalesce(p_input_snapshot, '{}'::jsonb), p_output)
  returning id into v_run_id;

  for v_evaluation in select * from jsonb_array_elements(p_evaluations) loop
    v_type := btrim(coalesce(v_evaluation->>'evaluationType', ''));
    v_title := btrim(coalesce(v_evaluation->>'title', ''));
    v_content := btrim(coalesce(v_evaluation->>'content', ''));
    if v_type not in ('feasibility', 'user_feedback', 'testing', 'risk', 'sustainability', 'improvement') then
      raise exception 'invalid evaluation suggestion type';
    end if;
    if char_length(v_title) < 1 or char_length(v_title) > 200 then
      raise exception 'invalid evaluation suggestion title';
    end if;
    if char_length(v_content) < 1 or char_length(v_content) > 10000 then
      raise exception 'invalid evaluation suggestion content';
    end if;

    insert into public.evaluations
      (project_id, concept_id, idea_id, evaluation_type, data_classification,
       title, content, score, source_model, created_by, suggestion_run_id)
    values
      (p_project_id, p_concept_id, v_concept_idea, v_type::public.evaluation_type, 'ai_prediction',
       v_title, v_content, null, p_model_id, v_uid, v_run_id)
    returning id into v_id;

    v_ids := array_append(v_ids, v_id);
  end loop;

  return query select v_run_id, v_ids;
end;
$$;

revoke all on function public.persist_evaluation_suggestions(
  uuid, uuid, text, text, text, uuid, boolean, jsonb, jsonb, jsonb
) from public, anon;
grant execute on function public.persist_evaluation_suggestions(
  uuid, uuid, text, text, text, uuid, boolean, jsonb, jsonb, jsonb
) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Trigger function execute grants
-- ---------------------------------------------------------------------------
revoke all on function public.protect_evaluation_suggestion_run_mutation() from public, anon, authenticated;
revoke all on function public.protect_ai_evaluation_mutation() from public, anon, authenticated;
