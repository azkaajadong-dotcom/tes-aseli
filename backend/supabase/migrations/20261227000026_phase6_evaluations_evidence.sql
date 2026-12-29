-- KARSAVENA — 0026: Phase 6 evaluation & evidence
--
-- Completes the evaluation and evidence systems on top of the existing
-- `evaluations` and `evidence_records` tables (0007) without losing their
-- provenance guarantees:
--
-- 1. evaluation_criteria: project-defined evaluation criteria (name,
--    description, optional evaluation type). Editable by editors; members read.
-- 2. evaluations additions: criterion_id (same project), idea_version_id
--    (connect a result to the exact idea version), validation_outcome.
--    Provenance rules enforced in the database:
--      * `data_classification = 'ai_prediction'` requires a source_model;
--      * `data_classification = 'verified_fact'` (without a source_model)
--        requires at least one human-VERIFIED evidence record attached to the
--        evaluation — an unverified observation can never be labelled a
--        verified fact;
--      * created_by must be the authenticated actor; source_model and the
--        project must not change after creation.
-- 3. evidence_records additions: stance ('supports' | 'contradicts' | 'mixed'
--    | 'unclear') to record contradictory as well as supporting evidence, and
--    idea_id. Verification identity is enforced: `verification_status =
--    'verified'` requires verified_by = the authenticated user and a
--    timestamp; non-verified statuses never carry verification metadata.
--    Deleting the verifier's account reverts the record to 'unverified'.
-- 4. assumptions: recorded assumptions with an explicit validation outcome
--    (unverified | supported | refuted | inconclusive). Validation always
--    records the human validator (validated_by / validated_at) and requires a
--    rationale; nobody can mark an assumption validated without an actor.
-- 5. Lineage: EVALUATION nodes (ref evaluations; ai_suggestion/pending when
--    the evaluation is an AI prediction with a source_model, human/approved
--    otherwise) linked DERIVED_FROM to their concept or idea-version node, and
--    EVIDENCE nodes (ref evidence_records) linked with VALIDATED_BY from the
--    evaluation (or concept) node they support or contradict. Nodes and edges
--    are removed when the backing row is deleted.
--
-- Grants: evaluation_criteria + assumptions are new editable tables (member
-- select; editor insert/update/delete, matching the existing 0010 baseline
-- for evaluations/evidence_records). No TRUNCATE/REFERENCES/TRIGGER.

-- ---------------------------------------------------------------------------
-- 1. Evaluation criteria
-- ---------------------------------------------------------------------------
create table public.evaluation_criteria (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  description text check (description is null or char_length(description) <= 2000),
  evaluation_type public.evaluation_type,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint evaluation_criteria_project_name_key unique (project_id, name)
);

create index evaluation_criteria_project_idx on public.evaluation_criteria (project_id);

create trigger evaluation_criteria_set_updated_at
  before update on public.evaluation_criteria
  for each row execute function public.set_updated_at();

alter table public.evaluation_criteria enable row level security;
alter table public.evaluation_criteria force row level security;

create policy "evaluation_criteria_select_member"
  on public.evaluation_criteria for select to authenticated
  using (private.is_project_member(project_id));

create policy "evaluation_criteria_insert_editor"
  on public.evaluation_criteria for insert to authenticated
  with check (private.can_edit_project(project_id));

create policy "evaluation_criteria_update_editor"
  on public.evaluation_criteria for update to authenticated
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

create policy "evaluation_criteria_delete_editor"
  on public.evaluation_criteria for delete to authenticated
  using (private.can_edit_project(project_id));

revoke all on table public.evaluation_criteria from anon, public, authenticated;
grant select, insert, update, delete on table public.evaluation_criteria to authenticated;
grant all on table public.evaluation_criteria to service_role;

-- The actor recorded on a criterion must match the session user when present.
create function public.validate_evaluation_criterion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.project_id <> old.project_id then
    raise exception 'evaluation criteria cannot be moved between projects';
  end if;
  if (tg_op = 'INSERT' or new.created_by is distinct from old.created_by)
     and new.created_by is not null
     and (select auth.uid()) is not null
     and new.created_by <> (select auth.uid()) then
    raise exception 'evaluation criterion actor must match the authenticated user';
  end if;
  return new;
end;
$$;

create trigger evaluation_criteria_validate
  before insert or update on public.evaluation_criteria
  for each row execute function public.validate_evaluation_criterion();

-- ---------------------------------------------------------------------------
-- 2. Evaluations: criteria link, idea version, validation outcome and
--    provenance guarantees
-- ---------------------------------------------------------------------------
alter table public.evaluations
  add column if not exists criterion_id uuid
    references public.evaluation_criteria (id) on delete set null,
  add column if not exists idea_version_id uuid
    references public.idea_versions (id) on delete set null,
  add column if not exists validation_outcome text
    check (validation_outcome is null or validation_outcome in
      ('validated', 'partially_validated', 'invalidated', 'inconclusive')),
  add column if not exists source_url text
    check (source_url is null or source_url ~* '^https?://');

create index if not exists evaluations_criterion_id_idx on public.evaluations (criterion_id);
create index if not exists evaluations_idea_version_id_idx on public.evaluations (idea_version_id);

-- An AI prediction is only meaningful with the model that produced it.
alter table public.evaluations
  add constraint evaluations_ai_prediction_requires_source
  check (data_classification <> 'ai_prediction' or source_model is not null);

create function public.validate_evaluation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
  v_idea uuid;
begin
  if tg_op = 'UPDATE' and new.project_id <> old.project_id then
    raise exception 'evaluations cannot be moved between projects';
  end if;
  if tg_op = 'UPDATE' and new.source_model is distinct from old.source_model then
    raise exception 'evaluation source model cannot be changed';
  end if;
  if tg_op = 'UPDATE'
     and new.created_by is distinct from old.created_by
     and new.created_by is not null then
    raise exception 'evaluation actor cannot be changed';
  end if;
  if (tg_op = 'INSERT' or new.created_by is distinct from old.created_by)
     and new.created_by is not null
     and (select auth.uid()) is not null
     and new.created_by <> (select auth.uid()) then
    raise exception 'evaluation actor must match the authenticated user';
  end if;

  if new.concept_id is not null then
    select c.project_id into v_project from public.concepts c where c.id = new.concept_id;
    if v_project is null or v_project <> new.project_id then
      raise exception 'evaluation concept is not available in this project';
    end if;
  end if;

  if new.idea_id is not null then
    select i.project_id into v_project from public.ideas i where i.id = new.idea_id;
    if v_project is null or v_project <> new.project_id then
      raise exception 'evaluation idea is not available in this project';
    end if;
  end if;

  if new.criterion_id is not null then
    select ec.project_id into v_project from public.evaluation_criteria ec where ec.id = new.criterion_id;
    if v_project is null or v_project <> new.project_id then
      raise exception 'evaluation criterion is not available in this project';
    end if;
  end if;

  if new.idea_version_id is not null then
    select i.project_id, i.id into v_project, v_idea
    from public.idea_versions iv
    join public.ideas i on i.id = iv.idea_id
    where iv.id = new.idea_version_id;
    if v_project is null or v_project <> new.project_id then
      raise exception 'evaluation idea version is not available in this project';
    end if;
    if new.idea_id is not null and new.idea_id <> v_idea then
      raise exception 'evaluation idea version does not belong to this idea';
    end if;
    if new.idea_id is null then
      new.idea_id := v_idea; -- connect the result to the version's idea
    end if;
  end if;

  -- A verified fact must be backed by at least one human-verified evidence
  -- record attached to this evaluation. (AI predictions are handled by the
  -- evaluations_ai_not_verified check constraint: let it report first.)
  -- On INSERT no evidence record can reference the evaluation yet, so a
  -- verified_fact must be created as user_provided/assumption and reclassified
  -- once verified evidence is attached.
  if new.data_classification = 'verified_fact' and new.source_model is null then
    if tg_op = 'INSERT' then
      raise exception 'verified_fact evaluations must be created as user_provided or assumption, then reclassified after verified evidence is attached';
    end if;
    if not exists (
      select 1 from public.evidence_records e
      where e.evaluation_id = new.id
        and e.verification_status = 'verified'
    ) then
      raise exception 'verified_fact requires at least one verified evidence record for this evaluation';
    end if;
  end if;

  return new;
end;
$$;

create trigger evaluations_validate
  before insert or update on public.evaluations
  for each row execute function public.validate_evaluation();

-- ---------------------------------------------------------------------------
-- 3. Evidence: stance, idea link, verification identity
-- ---------------------------------------------------------------------------
alter table public.evidence_records
  add column if not exists stance text not null default 'unclear'
    check (stance in ('supports', 'contradicts', 'mixed', 'unclear')),
  add column if not exists idea_id uuid references public.ideas (id) on delete set null;

create index if not exists evidence_records_idea_id_idx on public.evidence_records (idea_id);
create index if not exists evidence_records_stance_idx on public.evidence_records (stance);

create function public.validate_evidence_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
begin
  if tg_op = 'UPDATE' and new.project_id <> old.project_id then
    raise exception 'evidence records cannot be moved between projects';
  end if;
  if tg_op = 'UPDATE'
     and new.collected_by is distinct from old.collected_by
     and new.collected_by is not null then
    raise exception 'evidence collector cannot be changed';
  end if;
  if (tg_op = 'INSERT' or new.collected_by is distinct from old.collected_by)
     and new.collected_by is not null
     and (select auth.uid()) is not null
     and new.collected_by <> (select auth.uid()) then
    raise exception 'evidence collector must match the authenticated user';
  end if;

  if new.evaluation_id is not null then
    select e.project_id into v_project from public.evaluations e where e.id = new.evaluation_id;
    if v_project is null or v_project <> new.project_id then
      raise exception 'evidence evaluation is not available in this project';
    end if;
  end if;

  if new.concept_id is not null then
    select c.project_id into v_project from public.concepts c where c.id = new.concept_id;
    if v_project is null or v_project <> new.project_id then
      raise exception 'evidence concept is not available in this project';
    end if;
  end if;

  if new.idea_id is not null then
    select i.project_id into v_project from public.ideas i where i.id = new.idea_id;
    if v_project is null or v_project <> new.project_id then
      raise exception 'evidence idea is not available in this project';
    end if;
  end if;

  -- Verifier account deleted: the record can no longer be a verified fact.
  if tg_op = 'UPDATE'
     and new.verification_status = 'verified'
     and new.verified_by is null
     and old.verified_by is not null
     and new.verified_at is not distinct from old.verified_at then
    new.verification_status := 'unverified';
    new.verified_at := null;
    return new;
  end if;

  -- A verified_fact evaluation must keep at least one verified evidence record:
  -- refuse to demote/unlink the last verified evidence backing it.
  if tg_op = 'UPDATE'
     and old.verification_status = 'verified'
     and (new.verification_status <> 'verified'
          or new.evaluation_id is distinct from old.evaluation_id)
     and old.evaluation_id is not null
     and exists (
       select 1 from public.evaluations ev
       where ev.id = old.evaluation_id
         and ev.data_classification = 'verified_fact'
         and ev.source_model is null
     )
     and not exists (
       select 1 from public.evidence_records e
       where e.evaluation_id = old.evaluation_id
         and e.id <> old.id
         and e.verification_status = 'verified'
     ) then
    -- The linked evaluation itself was deleted (project cascade) or is no
    -- longer verified_fact? Then the row above would not match. It matched,
    -- so the evaluation still relies on this evidence.
    raise exception 'cannot unverify the last verified evidence of a verified_fact evaluation';
  end if;

  if new.verification_status <> 'verified' then
    new.verified_by := null;
    new.verified_at := null;
  else
    if new.verified_at is null then
      raise exception 'verified evidence requires a verification timestamp';
    end if;
    if new.verified_by is null then
      raise exception 'verified evidence requires a verifier';
    end if;
    if (tg_op = 'INSERT' or old.verification_status is distinct from 'verified'
        or old.verified_by is distinct from new.verified_by)
       and (select auth.uid()) is not null
       and new.verified_by <> (select auth.uid()) then
      raise exception 'evidence verifier must match the authenticated user';
    end if;
  end if;

  return new;
end;
$$;

create trigger evidence_records_validate
  before insert or update on public.evidence_records
  for each row execute function public.validate_evidence_record();

create function public.protect_verified_evidence_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.projects p where p.id = old.project_id) then
    return old; -- project cascade
  end if;
  if old.verification_status = 'verified'
     and old.evaluation_id is not null
     and exists (
       select 1 from public.evaluations ev
       where ev.id = old.evaluation_id
         and ev.data_classification = 'verified_fact'
         and ev.source_model is null
     )
     and not exists (
       select 1 from public.evidence_records e
       where e.evaluation_id = old.evaluation_id
         and e.id <> old.id
         and e.verification_status = 'verified'
     ) then
    raise exception 'cannot delete the last verified evidence of a verified_fact evaluation';
  end if;
  return old;
end;
$$;

create trigger evidence_records_protect_verified_delete
  before delete on public.evidence_records
  for each row execute function public.protect_verified_evidence_delete();

-- ---------------------------------------------------------------------------
-- 4. Assumptions with explicit human validation outcomes
-- ---------------------------------------------------------------------------
create table public.assumptions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  idea_id uuid references public.ideas (id) on delete set null,
  concept_id uuid references public.concepts (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  statement text not null check (char_length(btrim(statement)) between 1 and 3000),
  origin public.lineage_origin not null default 'human',
  status text not null default 'unverified'
    check (status in ('unverified', 'supported', 'refuted', 'inconclusive')),
  validation_rationale text
    check (validation_rationale is null or char_length(validation_rationale) <= 3000),
  validated_by uuid references public.profiles (id) on delete set null,
  validated_at timestamptz,
  evidence_id uuid references public.evidence_records (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assumptions_validation_consistency check (
    status = 'unverified' or (validated_by is not null and validated_at is not null)
  )
);

create index assumptions_project_created_idx
  on public.assumptions (project_id, created_at desc);
create index assumptions_idea_id_idx on public.assumptions (idea_id);
create index assumptions_concept_id_idx on public.assumptions (concept_id);

create trigger assumptions_set_updated_at
  before update on public.assumptions
  for each row execute function public.set_updated_at();

alter table public.assumptions enable row level security;
alter table public.assumptions force row level security;

create policy "assumptions_select_member"
  on public.assumptions for select to authenticated
  using (private.is_project_member(project_id));

create policy "assumptions_insert_editor"
  on public.assumptions for insert to authenticated
  with check (private.can_edit_project(project_id));

create policy "assumptions_update_editor"
  on public.assumptions for update to authenticated
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

create policy "assumptions_delete_editor"
  on public.assumptions for delete to authenticated
  using (private.can_edit_project(project_id));

revoke all on table public.assumptions from anon, public, authenticated;
grant select, insert, update, delete on table public.assumptions to authenticated;
grant all on table public.assumptions to service_role;

create function public.validate_assumption()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
begin
  if tg_op = 'UPDATE' and new.project_id <> old.project_id then
    raise exception 'assumptions cannot be moved between projects';
  end if;
  if tg_op = 'UPDATE'
     and new.created_by is distinct from old.created_by
     and new.created_by is not null then
    raise exception 'assumption author cannot be changed';
  end if;
  if (tg_op = 'INSERT' or new.created_by is distinct from old.created_by)
     and new.created_by is not null
     and (select auth.uid()) is not null
     and new.created_by <> (select auth.uid()) then
    raise exception 'assumption author must match the authenticated user';
  end if;

  if new.idea_id is not null then
    select i.project_id into v_project from public.ideas i where i.id = new.idea_id;
    if v_project is null or v_project <> new.project_id then
      raise exception 'assumption idea is not available in this project';
    end if;
  end if;

  if new.concept_id is not null then
    select c.project_id into v_project from public.concepts c where c.id = new.concept_id;
    if v_project is null or v_project <> new.project_id then
      raise exception 'assumption concept is not available in this project';
    end if;
  end if;

  if new.evidence_id is not null then
    select e.project_id into v_project from public.evidence_records e where e.id = new.evidence_id;
    if v_project is null or v_project <> new.project_id then
      raise exception 'assumption evidence is not available in this project';
    end if;
  end if;

  -- Validator account deleted (FK SET NULL): revert to unverified so the
  -- consistency check holds and no unattributed validation remains.
  if tg_op = 'UPDATE'
     and new.validated_by is null
     and old.validated_by is not null
     and new.status = old.status
     and new.validated_at is not distinct from old.validated_at then
    new.status := 'unverified';
    new.validated_at := null;
    return new;
  end if;

  if new.status = 'unverified' then
    new.validated_by := null;
    new.validated_at := null;
    new.validation_rationale := null;
    new.evidence_id := null;
  else
    if new.validated_at is null then
      new.validated_at := now();
    end if;
    if new.validated_by is null then
      raise exception 'assumption validation requires a validator';
    end if;
    if new.validation_rationale is null
       or char_length(btrim(new.validation_rationale)) < 1 then
      raise exception 'assumption validation requires a rationale';
    end if;
    if (tg_op = 'INSERT' or old.status is distinct from new.status
        or old.validated_by is distinct from new.validated_by)
       and (select auth.uid()) is not null
       and new.validated_by <> (select auth.uid()) then
      raise exception 'assumption validator must match the authenticated user';
    end if;
  end if;

  return new;
end;
$$;

create trigger assumptions_validate
  before insert or update on public.assumptions
  for each row execute function public.validate_assumption();

-- ---------------------------------------------------------------------------
-- 5. Lineage: EVALUATION and EVIDENCE nodes
-- ---------------------------------------------------------------------------
-- Ensure a CONCEPT lineage node exists for a concept (human concepts created
-- through the API do not otherwise get one). Mirrors the concept's origin.
create function public.ensure_concept_lineage_node(p_project_id uuid, p_concept_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_node_id uuid;
  v_concept public.concepts%rowtype;
begin
  select id into v_node_id from public.lineage_nodes
  where project_id = p_project_id
    and node_type = 'CONCEPT'
    and ref_table = 'concepts'
    and ref_id = p_concept_id
  order by created_at asc
  limit 1;
  if v_node_id is not null then
    return v_node_id;
  end if;

  select * into v_concept from public.concepts where id = p_concept_id;
  if not found or v_concept.project_id <> p_project_id then
    return null;
  end if;

  insert into public.lineage_nodes
    (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
  values (
    p_project_id, 'CONCEPT',
    left(coalesce(case when v_concept.origin = 'ai_suggestion' then 'AI concept: ' else 'Concept: ' end, '') || v_concept.title, 300),
    'concepts', v_concept.id, v_concept.origin,
    coalesce(v_concept.created_by, v_concept.approved_by),
    jsonb_build_object('idea_id', v_concept.idea_id, 'origin', v_concept.origin)
  )
  returning id into v_node_id;

  return v_node_id;
end;
$$;

-- Ensure an IDEA VERSION lineage node exists for the RAW_IDEA reference.
create function public.ensure_idea_version_lineage_node(p_project_id uuid, p_version_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_node_id uuid;
  v_version public.idea_versions%rowtype;
begin
  select id into v_node_id from public.lineage_nodes
  where project_id = p_project_id
    and node_type = 'RAW_IDEA'
    and ref_table = 'idea_versions'
    and ref_id = p_version_id
  order by created_at asc
  limit 1;
  if v_node_id is not null then
    return v_node_id;
  end if;

  select * into v_version from public.idea_versions where id = p_version_id;
  if not found then
    return null;
  end if;

  insert into public.lineage_nodes
    (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
  values (
    p_project_id, 'RAW_IDEA',
    left('Idea version ' || v_version.version_number::text || ': ' || coalesce(v_version.title, 'Untitled'), 300),
    'idea_versions', v_version.id, 'human',
    v_version.created_by,
    jsonb_build_object('idea_id', v_version.idea_id, 'version_number', v_version.version_number)
  )
  returning id into v_node_id;

  return v_node_id;
end;
$$;

create function public.record_evaluation_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_node_id uuid;
  v_origin public.lineage_origin;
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
      and ref_table = 'evaluations'
      and ref_id = old.id;
    return old;
  end if;

  -- A queued FK SET NULL update (for example when a profile is deleted) can
  -- fire after the project cascade already removed the row/project. Never
  -- try to record lineage for a row or project that no longer exists.
  if not exists (select 1 from public.projects p where p.id = new.project_id)
     or not exists (select 1 from public.evaluations e where e.id = new.id) then
    return new;
  end if;

  v_origin := case when new.source_model is not null then 'ai_suggestion'::public.lineage_origin
                   else 'human'::public.lineage_origin end;
  v_label := left(
    (case when new.source_model is not null then 'AI evaluation suggestion: ' else 'Evaluation: ' end)
      || coalesce(new.title, 'Untitled'),
    300
  );
  v_metadata := jsonb_build_object(
    'evaluation_type', new.evaluation_type,
    'data_classification', new.data_classification,
    'criterion_id', new.criterion_id,
    'concept_id', new.concept_id,
    'idea_id', new.idea_id,
    'idea_version_id', new.idea_version_id,
    'source_model', new.source_model,
    'validation_outcome', new.validation_outcome,
    'score', new.score
  );

  select n.id into v_node_id
  from public.lineage_nodes n
  where n.project_id = new.project_id
    and n.ref_table = 'evaluations'
    and n.ref_id = new.id
  order by n.created_at asc
  limit 1;

  if v_node_id is null then
    insert into public.lineage_nodes
      (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
    values (
      new.project_id, 'EVALUATION', v_label, 'evaluations', new.id,
      v_origin, new.created_by, v_metadata
    )
    returning id into v_node_id;
  else
    update public.lineage_nodes
       set label = v_label,
           metadata = v_metadata
     where id = v_node_id;
  end if;

  -- Link the evaluation to the concept it evaluates (or the pinned idea
  -- version). The edge mirrors the node's origin (AI predictions stay
  -- ai_suggestion/pending; human evaluations are approved edges).
  if new.concept_id is not null then
    v_concept_node := public.ensure_concept_lineage_node(new.project_id, new.concept_id);
    if v_concept_node is not null then
      insert into public.lineage_edges
        (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
      values (
        new.project_id, v_node_id, v_concept_node, 'DERIVED_FROM', v_origin,
        new.created_by, jsonb_build_object('evaluation_id', new.id)
      )
      on conflict (source_node_id, target_node_id, edge_type) do nothing;
    end if;
  else
    v_idea_version := new.idea_version_id;
    if v_idea_version is null and new.idea_id is not null then
      select iv.id into v_idea_version
      from public.idea_versions iv
      where iv.idea_id = new.idea_id
      order by iv.version_number desc
      limit 1;
    end if;
    if v_idea_version is not null then
      v_version_node := public.ensure_idea_version_lineage_node(new.project_id, v_idea_version);
      if v_version_node is not null then
        insert into public.lineage_edges
          (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
        values (
          new.project_id, v_node_id, v_version_node, 'DERIVED_FROM', v_origin,
          new.created_by, jsonb_build_object('evaluation_id', new.id)
        )
        on conflict (source_node_id, target_node_id, edge_type) do nothing;
      end if;
    end if;
  end if;

  return new;
end;
$$;

create trigger evaluations_record_lineage
  after insert or update of title, evaluation_type, data_classification, criterion_id,
    concept_id, idea_id, idea_version_id, validation_outcome, score
  on public.evaluations
  for each row execute function public.record_evaluation_lineage();

create trigger evaluations_cleanup_lineage_on_delete
  after delete on public.evaluations
  for each row execute function public.record_evaluation_lineage();

create function public.record_evidence_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_node_id uuid;
  v_eval_node uuid;
  v_concept_node uuid;
  v_source_node uuid;
  v_label text;
  v_metadata jsonb;
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.projects p where p.id = old.project_id) then
      return old; -- project cascade
    end if;
    delete from public.lineage_nodes
    where project_id = old.project_id
      and ref_table = 'evidence_records'
      and ref_id = old.id;
    return old;
  end if;

  -- See record_evaluation_lineage: never record lineage for a row or project
  -- that a cascade has already removed (queued FK SET NULL updates).
  if not exists (select 1 from public.projects p where p.id = new.project_id)
     or not exists (select 1 from public.evidence_records e where e.id = new.id) then
    return new;
  end if;

  v_label := left('Evidence: ' || coalesce(new.title, 'Untitled'), 300);
  v_metadata := jsonb_build_object(
    'evidence_type', new.evidence_type,
    'stance', new.stance,
    'verification_status', new.verification_status,
    'evaluation_id', new.evaluation_id,
    'concept_id', new.concept_id,
    'idea_id', new.idea_id
  );

  select n.id into v_node_id
  from public.lineage_nodes n
  where n.project_id = new.project_id
    and n.ref_table = 'evidence_records'
    and n.ref_id = new.id
  order by n.created_at asc
  limit 1;

  if v_node_id is null then
    insert into public.lineage_nodes
      (project_id, node_type, label, ref_table, ref_id, origin, actor_id, metadata)
    values (
      new.project_id, 'EVIDENCE', v_label, 'evidence_records', new.id,
      'human', new.collected_by, v_metadata
    )
    returning id into v_node_id;
  else
    update public.lineage_nodes
       set label = v_label,
           metadata = v_metadata
     where id = v_node_id;
  end if;

  -- Evidence validates (supports / contradicts / ...) the evaluation it is
  -- attached to, else the concept. Edge: EVALUATION/CONCEPT --VALIDATED_BY-->
  -- EVIDENCE. Evidence is always human-recorded so the edge is human.
  v_source_node := null;
  if new.evaluation_id is not null then
    select n.id into v_eval_node
    from public.lineage_nodes n
    where n.project_id = new.project_id
      and n.ref_table = 'evaluations'
      and n.ref_id = new.evaluation_id
    order by n.created_at asc
    limit 1;
    v_source_node := v_eval_node;
  elsif new.concept_id is not null then
    v_concept_node := public.ensure_concept_lineage_node(new.project_id, new.concept_id);
    v_source_node := v_concept_node;
  end if;

  if v_source_node is not null then
    insert into public.lineage_edges
      (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
    values (
      new.project_id, v_source_node, v_node_id, 'VALIDATED_BY', 'human',
      new.collected_by,
      jsonb_build_object('evidence_id', new.id, 'stance', new.stance)
    )
    on conflict (source_node_id, target_node_id, edge_type) do nothing;
  end if;

  return new;
end;
$$;

create trigger evidence_records_record_lineage
  after insert or update of title, stance, evidence_type, verification_status,
    evaluation_id, concept_id, idea_id
  on public.evidence_records
  for each row execute function public.record_evidence_lineage();

create trigger evidence_records_cleanup_lineage_on_delete
  after delete on public.evidence_records
  for each row execute function public.record_evidence_lineage();

-- ---------------------------------------------------------------------------
-- 6. Dependent-history deletion guards include evaluations/evidence/assumptions
-- ---------------------------------------------------------------------------
create or replace function public.protect_concept_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.projects p where p.id = old.project_id) then
    return old; -- project cascade
  end if;

  if exists (select 1 from public.concept_branches b
             where b.source_concept_id = old.id or b.target_concept_id = old.id)
     or exists (select 1 from public.concepts c where c.parent_concept_id = old.id)
     or exists (select 1 from public.decisions d where d.concept_id = old.id)
     or exists (select 1 from public.concept_selections s where s.concept_id = old.id)
     or exists (select 1 from public.evaluations e where e.concept_id = old.id)
     or exists (select 1 from public.evidence_records ev where ev.concept_id = old.id)
     or exists (select 1 from public.assumptions a where a.concept_id = old.id) then
    raise exception 'concept has dependent history and cannot be deleted; archive it instead';
  end if;

  return old;
end;
$$;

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
     or exists (select 1 from public.idea_analyses a where a.idea_id = old.id)
     or exists (select 1 from public.assumptions asm where asm.idea_id = old.id) then
    raise exception 'idea has dependent history and cannot be deleted; archive it instead';
  end if;

  return old;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Trigger function execute grants
-- ---------------------------------------------------------------------------
revoke all on function public.validate_evaluation_criterion() from public, anon, authenticated;
revoke all on function public.validate_evaluation() from public, anon, authenticated;
revoke all on function public.validate_evidence_record() from public, anon, authenticated;
revoke all on function public.protect_verified_evidence_delete() from public, anon, authenticated;
revoke all on function public.validate_assumption() from public, anon, authenticated;
revoke all on function public.record_evaluation_lineage() from public, anon, authenticated;
revoke all on function public.record_evidence_lineage() from public, anon, authenticated;
revoke all on function public.ensure_concept_lineage_node(uuid, uuid) from public, anon;
revoke all on function public.ensure_idea_version_lineage_node(uuid, uuid) from public, anon;
