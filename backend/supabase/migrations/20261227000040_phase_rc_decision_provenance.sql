-- KARSAVENA — 0040: RC audit follow-up — decision provenance & server timestamps
--
-- Continuation of the release-candidate integrity audit (migrations 0034–0039).
-- Rollback-only database probes against the 39-migration database confirmed
-- these remaining holes; this forward migration closes them. No historical
-- migration is modified.
--
-- 1. APPROVAL / VERIFICATION / VALIDATION FORGERY ON INSERT (High).
--    concepts and extracted_elements already required a fresh row to start
--    unapproved (0034 guard), but references, evidence_records and assumptions
--    could be INSERTed directly already approved / verified / validated
--    (self-attributed). All three now start in their initial state:
--      references.status = 'suggested', evidence_records.verification_status =
--      'unverified', assumptions.status = 'unverified', with every decision
--      column NULL. Decisions are recorded only by a later explicit UPDATE.
--
-- 2. DECISION TIMESTAMP FORGERY (Medium/High).
--    A session user could backdate or future-date approved_at / verified_at /
--    validated_at after the decision was recorded. A session decision now
--    stamps the decision timestamp with the database clock (now()); a
--    client-supplied timestamp can never be persisted by a session caller.
--
-- 3. DECISION RE-ATTRIBUTION (High).
--    An approved reference / verified evidence / validated assumption could be
--    re-attributed to a different editor by simply updating approved_by /
--    verified_by / validated_by (the new actor equalled auth.uid()). The
--    recorded decision actor is now immutable while the decision stands: a
--    different human must reset/reject first and record a new decision.
--
-- 4. SILENT UN-APPROVAL BY CLEARING THE ACTOR (High).
--    The "approver account deleted" / "verifier account deleted" / "validator
--    account deleted" branches fired for ANY update that nulled the actor,
--    letting a session silently revert an approved reference / verified
--    evidence / validated assumption. The branch now requires that the old
--    profile really no longer exists; otherwise the update is refused. An
--    approved reference can only return to 'suggested' by an edit of its
--    substantive content (invalidation) — never by a bare status bump.
--
-- 5. EVIDENCE LINK CHANGES ON VERIFIED EVIDENCE (Medium).
--    Repointing a verified evidence record to another evaluation / concept /
--    idea kept the verification; it now invalidates the verification exactly
--    like a substantive content edit (and refuses to unverify the last
--    verified evidence of a verified_fact evaluation). FK cascades from
--    deleting the linked row are not user edits and do not invalidate.
--    The lineage VALIDATED_BY edge now follows the link change.
--
-- 6. INVALIDATION DID NOT REACH LINEAGE / ACTIVITY (Medium).
--    The 0039 invalidation triggers run BEFORE UPDATE, but the AFTER triggers
--    that sync lineage/activity were column-scoped so an invalidation caused
--    by an edit outside those columns (e.g. summary, description, statement)
--    left the lineage node still "approved"/"verified" and wrote no activity.
--    The AFTER triggers now fire on every update and read the post-trigger
--    row.
--
-- 7. AI METADATA ON HUMAN CONTENT (Medium).
--    A session could INSERT human-origin concepts with forged generation_model
--    / prompt metadata, human extracted_elements linked to an AI extraction
--    run, manual blueprints carrying generation metadata / request_group_id /
--    corrected, or user_provided evaluations carrying a source_model. A new
--    insert-consistency trigger rejects those mismatches.
--
-- 8. REFERENCE SOURCE-SUGGESTION LINK (Medium).
--    references.source_suggestion_id could be repointed or nulled after
--    creation (changing the claimed AI provenance) and a human-origin
--    reference could carry a suggestion link. The link is now immutable (FK
--    cascade only when the suggestion row is gone) and origin-consistent.
--
-- 9. USER-WRITABLE SERVER TIMESTAMPS (Medium).
--    created_at / decided_at / source_generated_at could be backdated or
--    future-dated on INSERT and rewritten on UPDATE across content tables.
--    A shared trigger now assigns them from the database clock on INSERT and
--    refuses any change on UPDATE. (approved_at / verified_at / validated_at
--    are handled by the decision rules above.)
--
-- 10. CONCEPT GENERATION RPC INPUT VALIDATION (Medium).
--     persist_concept_generation() accepted any JSON input_sources / concept
--     payload from a direct RPC caller (only the AI usage attestation was
--     checked). The RPC now validates the pinned version, that any referenced
--     problem/DNA analyses belong to the idea and are not rejected/revised,
--     and that every referenced element belongs to the project and is either
--     human-created or human-approved when AI-extracted.

-- ---------------------------------------------------------------------------
-- 1. Decision timestamp & attribution rules — references
-- ---------------------------------------------------------------------------
create or replace function public.validate_reference_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  idea_project_id uuid;
  v_uid uuid := (select auth.uid());
  v_content_changed boolean;
  v_account_deleted boolean := false;
begin
  if tg_op = 'UPDATE' and new.project_id <> old.project_id then
    raise exception 'references cannot be moved between projects';
  end if;

  if tg_op = 'UPDATE' and new.origin <> old.origin then
    raise exception 'reference origin cannot be changed';
  end if;

  -- The AI-suggestion link is provenance: immutable once set (ON DELETE SET
  -- NULL from the suggestion row is the only way it may disappear).
  if tg_op = 'UPDATE' and new.source_suggestion_id is distinct from old.source_suggestion_id then
    if not (
      new.source_suggestion_id is null
      and old.source_suggestion_id is not null
      and not exists (
        select 1 from public.reference_suggestions s where s.id = old.source_suggestion_id
      )
    ) then
      raise exception 'reference source suggestion cannot be changed';
    end if;
  end if;

  if tg_op = 'INSERT'
     and new.origin = 'human'
     and new.source_suggestion_id is not null then
    raise exception 'human references must not link an AI suggestion';
  end if;

  -- Approver account deleted: the approval loses its attributable approver
  -- and reverts. Any other nulling of approved_by is a silent un-approval.
  if tg_op = 'UPDATE'
     and new.status = 'approved'
     and new.approved_by is null
     and old.approved_by is not null
     and new.approved_at is not distinct from old.approved_at then
    if exists (select 1 from public.profiles p where p.id = old.approved_by) then
      raise exception 'reference approval must be recorded through the decision workflow';
    end if;
    new.status := 'suggested';
    new.approved_at := null;
    v_account_deleted := true;
  end if;

  -- Silent un-approval: an approved reference may only return to 'suggested'
  -- when its substantive content changed in this statement (the invalidation
  -- trigger) or the approver account was deleted — never by a bare status
  -- update.
  if tg_op = 'UPDATE'
     and old.status = 'approved'
     and new.status = 'suggested'
     and not v_account_deleted then
    v_content_changed :=
      new.title is distinct from old.title
      or new.source_type is distinct from old.source_type
      or new.source_url is distinct from old.source_url
      or new.author is distinct from old.author
      or new.publication is distinct from old.publication
      or new.published_at is distinct from old.published_at
      or new.summary is distinct from old.summary
      or new.relevance_explanation is distinct from old.relevance_explanation
      or (new.idea_id is distinct from old.idea_id
          and not (
            new.idea_id is null
            and old.idea_id is not null
            and not exists (select 1 from public.ideas i where i.id = old.idea_id)
          ));
    if not v_content_changed then
      raise exception 'reference approval can only be invalidated by editing its content or recording a decision';
    end if;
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

  -- The recorded approver must be the authenticated user (human decision).
  if new.approved_by is not null and v_uid is not null then
    if new.approved_by <> v_uid then
      raise exception 'reference approver must match the authenticated user';
    end if;
  end if;

  -- A recorded approver stays the approver while the approval stands; a
  -- different human must reject first and record a new decision.
  if tg_op = 'UPDATE'
     and old.approved_by is not null
     and new.approved_by is not null
     and new.approved_by <> old.approved_by then
    raise exception 'reference approver cannot be reassigned';
  end if;

  -- Approval metadata only exists for an approved reference: rejecting or
  -- reverting a reference clears the approver, and approver fields cannot be
  -- populated while the reference is not approved.
  if new.status <> 'approved'
     and (new.approved_by is not null or new.approved_at is not null) then
    raise exception 'reference approval metadata requires approved status';
  end if;

  -- References start pending; approval is an explicit decision, not an
  -- insert attribute.
  if tg_op = 'INSERT' and new.status <> 'suggested' then
    raise exception 'references must start unapproved; approve through the decision endpoint';
  end if;

  -- Decision timestamp is server-assigned: any session approval or repeat
  -- confirmation records the database clock, never a client-supplied value.
  if tg_op = 'UPDATE'
     and new.status = 'approved'
     and v_uid is not null
     and (old.status is distinct from 'approved'
          or new.approved_by is distinct from old.approved_by
          or new.approved_at is distinct from old.approved_at) then
    new.approved_at := now();
  end if;

  return new;
end;
$$;

revoke all on function public.validate_reference_links() from public, anon, authenticated;

drop trigger if exists references_validate_links on public.references;
create trigger references_validate_links
  before insert or update of project_id, idea_id, status, origin, approved_by,
    approved_at, source_suggestion_id
  on public.references
  for each row execute function public.validate_reference_links();

-- Reference approval invalidation now also covers re-linking the reference to
-- a different idea (a substantive grounding change), skipping the FK cascade
-- caused by deleting the idea.
create or replace function public.invalidate_reference_approval_on_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'approved'
     and (new.title is distinct from old.title
          or new.source_type is distinct from old.source_type
          or new.source_url is distinct from old.source_url
          or new.author is distinct from old.author
          or new.publication is distinct from old.publication
          or new.published_at is distinct from old.published_at
          or new.summary is distinct from old.summary
          or new.relevance_explanation is distinct from old.relevance_explanation
          or (new.idea_id is distinct from old.idea_id
              and not (
                new.idea_id is null
                and old.idea_id is not null
                and not exists (select 1 from public.ideas i where i.id = old.idea_id)
              ))) then
    new.status := 'suggested';
    new.approved_by := null;
    new.approved_at := null;
  end if;
  return new;
end;
$$;

revoke all on function public.invalidate_reference_approval_on_edit()
  from public, anon, authenticated;

drop trigger if exists references_approval_invalidate on public.references;
create trigger references_approval_invalidate
  before update of title, source_type, source_url, author, publication,
    published_at, summary, relevance_explanation, idea_id
  on public.references
  for each row execute function public.invalidate_reference_approval_on_edit();

-- ---------------------------------------------------------------------------
-- 2. Decision timestamp & attribution rules — evidence records
-- ---------------------------------------------------------------------------
create or replace function public.validate_evidence_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
  v_uid uuid := (select auth.uid());
  v_decision_changed boolean;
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
     and v_uid is not null
     and new.collected_by <> v_uid then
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

  -- New evidence starts unverified; verification is an explicit decision.
  if tg_op = 'INSERT' then
    if new.verification_status <> 'unverified'
       or new.verified_by is not null
       or new.verified_at is not null then
      raise exception 'evidence must start unverified; verify through the evidence decision workflow';
    end if;
  end if;

  -- Verifier account deleted: the record can no longer be a verified fact.
  -- Any other nulling of verified_by is a silent un-verification.
  if tg_op = 'UPDATE'
     and new.verification_status = 'verified'
     and new.verified_by is null
     and old.verified_by is not null
     and new.verified_at is not distinct from old.verified_at then
    if exists (select 1 from public.profiles p where p.id = old.verified_by) then
      raise exception 'evidence verification must be recorded through the evidence decision workflow';
    end if;
    new.verification_status := 'unverified';
    new.verified_at := null;
    return new;
  end if;

  -- A recorded verifier stays the verifier while the verification stands; a
  -- different human must reset/dispute first and record a new verification.
  if tg_op = 'UPDATE'
     and old.verification_status = 'verified'
     and new.verification_status = 'verified'
     and old.verified_by is not null
     and new.verified_by is not null
     and new.verified_by <> old.verified_by then
    raise exception 'evidence verifier cannot be reassigned';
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
    raise exception 'cannot unverify the last verified evidence of a verified_fact evaluation';
  end if;

  v_decision_changed :=
    tg_op = 'UPDATE'
    and (new.verification_status is distinct from old.verification_status
         or new.verified_by is distinct from old.verified_by
         or new.verified_at is distinct from old.verified_at);

  if new.verification_status <> 'verified' then
    new.verified_by := null;
    new.verified_at := null;
  else
    if new.verified_by is null then
      raise exception 'verified evidence requires a verifier';
    end if;
    if v_uid is not null and (tg_op = 'INSERT' or v_decision_changed) then
      -- Session decision: the verifier is the session user and the timestamp
      -- is the database clock (never client-supplied / backdated).
      if new.verified_by <> v_uid then
        raise exception 'evidence verifier must match the authenticated user';
      end if;
      new.verified_at := now();
    else
      if new.verified_at is null then
        raise exception 'verified evidence requires a verification timestamp';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.validate_evidence_record() from public, anon, authenticated;

-- Substantive edits AND link changes on verified evidence invalidate the
-- verification. FK cascades from deleted linked rows are not user edits.
create or replace function public.invalidate_evidence_verification_on_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.verification_status = 'verified'
     and (new.title is distinct from old.title
          or new.description is distinct from old.description
          or new.provenance is distinct from old.provenance
          or new.evidence_type is distinct from old.evidence_type
          or new.source_url is distinct from old.source_url
          or new.stance is distinct from old.stance
          or new.collected_at is distinct from old.collected_at
          or (new.evaluation_id is distinct from old.evaluation_id
              and not (
                new.evaluation_id is null
                and old.evaluation_id is not null
                and not exists (select 1 from public.evaluations ev where ev.id = old.evaluation_id)
              ))
          or (new.concept_id is distinct from old.concept_id
              and not (
                new.concept_id is null
                and old.concept_id is not null
                and not exists (select 1 from public.concepts c where c.id = old.concept_id)
              ))
          or (new.idea_id is distinct from old.idea_id
              and not (
                new.idea_id is null
                and old.idea_id is not null
                and not exists (select 1 from public.ideas i where i.id = old.idea_id)
              ))) then
    -- Editing the last verified evidence backing a verified_fact evaluation
    -- would leave the "verified fact" with no verified evidence. Refuse.
    if old.evaluation_id is not null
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
      raise exception 'cannot unverify the last verified evidence of a verified_fact evaluation';
    end if;
    new.verification_status := 'unverified';
    new.verified_by := null;
    new.verified_at := null;
  end if;
  return new;
end;
$$;

revoke all on function public.invalidate_evidence_verification_on_edit()
  from public, anon, authenticated;

drop trigger if exists evidence_records_verification_invalidate on public.evidence_records;
create trigger evidence_records_verification_invalidate
  before update of title, description, provenance, evidence_type, source_url,
    stance, collected_at, evaluation_id, concept_id, idea_id
  on public.evidence_records
  for each row execute function public.invalidate_evidence_verification_on_edit();

-- ---------------------------------------------------------------------------
-- 3. Decision timestamp & attribution rules — assumptions
-- ---------------------------------------------------------------------------
create or replace function public.validate_assumption()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
  v_uid uuid := (select auth.uid());
  v_decision_changed boolean;
begin
  if tg_op = 'UPDATE' and new.project_id <> old.project_id then
    raise exception 'assumptions cannot be moved between projects';
  end if;
  if tg_op = 'UPDATE' and new.origin is distinct from old.origin then
    raise exception 'assumption origin cannot be changed';
  end if;
  if tg_op = 'UPDATE'
     and new.created_by is distinct from old.created_by
     and new.created_by is not null then
    raise exception 'assumption author cannot be changed';
  end if;
  if (tg_op = 'INSERT' or new.created_by is distinct from old.created_by)
     and new.created_by is not null
     and v_uid is not null
     and new.created_by <> v_uid then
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

  -- Assumptions start unverified; validation is an explicit decision.
  if tg_op = 'INSERT' then
    if new.status <> 'unverified'
       or new.validated_by is not null
       or new.validated_at is not null
       or new.validation_rationale is not null
       or new.evidence_id is not null then
      raise exception 'assumptions must start unverified; validate through the validation workflow';
    end if;
  end if;

  -- Validator account deleted (FK SET NULL): revert to unverified so the
  -- consistency check holds. Any other nulling of validated_by is refused.
  if tg_op = 'UPDATE'
     and new.validated_by is null
     and old.validated_by is not null
     and new.status = old.status
     and new.validated_at is not distinct from old.validated_at then
    if exists (select 1 from public.profiles p where p.id = old.validated_by) then
      raise exception 'assumption validation must be recorded through the validation workflow';
    end if;
    new.status := 'unverified';
    new.validated_at := null;
    new.validation_rationale := null;
    new.evidence_id := null;
    return new;
  end if;

  -- A recorded validator stays the validator while the validation stands; a
  -- different human must reset first and record a new validation.
  if tg_op = 'UPDATE'
     and old.validated_by is not null
     and new.validated_by is not null
     and new.validated_by <> old.validated_by then
    raise exception 'assumption validator cannot be reassigned';
  end if;

  v_decision_changed :=
    tg_op = 'UPDATE'
    and (new.status is distinct from old.status
         or new.validated_by is distinct from old.validated_by
         or new.validated_at is distinct from old.validated_at
         or new.validation_rationale is distinct from old.validation_rationale
         or new.evidence_id is distinct from old.evidence_id);

  if new.status = 'unverified' then
    new.validated_by := null;
    new.validated_at := null;
    new.validation_rationale := null;
    new.evidence_id := null;
  else
    if new.validated_by is null then
      raise exception 'assumption validation requires a validator';
    end if;
    if new.validation_rationale is null
       or char_length(btrim(new.validation_rationale)) < 1 then
      raise exception 'assumption validation requires a rationale';
    end if;
    if v_uid is not null and v_decision_changed then
      -- Session decision: the validator is the session user and the timestamp
      -- is the database clock (never client-supplied / backdated).
      if new.validated_by <> v_uid then
        raise exception 'assumption validator must match the authenticated user';
      end if;
      new.validated_at := now();
    elsif new.validated_at is null then
      new.validated_at := now();
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.validate_assumption() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Lineage / activity sync after invalidation edits
-- ---------------------------------------------------------------------------
-- The 0039 BEFORE triggers can change status / verification_status on an
-- update whose column list does not name those columns. Column-scoped AFTER
-- triggers therefore missed the invalidation; recreate the affected triggers
-- on every UPDATE.

drop trigger if exists references_record_lineage on public.references;
create trigger references_record_lineage
  after insert or update on public.references
  for each row execute function public.record_reference_lineage();

drop trigger if exists references_record_update_activity on public.references;
create trigger references_record_update_activity
  after update on public.references
  for each row execute function public.activity_on_reference_update();

drop trigger if exists evidence_records_record_lineage on public.evidence_records;
create trigger evidence_records_record_lineage
  after insert or update on public.evidence_records
  for each row execute function public.record_evidence_lineage();

drop trigger if exists evidence_records_record_update_activity on public.evidence_records;
create trigger evidence_records_record_update_activity
  after update on public.evidence_records
  for each row execute function public.activity_on_evidence_update();

drop trigger if exists assumptions_record_update_activity on public.assumptions;
create trigger assumptions_record_update_activity
  after update on public.assumptions
  for each row execute function public.activity_on_assumption_update();

-- Evidence lineage: follow evaluation/concept link changes and drop the stale
-- VALIDATED_BY edge when the source link changes.
create or replace function public.record_evidence_lineage()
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

  -- Remove VALIDATED_BY edges that no longer match the current link.
  delete from public.lineage_edges le
  where le.project_id = new.project_id
    and le.edge_type = 'VALIDATED_BY'
    and le.target_node_id = v_node_id
    and (v_source_node is null or le.source_node_id <> v_source_node);

  if v_source_node is not null then
    insert into public.lineage_edges
      (project_id, source_node_id, target_node_id, edge_type, origin, actor_id, metadata)
    values (
      new.project_id, v_source_node, v_node_id, 'VALIDATED_BY', 'human',
      new.collected_by,
      jsonb_build_object('evidence_id', new.id, 'stance', new.stance)
    )
    on conflict (source_node_id, target_node_id, edge_type) do update
      set metadata = excluded.metadata;
  end if;

  return new;
end;
$$;

revoke all on function public.record_evidence_lineage() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Origin-consistency on INSERT — AI metadata on human content
-- ---------------------------------------------------------------------------
create function public.enforce_content_origin_consistency()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'concepts' then
    if new.origin = 'human'
       and (new.generation_model is not null
            or new.generation_prompt_version is not null
            or new.generation_instructions is not null
            or new.generation_run_id is not null) then
      raise exception 'human concepts must not carry AI generation metadata';
    end if;
  elsif tg_table_name = 'extracted_elements' then
    if new.origin = 'human' and new.extraction_run_id is not null then
      raise exception 'human extracted elements must not carry AI extraction metadata';
    end if;
  elsif tg_table_name = 'blueprints' then
    if new.generation_type = 'manual'
       and (new.generation_model is not null
            or new.generation_prompt_version is not null
            or new.request_group_id is not null
            or new.corrected) then
      raise exception 'manual blueprints must not carry AI generation metadata';
    end if;
  elsif tg_table_name = 'evaluations' then
    if new.source_model is not null
       and new.data_classification in ('user_provided', 'assumption') then
      raise exception 'only AI prediction evaluations may carry a source model';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_content_origin_consistency()
  from public, anon, authenticated;

create trigger concepts_origin_consistency
  before insert on public.concepts
  for each row execute function public.enforce_content_origin_consistency();

create trigger extracted_elements_origin_consistency
  before insert on public.extracted_elements
  for each row execute function public.enforce_content_origin_consistency();

create trigger blueprints_origin_consistency
  before insert on public.blueprints
  for each row execute function public.enforce_content_origin_consistency();

create trigger evaluations_origin_consistency
  before insert on public.evaluations
  for each row execute function public.enforce_content_origin_consistency();

-- ---------------------------------------------------------------------------
-- 6. Server-assigned, immutable record timestamps
-- ---------------------------------------------------------------------------
create function public.protect_record_timestamps()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new := jsonb_populate_record(
      new,
      jsonb_build_object(
        'created_at', now(),
        'decided_at', now(),
        'source_generated_at', now()
      )
    );
    return new;
  end if;

  if (to_jsonb(new) ->> 'created_at') is distinct from (to_jsonb(old) ->> 'created_at') then
    raise exception 'record creation timestamp cannot be changed';
  end if;
  if (to_jsonb(new) ->> 'decided_at') is distinct from (to_jsonb(old) ->> 'decided_at') then
    raise exception 'decision timestamp cannot be changed';
  end if;
  if (to_jsonb(new) ->> 'source_generated_at') is distinct from (to_jsonb(old) ->> 'source_generated_at') then
    raise exception 'blueprint generation timestamp cannot be changed';
  end if;
  return new;
end;
$$;

revoke all on function public.protect_record_timestamps() from public, anon, authenticated;

create trigger profiles_protect_timestamps
  before insert or update on public.profiles
  for each row execute function public.protect_record_timestamps();
create trigger projects_protect_timestamps
  before insert or update on public.projects
  for each row execute function public.protect_record_timestamps();
create trigger project_members_protect_timestamps
  before insert or update on public.project_members
  for each row execute function public.protect_record_timestamps();
create trigger ideas_protect_timestamps
  before insert or update on public.ideas
  for each row execute function public.protect_record_timestamps();
create trigger concepts_protect_timestamps
  before insert or update on public.concepts
  for each row execute function public.protect_record_timestamps();
create trigger references_protect_timestamps
  before insert or update on public.references
  for each row execute function public.protect_record_timestamps();
create trigger extracted_elements_protect_timestamps
  before insert or update on public.extracted_elements
  for each row execute function public.protect_record_timestamps();
create trigger evaluation_criteria_protect_timestamps
  before insert or update on public.evaluation_criteria
  for each row execute function public.protect_record_timestamps();
create trigger evaluations_protect_timestamps
  before insert or update on public.evaluations
  for each row execute function public.protect_record_timestamps();
create trigger evidence_records_protect_timestamps
  before insert or update on public.evidence_records
  for each row execute function public.protect_record_timestamps();
create trigger assumptions_protect_timestamps
  before insert or update on public.assumptions
  for each row execute function public.protect_record_timestamps();
create trigger blueprints_protect_timestamps
  before insert or update on public.blueprints
  for each row execute function public.protect_record_timestamps();
create trigger decisions_protect_timestamps
  before insert or update on public.decisions
  for each row execute function public.protect_record_timestamps();
create trigger concept_selections_protect_timestamps
  before insert or update on public.concept_selections
  for each row execute function public.protect_record_timestamps();
create trigger concept_branches_protect_timestamps
  before insert or update on public.concept_branches
  for each row execute function public.protect_record_timestamps();
create trigger comments_protect_timestamps
  before insert or update on public.comments
  for each row execute function public.protect_record_timestamps();

-- ---------------------------------------------------------------------------
-- 7. Concept generation RPC: validate input_sources against the database
-- ---------------------------------------------------------------------------
create or replace function public.persist_concept_generation(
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
  v_sources jsonb := coalesce(p_input_sources, '{}'::jsonb);
  v_analysis_id uuid;
  v_analysis_type text;
  v_analysis_status text;
  v_element_id uuid;
  v_element_ok boolean;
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

  -- Input sources must match the pinned version and reference only valid,
  -- non-rejected analyses and usable elements of this project.
  if v_sources ? 'ideaVersionId'
     and nullif(v_sources ->> 'ideaVersionId', '') is not null
     and (v_sources ->> 'ideaVersionId') is distinct from p_idea_version_id::text then
    raise exception 'concept generation input version does not match the persisted version';
  end if;

  if v_sources ? 'problemAnalysisId'
     and nullif(v_sources ->> 'problemAnalysisId', '') is not null then
    select a.id, a.analysis_type, a.review_status
      into v_analysis_id, v_analysis_type, v_analysis_status
    from public.idea_analyses a
    where a.id::text = v_sources ->> 'problemAnalysisId';
    if v_analysis_id is null
       or v_analysis_type <> 'problem_identification'
       or v_analysis_status in ('rejected', 'revised')
       or not exists (
         select 1 from public.idea_analyses a
         where a.id = v_analysis_id and a.idea_id = p_idea_id and a.project_id = p_project_id
       ) then
      raise exception 'invalid concept generation input source: problem identification analysis';
    end if;
  end if;

  if v_sources ? 'dnaAnalysisId'
     and nullif(v_sources ->> 'dnaAnalysisId', '') is not null then
    select a.id, a.analysis_type, a.review_status
      into v_analysis_id, v_analysis_type, v_analysis_status
    from public.idea_analyses a
    where a.id::text = v_sources ->> 'dnaAnalysisId';
    if v_analysis_id is null
       or v_analysis_type <> 'idea_dna'
       or v_analysis_status in ('rejected', 'revised')
       or not exists (
         select 1 from public.idea_analyses a
         where a.id = v_analysis_id and a.idea_id = p_idea_id and a.project_id = p_project_id
       ) then
      raise exception 'invalid concept generation input source: idea DNA analysis';
    end if;
  end if;

  if v_sources ? 'elementIds'
     and jsonb_typeof(v_sources -> 'elementIds') = 'array' then
    for v_element_id in
      select (value)::uuid
      from jsonb_array_elements_text(v_sources -> 'elementIds')
      where value is not null and value <> ''
    loop
      select exists (
        select 1 from public.extracted_elements e
        where e.id = v_element_id
          and e.project_id = p_project_id
          and (e.origin = 'human' or e.approved_by is not null)
      ) into v_element_ok;
      if not v_element_ok then
        raise exception 'invalid concept generation input source: extracted element';
      end if;
    end loop;
  end if;

  insert into public.concept_generation_runs
    (project_id, idea_id, idea_version_id, created_by, prompt_id, prompt_version,
     model_id, request_group_id, corrected, validation_status, input_sources, output)
  values
    (p_project_id, p_idea_id, p_idea_version_id, v_uid, p_prompt_id, p_prompt_version,
     p_model_id, p_request_group_id, coalesce(p_corrected, false), 'schema_validated',
     v_sources, p_output)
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
