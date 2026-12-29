-- KARSAVENA — 0039: RC audit — approval/validation invalidation on substantive edit
--
-- Independent release-candidate audit finding (same class as the 0034
-- concept/element invalidation): editing the substance of an already-approved
-- reference, a validated assumption or a verified evidence record left the
-- prior human decision in place. The recorded human decision was made about
-- different content, so it must be invalidated when the content changes and
-- re-established by a new explicit human decision.
--
-- 1. references: a substantive edit of an approved reference reverts
--    status -> 'suggested' and clears approved_by/approved_at. The existing
--    record_reference_lineage trigger then moves an AI-suggestion lineage
--    node back to pending (human nodes stay approved by constraint) and the
--    activity trigger records reference.decision_changed with the editing
--    actor. The dedicated decision endpoint remains the only way to approve.
-- 2. assumptions: editing the statement of a validated assumption reverts
--    status -> 'unverified' and clears the validation metadata (validator,
--    timestamp, rationale, evidence link) via the existing validate_assumption
--    trigger.
-- 3. evidence_records: editing a verified record's substance (title,
--    description, provenance, evidence type, source URL, stance, collected
--    time) reverts verification_status -> 'unverified' and clears the
--    verifier. If it is the last verified evidence of a verified_fact
--    evaluation, the existing evidence_records_validate guard refuses the
--    edit (the verified_fact evaluation would lose its only verified
--    evidence) — the edit is rejected rather than silently keeping a stale
--    verification.
--
-- Triggers are column-scoped so the decision/verification paths (which only
-- touch status/approval/verification columns) never trigger invalidation.

-- ---------------------------------------------------------------------------
-- 1. References: approval invalidation on substantive edit
-- ---------------------------------------------------------------------------
create function public.invalidate_reference_approval_on_edit()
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
          or new.relevance_explanation is distinct from old.relevance_explanation) then
    new.status := 'suggested';
    new.approved_by := null;
    new.approved_at := null;
  end if;
  return new;
end;
$$;

create trigger references_approval_invalidate
  before update of title, source_type, source_url, author, publication,
    published_at, summary, relevance_explanation
  on public.references
  for each row execute function public.invalidate_reference_approval_on_edit();

revoke all on function public.invalidate_reference_approval_on_edit()
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Assumptions: validation invalidation on statement edit
-- ---------------------------------------------------------------------------
create function public.invalidate_assumption_validation_on_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status <> 'unverified' and new.statement is distinct from old.statement then
    new.status := 'unverified';
    new.validated_by := null;
    new.validated_at := null;
    new.validation_rationale := null;
    new.evidence_id := null;
  end if;
  return new;
end;
$$;

create trigger assumptions_validation_invalidate
  before update of statement on public.assumptions
  for each row execute function public.invalidate_assumption_validation_on_edit();

revoke all on function public.invalidate_assumption_validation_on_edit()
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Evidence: verification invalidation on substantive edit
-- ---------------------------------------------------------------------------
create function public.invalidate_evidence_verification_on_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Only a verification that existed BEFORE this statement is invalidated;
  -- a verification being recorded now (decideEvidence sets verification
  -- columns only, so this trigger does not fire for it) is never touched.
  if old.verification_status = 'verified'
     and (new.title is distinct from old.title
          or new.description is distinct from old.description
          or new.provenance is distinct from old.provenance
          or new.evidence_type is distinct from old.evidence_type
          or new.source_url is distinct from old.source_url
          or new.stance is distinct from old.stance
          or new.collected_at is distinct from old.collected_at) then
    -- Editing the last verified evidence backing a verified_fact evaluation
    -- would leave the "verified fact" with no verified evidence. Because this
    -- invalidation trigger fires after evidence_records_validate (trigger
    -- name order), the existing last-evidence guard there cannot see the
    -- invalidation; enforce the same rule here and refuse the edit.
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

create trigger evidence_records_verification_invalidate
  before update of title, description, provenance, evidence_type, source_url,
    stance, collected_at
  on public.evidence_records
  for each row execute function public.invalidate_evidence_verification_on_edit();

revoke all on function public.invalidate_evidence_verification_on_edit()
  from public, anon, authenticated;
