-- KARSAVENA — 0025: Phase 4C reference intelligence
--
-- Adds provenance for AI-assisted reference intelligence while reusing the
-- existing references / extracted_elements / lineage tables:
--
-- 1. reference_extractions: immutable ledger of one AI element-extraction run
--    on a reference. The model receives ONLY the reference's stored metadata
--    and user-supplied source text; each extracted element must include a
--    verbatim `sourceExcerpt` that is checked against the supplied text in
--    application code before persistence. Persisted elements keep their
--    reference_id, origin = 'ai_suggestion' and the extraction run id.
-- 2. extracted_elements.source_excerpt + extraction_run_id columns.
-- 3. reference_suggestions: immutable ledger of AI-suggested reference leads.
--    A suggestion is NOT a reference: the model never receives browsing tools
--    and must not output URLs/authors/publications, so a suggestion records a
--    research lead (title, source type, relevance, search keywords, what to
--    look for, verification steps) that a human must turn into a real
--    reference with real source information. No URL is accepted from the
--    model, and a suggestion can never be inserted directly as a reference.
-- 4. element_transformation_runs: immutable ledger of proposed transformations
--    for an extracted element (original characteristic -> proposed
--    transformation -> optional inspiration only). Distinctions between the
--    original source characteristic, the extracted element, the proposed
--    transformation and any resulting concept are preserved; no concept is
--    created or approved by this feature.
-- 5. Lineage: triggers record REFERENCE nodes (ref references) and
--    EXTRACTED_ELEMENT nodes (ref extracted_elements) with an EXTRACTED_FROM
--    edge to their reference node, and clean them up when the row is deleted.
--    AI-origin nodes start pending and are mirrored to approved/rejected only
--    by the existing explicit reference decision / approval path.
-- 6. When the approver's account is deleted, FK ON DELETE SET NULL clears
--    approved_by; the reference reverts to 'suggested' (pending re-approval)
--    so the references_approval_consistency check holds and no unattributed
--    approval remains.
--
-- All writes creating AI-origin rows go through SECURITY DEFINER RPCs that
-- re-check editor permission. Authenticated gets SELECT only on the ledger
-- tables (no UPDATE/DELETE/TRUNCATE). Historical migrations are untouched.

-- ---------------------------------------------------------------------------
-- 1. Extracted elements gain an optional source excerpt + extraction run link
-- ---------------------------------------------------------------------------
alter table public.extracted_elements
  add column if not exists source_excerpt text
    check (source_excerpt is null or char_length(source_excerpt) <= 2000);

alter table public.extracted_elements
  add column if not exists extraction_run_id uuid;

-- ---------------------------------------------------------------------------
-- 2. Immutable reference extraction runs
-- ---------------------------------------------------------------------------
create table public.reference_extractions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  reference_id uuid not null references public.references (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  prompt_id text not null check (char_length(btrim(prompt_id)) between 1 and 120),
  prompt_version text not null check (char_length(btrim(prompt_version)) between 1 and 60),
  model_id text not null check (char_length(btrim(model_id)) between 1 and 200),
  request_group_id uuid,
  corrected boolean not null default false,
  validation_status text not null default 'schema_validated'
    check (validation_status = 'schema_validated'),
  input_source text not null check (input_source in ('user_text', 'reference_summary')),
  input_snapshot jsonb not null default '{}'::jsonb,
  extracted_count integer not null default 0 check (extracted_count >= 0),
  rejected_count integer not null default 0 check (rejected_count >= 0),
  output jsonb not null,
  created_at timestamptz not null default now()
);

create index reference_extractions_reference_created_idx
  on public.reference_extractions (reference_id, created_at desc);
create index reference_extractions_project_idx
  on public.reference_extractions (project_id);
create unique index reference_extractions_request_group_unique
  on public.reference_extractions (request_group_id)
  where request_group_id is not null;

alter table public.extracted_elements
  add constraint extracted_elements_extraction_run_fkey
    foreign key (extraction_run_id) references public.reference_extractions (id) on delete set null;

create index if not exists extracted_elements_extraction_run_idx
  on public.extracted_elements (extraction_run_id);

-- An extracted element that points at an extraction run must point at a run
-- of the SAME reference and project (single error message, no existence
-- oracle across projects).
create function public.validate_extracted_element_extraction_run()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_reference uuid;
  v_run_project uuid;
begin
  if new.extraction_run_id is null then
    return new;
  end if;
  select r.reference_id, r.project_id
    into v_run_reference, v_run_project
  from public.reference_extractions r where r.id = new.extraction_run_id;

  if v_run_reference is null
     or v_run_reference <> new.reference_id
     or v_run_project <> new.project_id then
    raise exception 'extracted element extraction run is not available for this reference';
  end if;

  return new;
end;
$$;

create trigger extracted_elements_validate_extraction_run
  before insert or update of extraction_run_id, reference_id, project_id
  on public.extracted_elements
  for each row execute function public.validate_extracted_element_extraction_run();

revoke all on function public.validate_extracted_element_extraction_run() from public, anon, authenticated;

alter table public.reference_extractions enable row level security;
alter table public.reference_extractions force row level security;

create policy "reference_extractions_select_member"
  on public.reference_extractions for select to authenticated
  using (private.is_project_member(project_id));

revoke all on table public.reference_extractions from anon, public, authenticated;
grant select on table public.reference_extractions to authenticated;
grant all on table public.reference_extractions to service_role;

create function public.protect_reference_extraction_mutation()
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
    if not exists (select 1 from public.references r where r.id = old.reference_id) then
      return old; -- reference cascade
    end if;
    raise exception 'reference extractions are immutable and cannot be deleted';
  end if;

  -- Allow only the FK cascade that nulls created_by when a user is deleted.
  if new.created_by is null and old.created_by is not null
     and new.id = old.id
     and new.project_id = old.project_id
     and new.reference_id = old.reference_id
     and new.prompt_id = old.prompt_id
     and new.prompt_version = old.prompt_version
     and new.model_id = old.model_id
     and new.request_group_id is not distinct from old.request_group_id
     and new.corrected = old.corrected
     and new.validation_status = old.validation_status
     and new.input_source = old.input_source
     and new.input_snapshot is not distinct from old.input_snapshot
     and new.extracted_count = old.extracted_count
     and new.rejected_count = old.rejected_count
     and new.output is not distinct from old.output
     and new.created_at = old.created_at then
    return new;
  end if;

  raise exception 'reference extractions are immutable and cannot be modified';
end;
$$;

create trigger reference_extractions_protect
  before update or delete on public.reference_extractions
  for each row execute function public.protect_reference_extraction_mutation();

-- ---------------------------------------------------------------------------
-- 3. AI reference discovery runs + suggested reference leads
--    (pending human verification; never a reference until a human creates one
--    with real source information)
-- ---------------------------------------------------------------------------
create table public.reference_discovery_runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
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

create index reference_discovery_runs_project_created_idx
  on public.reference_discovery_runs (project_id, created_at desc);
create index reference_discovery_runs_idea_idx
  on public.reference_discovery_runs (idea_id);
create unique index reference_discovery_runs_request_group_unique
  on public.reference_discovery_runs (request_group_id)
  where request_group_id is not null;

alter table public.reference_discovery_runs enable row level security;
alter table public.reference_discovery_runs force row level security;

create policy "reference_discovery_runs_select_member"
  on public.reference_discovery_runs for select to authenticated
  using (private.is_project_member(project_id));

revoke all on table public.reference_discovery_runs from anon, public, authenticated;
grant select on table public.reference_discovery_runs to authenticated;
grant all on table public.reference_discovery_runs to service_role;

create function public.protect_reference_discovery_run_mutation()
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
    raise exception 'reference discovery runs are immutable and cannot be deleted';
  end if;

  -- Allow FK cascades that null created_by / idea_id (user/idea deletion).
  if ((new.created_by is null and old.created_by is not null)
      or (new.idea_id is null and old.idea_id is not null))
     and new.id = old.id
     and new.project_id = old.project_id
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

  raise exception 'reference discovery runs are immutable and cannot be modified';
end;
$$;

create trigger reference_discovery_runs_protect
  before update or delete on public.reference_discovery_runs
  for each row execute function public.protect_reference_discovery_run_mutation();

create table public.reference_suggestions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  idea_id uuid references public.ideas (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  discovery_run_id uuid not null
    references public.reference_discovery_runs (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 300),
  source_type text not null check (char_length(btrim(source_type)) between 1 and 60),
  relevance_explanation text not null
    check (char_length(btrim(relevance_explanation)) between 1 and 3000),
  search_keywords jsonb not null default '[]'::jsonb,
  what_to_look_for text not null
    check (char_length(btrim(what_to_look_for)) between 1 and 3000),
  verification_steps jsonb not null default '[]'::jsonb,
  output jsonb not null,
  created_at timestamptz not null default now()
);

create index reference_suggestions_project_created_idx
  on public.reference_suggestions (project_id, created_at desc);
create index reference_suggestions_idea_created_idx
  on public.reference_suggestions (idea_id, created_at desc);
create index reference_suggestions_discovery_run_idx
  on public.reference_suggestions (discovery_run_id);

alter table public.reference_suggestions enable row level security;
alter table public.reference_suggestions force row level security;

create policy "reference_suggestions_select_member"
  on public.reference_suggestions for select to authenticated
  using (private.is_project_member(project_id));

revoke all on table public.reference_suggestions from anon, public, authenticated;
grant select on table public.reference_suggestions to authenticated;
grant all on table public.reference_suggestions to service_role;

create function public.protect_reference_suggestion_mutation()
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
    if not exists (select 1 from public.reference_discovery_runs r where r.id = old.discovery_run_id) then
      return old; -- discovery run cascade
    end if;
    raise exception 'reference suggestions are immutable and cannot be deleted';
  end if;

  -- Allow FK cascades that null created_by / idea_id (user/idea deletion).
  if ((new.created_by is null and old.created_by is not null)
      or (new.idea_id is null and old.idea_id is not null))
     and new.id = old.id
     and new.project_id = old.project_id
     and new.discovery_run_id = old.discovery_run_id
     and new.title = old.title
     and new.source_type = old.source_type
     and new.relevance_explanation = old.relevance_explanation
     and new.search_keywords is not distinct from old.search_keywords
     and new.what_to_look_for = old.what_to_look_for
     and new.verification_steps is not distinct from old.verification_steps
     and new.output is not distinct from old.output
     and new.created_at = old.created_at
     and (new.created_by is not distinct from old.created_by or new.created_by is null)
     and (new.idea_id is not distinct from old.idea_id or new.idea_id is null) then
    return new;
  end if;

  raise exception 'reference suggestions are immutable and cannot be modified';
end;
$$;

create trigger reference_suggestions_protect
  before update or delete on public.reference_suggestions
  for each row execute function public.protect_reference_suggestion_mutation();

-- A reference created by a human from an AI-suggested lead keeps a link back
-- to that lead and is created with origin = 'ai_suggestion', status =
-- 'suggested' (pending). It only becomes approved through the explicit human
-- decision endpoint (references_validate_links requires an approver).
alter table public.references
  add column if not exists source_suggestion_id uuid
    references public.reference_suggestions (id) on delete set null;

create index if not exists references_source_suggestion_id_idx
  on public.references (source_suggestion_id);

-- When the approver's account is deleted, FK ON DELETE SET NULL clears
-- references.approved_by. The existing references_approval_consistency check
-- requires approved_by for status = 'approved', so the approval can no longer
-- be attributed: revert the reference to 'suggested' (pending re-approval) so
-- account deletion does not fail and no unattributed approval remains.
-- (Re-creates the 0012 function with this single normalization added.)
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

  return new;
end;
$$;

-- A reference may only point at a suggestion from the SAME project (single
-- error message, no cross-project existence oracle).
create function public.validate_reference_source_suggestion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_suggestion_project uuid;
begin
  if new.source_suggestion_id is null then
    return new;
  end if;
  select s.project_id into v_suggestion_project
  from public.reference_suggestions s where s.id = new.source_suggestion_id;
  if v_suggestion_project is null or v_suggestion_project <> new.project_id then
    raise exception 'reference source suggestion is not available in this project';
  end if;
  return new;
end;
$$;

create trigger references_validate_source_suggestion
  before insert or update of source_suggestion_id, project_id
  on public.references
  for each row execute function public.validate_reference_source_suggestion();

revoke all on function public.validate_reference_source_suggestion() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Element transformation-opportunity runs (immutable, AI-suggested only)
-- ---------------------------------------------------------------------------
create table public.element_transformation_runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  element_id uuid not null references public.extracted_elements (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  prompt_id text not null check (char_length(btrim(prompt_id)) between 1 and 120),
  prompt_version text not null check (char_length(btrim(prompt_version)) between 1 and 60),
  model_id text not null check (char_length(btrim(model_id)) between 1 and 200),
  request_group_id uuid,
  corrected boolean not null default false,
  validation_status text not null default 'schema_validated'
    check (validation_status = 'schema_validated'),
  origin public.lineage_origin not null default 'ai_suggestion'
    check (origin = 'ai_suggestion'),
  input_snapshot jsonb not null default '{}'::jsonb,
  output jsonb not null,
  created_at timestamptz not null default now()
);

create index element_transformation_runs_element_created_idx
  on public.element_transformation_runs (element_id, created_at desc);
create index element_transformation_runs_project_idx
  on public.element_transformation_runs (project_id);
create unique index element_transformation_runs_request_group_unique
  on public.element_transformation_runs (request_group_id)
  where request_group_id is not null;

alter table public.element_transformation_runs enable row level security;
alter table public.element_transformation_runs force row level security;

create policy "element_transformation_runs_select_member"
  on public.element_transformation_runs for select to authenticated
  using (private.is_project_member(project_id));

revoke all on table public.element_transformation_runs from anon, public, authenticated;
grant select on table public.element_transformation_runs to authenticated;
grant all on table public.element_transformation_runs to service_role;

create function public.protect_element_transformation_run_mutation()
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
    if not exists (select 1 from public.extracted_elements e where e.id = old.element_id) then
      return old; -- element cascade
    end if;
    raise exception 'element transformation runs are immutable and cannot be deleted';
  end if;

  -- Allow only the FK cascade that nulls created_by when a user is deleted.
  if new.created_by is null and old.created_by is not null
     and new.id = old.id
     and new.project_id = old.project_id
     and new.element_id = old.element_id
     and new.prompt_id = old.prompt_id
     and new.prompt_version = old.prompt_version
     and new.model_id = old.model_id
     and new.request_group_id is not distinct from old.request_group_id
     and new.corrected = old.corrected
     and new.validation_status = old.validation_status
     and new.origin = old.origin
     and new.input_snapshot is not distinct from old.input_snapshot
     and new.output is not distinct from old.output
     and new.created_at = old.created_at then
    return new;
  end if;

  raise exception 'element transformation runs are immutable and cannot be modified';
end;
$$;

create trigger element_transformation_runs_protect
  before update or delete on public.element_transformation_runs
  for each row execute function public.protect_element_transformation_run_mutation();

-- ---------------------------------------------------------------------------
-- 5. Atomic persistence RPCs (SECURITY DEFINER, editor permission re-checked)
-- ---------------------------------------------------------------------------

-- Persist one element-extraction run plus its validated elements atomically.
-- Only elements whose sourceExcerpt was verified in application code reach
-- here; the RPC re-checks the reference link and project permissions.
create function public.persist_reference_extraction(
  p_project_id uuid,
  p_reference_id uuid,
  p_prompt_id text,
  p_prompt_version text,
  p_model_id text,
  p_request_group_id uuid,
  p_corrected boolean,
  p_input_source text,
  p_input_snapshot jsonb,
  p_output jsonb,
  p_elements jsonb,
  p_rejected_count integer
)
returns table (run_id uuid, element_ids uuid[])
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ref_project uuid;
  v_run_id uuid;
  v_element jsonb;
  v_id uuid;
  v_label text;
  v_type text;
  v_content text;
  v_rationale text;
  v_excerpt text;
  v_ids uuid[] := '{}';
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if not private.can_edit_project(p_project_id) then
    raise exception 'not authorized to extract elements from this reference';
  end if;

  select r.project_id into v_ref_project from public.references r where r.id = p_reference_id;
  if v_ref_project is null or v_ref_project <> p_project_id then
    raise exception 'reference is not available in this project';
  end if;

  if p_input_source is null or p_input_source not in ('user_text', 'reference_summary') then
    raise exception 'invalid extraction input source';
  end if;
  if p_elements is null or jsonb_typeof(p_elements) <> 'array' then
    raise exception 'invalid extracted elements';
  end if;
  if jsonb_array_length(p_elements) > 30 then
    raise exception 'too many extracted elements';
  end if;

  insert into public.reference_extractions
    (project_id, reference_id, created_by, prompt_id, prompt_version, model_id,
     request_group_id, corrected, validation_status, input_source,
     input_snapshot, extracted_count, rejected_count, output)
  values
    (p_project_id, p_reference_id, v_uid, p_prompt_id, p_prompt_version, p_model_id,
     p_request_group_id, coalesce(p_corrected, false), 'schema_validated', p_input_source,
     coalesce(p_input_snapshot, '{}'::jsonb), jsonb_array_length(p_elements),
     greatest(coalesce(p_rejected_count, 0), 0), p_output)
  returning id into v_run_id;

  for v_element in select * from jsonb_array_elements(p_elements) loop
    v_label := btrim(coalesce(v_element->>'label', ''));
    v_type := btrim(coalesce(v_element->>'elementType', ''));
    v_content := btrim(coalesce(v_element->>'content', ''));
    v_rationale := nullif(btrim(coalesce(v_element->>'rationale', '')), '');
    v_excerpt := nullif(btrim(coalesce(v_element->>'sourceExcerpt', '')), '');
    if char_length(v_label) < 1 or char_length(v_label) > 200 then
      raise exception 'invalid extracted element label';
    end if;
    if char_length(v_type) < 1 or char_length(v_type) > 60 then
      raise exception 'invalid extracted element type';
    end if;
    if char_length(v_content) < 1 or char_length(v_content) > 5000 then
      raise exception 'invalid extracted element content';
    end if;

    insert into public.extracted_elements
      (reference_id, project_id, created_by, label, element_type, content,
       rationale, source_excerpt, origin, extraction_run_id)
    values
      (p_reference_id, p_project_id, v_uid, v_label, v_type, v_content,
       v_rationale, v_excerpt, 'ai_suggestion', v_run_id)
    returning id into v_id;

    v_ids := array_append(v_ids, v_id);
  end loop;

  return query select v_run_id, v_ids;
end;
$$;

revoke all on function public.persist_reference_extraction(
  uuid, uuid, text, text, text, uuid, boolean, text, jsonb, jsonb, jsonb, integer
) from public, anon;
grant execute on function public.persist_reference_extraction(
  uuid, uuid, text, text, text, uuid, boolean, text, jsonb, jsonb, jsonb, integer
) to authenticated, service_role;

-- Persist one reference-discovery run plus its suggested leads (never
-- references) atomically under a single request group.
create function public.persist_reference_suggestions(
  p_project_id uuid,
  p_idea_id uuid,
  p_prompt_id text,
  p_prompt_version text,
  p_model_id text,
  p_request_group_id uuid,
  p_corrected boolean,
  p_input_snapshot jsonb,
  p_output jsonb,
  p_suggestions jsonb
)
returns table (run_id uuid, suggestion_ids uuid[])
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_idea_project uuid;
  v_run_id uuid;
  v_suggestion jsonb;
  v_id uuid;
  v_title text;
  v_type text;
  v_relevance text;
  v_look_for text;
  v_steps jsonb;
  v_keywords jsonb;
  v_ids uuid[] := '{}';
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if not private.can_edit_project(p_project_id) then
    raise exception 'not authorized to suggest references for this project';
  end if;

  if p_idea_id is not null then
    select i.project_id into v_idea_project from public.ideas i where i.id = p_idea_id;
    if v_idea_project is null or v_idea_project <> p_project_id then
      raise exception 'idea is not available in this project';
    end if;
  end if;

  if p_suggestions is null or jsonb_typeof(p_suggestions) <> 'array' then
    raise exception 'invalid reference suggestions';
  end if;
  if jsonb_array_length(p_suggestions) > 15 then
    raise exception 'too many reference suggestions';
  end if;

  insert into public.reference_discovery_runs
    (project_id, idea_id, created_by, prompt_id, prompt_version, model_id,
     request_group_id, corrected, validation_status, input_snapshot, output)
  values
    (p_project_id, p_idea_id, v_uid, p_prompt_id, p_prompt_version, p_model_id,
     p_request_group_id, coalesce(p_corrected, false), 'schema_validated',
     coalesce(p_input_snapshot, '{}'::jsonb), coalesce(p_output, '{}'::jsonb))
  returning id into v_run_id;

  for v_suggestion in select * from jsonb_array_elements(p_suggestions) loop
    v_title := btrim(coalesce(v_suggestion->>'title', ''));
    v_type := btrim(coalesce(v_suggestion->>'sourceType', ''));
    v_relevance := btrim(coalesce(v_suggestion->>'relevanceExplanation', ''));
    v_look_for := btrim(coalesce(v_suggestion->>'whatToLookFor', ''));
    v_steps := coalesce(v_suggestion->'verificationSteps', '[]'::jsonb);
    v_keywords := coalesce(v_suggestion->'searchKeywords', '[]'::jsonb);
    if char_length(v_title) < 1 or char_length(v_title) > 300 then
      raise exception 'invalid reference suggestion title';
    end if;
    if char_length(v_type) < 1 or char_length(v_type) > 60 then
      raise exception 'invalid reference suggestion source type';
    end if;
    if char_length(v_relevance) < 1 or char_length(v_relevance) > 3000 then
      raise exception 'invalid reference suggestion relevance explanation';
    end if;
    if char_length(v_look_for) < 1 or char_length(v_look_for) > 3000 then
      raise exception 'invalid reference suggestion guidance';
    end if;
    if jsonb_typeof(v_steps) <> 'array' or jsonb_typeof(v_keywords) <> 'array' then
      raise exception 'invalid reference suggestion lists';
    end if;

    insert into public.reference_suggestions
      (project_id, idea_id, created_by, discovery_run_id, title, source_type,
       relevance_explanation, search_keywords, what_to_look_for, verification_steps, output)
    values
      (p_project_id, p_idea_id, v_uid, v_run_id,
       v_title, v_type, v_relevance, v_keywords, v_look_for, v_steps, v_suggestion)
    returning id into v_id;

    v_ids := array_append(v_ids, v_id);
  end loop;

  return query select v_run_id, v_ids;
end;
$$;

revoke all on function public.persist_reference_suggestions(
  uuid, uuid, text, text, text, uuid, boolean, jsonb, jsonb, jsonb
) from public, anon;
grant execute on function public.persist_reference_suggestions(
  uuid, uuid, text, text, text, uuid, boolean, jsonb, jsonb, jsonb
) to authenticated, service_role;

-- Persist one transformation-opportunity run for an extracted element.
create function public.persist_element_transformation_run(
  p_project_id uuid,
  p_element_id uuid,
  p_prompt_id text,
  p_prompt_version text,
  p_model_id text,
  p_request_group_id uuid,
  p_corrected boolean,
  p_input_snapshot jsonb,
  p_output jsonb
)
returns table (run_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_element_project uuid;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if not private.can_edit_project(p_project_id) then
    raise exception 'not authorized to propose transformations for this element';
  end if;

  select e.project_id into v_element_project
  from public.extracted_elements e where e.id = p_element_id;
  if v_element_project is null or v_element_project <> p_project_id then
    raise exception 'extracted element is not available in this project';
  end if;

  if p_output is null or jsonb_typeof(p_output) <> 'object' then
    raise exception 'invalid transformation output';
  end if;

  insert into public.element_transformation_runs
    (project_id, element_id, created_by, prompt_id, prompt_version, model_id,
     request_group_id, corrected, validation_status, origin, input_snapshot, output)
  values
    (p_project_id, p_element_id, v_uid, p_prompt_id, p_prompt_version, p_model_id,
     p_request_group_id, coalesce(p_corrected, false), 'schema_validated',
     'ai_suggestion', coalesce(p_input_snapshot, '{}'::jsonb), p_output)
  returning id into v_id;

  return query select v_id;
end;
$$;

revoke all on function public.persist_element_transformation_run(
  uuid, uuid, text, text, text, uuid, boolean, jsonb, jsonb
) from public, anon;
grant execute on function public.persist_element_transformation_run(
  uuid, uuid, text, text, text, uuid, boolean, jsonb, jsonb
) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Lineage: references, extracted elements and transformation proposals in
--    the existing graph
-- ---------------------------------------------------------------------------
-- Allow transformation runs to back TRANSFORMATION lineage nodes.
alter table public.lineage_nodes drop constraint lineage_nodes_ref_table_check;
alter table public.lineage_nodes add constraint lineage_nodes_ref_table_check check (ref_table in (
  'ideas', 'idea_versions', 'references', 'extracted_elements', 'concepts',
  'decisions', 'evaluations', 'evidence_records', 'blueprints', 'idea_analyses',
  'element_transformation_runs'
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
    when 'element_transformation_runs' then
      select project_id into row_project_id from public.element_transformation_runs where id = new.ref_id;
    else
      raise exception 'unsupported lineage node ref_table %', new.ref_table;
  end case;

  if row_project_id is null or row_project_id <> new.project_id then
    raise exception 'lineage_nodes ref record is not available in this project';
  end if;

  return new;
end;
$$;

-- References are recorded as REFERENCE nodes (ref references). Elements are
-- recorded as EXTRACTED_ELEMENT nodes (ref extracted_elements) with an
-- EXTRACTED_FROM edge to their reference's node. Transformation runs are
-- recorded as TRANSFORMATION nodes (ref element_transformation_runs) with a
-- TRANSFORMED_INTO edge from the source element node. Node origin mirrors the
-- record's origin: human rows are auto-approved by the existing trigger;
-- AI-suggestion rows start pending (never auto-approved).
create function public.record_reference_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref_node_id uuid;
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.projects p where p.id = old.project_id) then
      return old; -- project cascade
    end if;
    delete from public.lineage_nodes
    where project_id = old.project_id
      and ref_table = 'extracted_elements'
      and ref_id in (select id from public.extracted_elements where reference_id = old.id);
    delete from public.lineage_nodes
    where project_id = old.project_id
      and ref_table = 'references'
      and ref_id = old.id;
    return old;
  end if;

  -- A queued FK SET NULL update (for example when the approver's profile is
  -- deleted) can fire after the reference itself was removed by the project
  -- cascade. Never recreate a lineage node for a row that no longer exists.
  if not exists (select 1 from public.projects p where p.id = new.project_id)
     or not exists (select 1 from public.references r where r.id = new.id) then
    return new;
  end if;

  select n.id into v_ref_node_id
  from public.lineage_nodes n
  where n.project_id = new.project_id
    and n.node_type = 'REFERENCE'
    and n.ref_table = 'references'
    and n.ref_id = new.id
  order by n.created_at asc
  limit 1;

  if v_ref_node_id is null then
    insert into public.lineage_nodes
      (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
    values (
      new.project_id, 'REFERENCE',
      left('Reference: ' || new.title, 300),
      'references', new.id, new.origin,
      coalesce(new.created_by, new.approved_by),
      jsonb_build_object(
        'source_type', new.source_type,
        'status', new.status,
        'origin', new.origin
      )
    );
  else
    update public.lineage_nodes
       set label = left('Reference: ' || new.title, 300),
           metadata = jsonb_build_object(
             'source_type', new.source_type,
             'status', new.status,
             'origin', new.origin
           )
     where id = v_ref_node_id;
  end if;

  -- Mirror explicit human approval onto the reference node. AI-suggested
  -- references keep pending until a human approves; approved requires an
  -- approver (existing require_lineage_approver trigger enforces it).
  -- Human-origin rows are approved by definition (lineage_nodes_origin_approval
  -- constraint), so a rejection decision is only reflected on AI nodes.
  if new.status = 'approved' and new.approved_by is not null then
    update public.lineage_nodes
       set approval_status = 'approved',
           approved_by = new.approved_by,
           approved_at = coalesce(new.approved_at, now())
     where project_id = new.project_id
       and ref_table = 'references'
       and ref_id = new.id
       and approval_status <> 'approved';
  elsif new.status = 'rejected' then
    update public.lineage_nodes
       set approval_status = 'rejected',
           approved_by = new.approved_by,
           approved_at = null
     where project_id = new.project_id
       and ref_table = 'references'
       and ref_id = new.id
       and origin = 'ai_suggestion'
       and approval_status <> 'rejected';
  elsif new.status = 'suggested' then
    -- Approval was reverted (for example the approver account was deleted).
    -- Only AI-suggestion nodes can be pending; human nodes stay approved.
    update public.lineage_nodes
       set approval_status = 'pending',
           approved_by = null,
           approved_at = null
     where project_id = new.project_id
       and ref_table = 'references'
       and ref_id = new.id
       and origin = 'ai_suggestion'
       and approval_status <> 'pending';
  end if;

  return new;
end;
$$;

create trigger references_record_lineage
  after insert or update of title, source_type, status, origin, approved_by, approved_at
  on public.references
  for each row execute function public.record_reference_lineage();

create trigger references_cleanup_lineage_on_delete
  after delete on public.references
  for each row execute function public.record_reference_lineage();

create function public.record_extracted_element_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref_node_id uuid;
  v_element_node_id uuid;
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.projects p where p.id = old.project_id) then
      return old; -- project cascade
    end if;
    delete from public.lineage_nodes
    where project_id = old.project_id
      and ref_table = 'extracted_elements'
      and ref_id = old.id;
    return old;
  end if;

  if not exists (select 1 from public.projects p where p.id = new.project_id)
     or not exists (select 1 from public.extracted_elements e where e.id = new.id) then
    return new; -- element/project was cascade-deleted; nothing to record
  end if;

  -- Ensure the reference node exists (idempotent; normally created by the
  -- references trigger). References created before this migration also get a
  -- node.
  select n.id into v_ref_node_id
  from public.lineage_nodes n
  where n.project_id = new.project_id
    and n.node_type = 'REFERENCE'
    and n.ref_table = 'references'
    and n.ref_id = new.reference_id
  order by n.created_at asc
  limit 1;

  if v_ref_node_id is null then
    insert into public.lineage_nodes
      (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
    select r.project_id, 'REFERENCE',
           left('Reference: ' || r.title, 300),
           'references', r.id, r.origin,
           coalesce(r.created_by, r.approved_by),
           jsonb_build_object('source_type', r.source_type, 'status', r.status, 'origin', r.origin)
    from public.references r where r.id = new.reference_id
    returning id into v_ref_node_id;
  end if;

  if v_ref_node_id is null then
    return new; -- reference is being cascaded away
  end if;

  select n.id into v_element_node_id
  from public.lineage_nodes n
  where n.project_id = new.project_id
    and n.node_type = 'EXTRACTED_ELEMENT'
    and n.ref_table = 'extracted_elements'
    and n.ref_id = new.id
  order by n.created_at asc
  limit 1;

  if v_element_node_id is null then
    insert into public.lineage_nodes
      (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
    values (
      new.project_id, 'EXTRACTED_ELEMENT',
      left('Extracted element: ' || new.label, 300),
      'extracted_elements', new.id, new.origin,
      coalesce(new.created_by, new.approved_by),
      jsonb_build_object(
        'reference_id', new.reference_id,
        'element_type', new.element_type,
        'origin', new.origin,
        'extraction_run_id', new.extraction_run_id
      )
    )
    returning id into v_element_node_id;
  end if;

  insert into public.lineage_edges
    (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
  values (
    new.project_id, v_element_node_id, v_ref_node_id, 'EXTRACTED_FROM', new.origin,
    coalesce(new.created_by, new.approved_by),
    jsonb_build_object('extracted_element_id', new.id, 'reference_id', new.reference_id)
  )
  on conflict (source_node_id, target_node_id, edge_type) do nothing;

  return new;
end;
$$;

create trigger extracted_elements_record_lineage
  after insert on public.extracted_elements
  for each row execute function public.record_extracted_element_lineage();

create trigger extracted_elements_cleanup_lineage_on_delete
  after delete on public.extracted_elements
  for each row execute function public.record_extracted_element_lineage();

create function public.record_element_transformation_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_element_node_id uuid;
  v_transformation_node_id uuid;
  v_element_label text;
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.projects p where p.id = old.project_id) then
      return old; -- project cascade
    end if;
    delete from public.lineage_nodes
    where project_id = old.project_id
      and ref_table = 'element_transformation_runs'
      and ref_id = old.id;
    return old;
  end if;

  if not exists (select 1 from public.projects p where p.id = new.project_id)
     or not exists (select 1 from public.element_transformation_runs r where r.id = new.id) then
    return new; -- run/project was cascade-deleted; nothing to record
  end if;

  select e.label into v_element_label
  from public.extracted_elements e where e.id = new.element_id;
  if v_element_label is null then
    return new; -- element is being cascaded away
  end if;

  select n.id into v_element_node_id
  from public.lineage_nodes n
  where n.project_id = new.project_id
    and n.node_type = 'EXTRACTED_ELEMENT'
    and n.ref_table = 'extracted_elements'
    and n.ref_id = new.element_id
  order by n.created_at asc
  limit 1;

  if v_element_node_id is null then
    return new; -- element lineage is recorded by its own trigger
  end if;

  insert into public.lineage_nodes
    (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
  values (
    new.project_id, 'TRANSFORMATION',
    left('AI transformation proposal for: ' || v_element_label, 300),
    'element_transformation_runs', new.id, 'ai_suggestion', new.created_by,
    jsonb_build_object(
      'element_id', new.element_id,
      'prompt_id', new.prompt_id,
      'prompt_version', new.prompt_version,
      'model_id', new.model_id,
      'request_group_id', new.request_group_id
    )
  )
  returning id into v_transformation_node_id;

  insert into public.lineage_edges
    (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
  values (
    new.project_id, v_element_node_id, v_transformation_node_id, 'TRANSFORMED_INTO',
    'ai_suggestion', new.created_by,
    jsonb_build_object('transformation_run_id', new.id, 'element_id', new.element_id)
  )
  on conflict (source_node_id, target_node_id, edge_type) do nothing;

  return new;
end;
$$;

create trigger element_transformation_runs_record_lineage
  after insert on public.element_transformation_runs
  for each row execute function public.record_element_transformation_lineage();

create trigger element_transformation_runs_cleanup_lineage_on_delete
  after delete on public.element_transformation_runs
  for each row execute function public.record_element_transformation_lineage();

revoke all on function public.protect_reference_extraction_mutation() from public, anon, authenticated;
revoke all on function public.protect_reference_discovery_run_mutation() from public, anon, authenticated;
revoke all on function public.protect_reference_suggestion_mutation() from public, anon, authenticated;
revoke all on function public.protect_element_transformation_run_mutation() from public, anon, authenticated;
revoke all on function public.record_reference_lineage() from public, anon, authenticated;
revoke all on function public.record_extracted_element_lineage() from public, anon, authenticated;
revoke all on function public.record_element_transformation_lineage() from public, anon, authenticated;
