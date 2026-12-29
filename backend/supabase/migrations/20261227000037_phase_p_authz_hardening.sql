-- KARSAVENA — 0037: Phase P authorization & attribution hardening
--
-- Closes gaps confirmed by rollback-safe probes against the Data API
-- (authenticated role, direct PostgREST table access). The HTTP services
-- already enforced these rules; the database did not, so a signed-in editor
-- or admin could bypass them by calling the Data API directly.
--
-- Findings fixed:
--  A. Membership management rules (lib/auth/membership-rules.ts) were only
--     enforced in the service. Direct updates let an admin promote an editor
--     to admin, demote/remove a peer admin, demote themselves, grant admin,
--     forge invited_by or rewrite a membership's user_id. A BEFORE
--     INSERT/UPDATE/DELETE trigger now enforces: only owner/admin manage
--     membership; a manager only manages targets strictly below their role;
--     only roles strictly below their own (never owner) are assignable; no
--     self-modification; invited_by must be the session user; membership
--     identity (project_id, user_id) is immutable. Privileged/service
--     contexts (auth.uid() is null: cascades, account deletion) are untouched.
--  B. Attribution columns were forgeable:
--     * INSERT with created_by/collected_by = another user (or NULL) was
--       accepted for references, evaluations, evidence_records, assumptions,
--       evaluation_criteria, blueprints, decisions and ideas.
--     * UPDATE could null or rewrite the creator/collector/decider on ideas,
--       references, evaluation_criteria, evaluations, evidence_records,
--       assumptions, blueprints and decisions (only concepts/extracted
--       elements were protected in 0034).
--     A generic `protect_attribution()` trigger requires the actor column to
--     equal auth.uid() on INSERT and keeps it immutable on UPDATE (allowing
--     only the FK cascade that nulls a deleted profile's id).
--  C. references: approved_by/approved_at could be populated while status was
--     not 'approved' (unattributed approval-like metadata). The approval
--     consistency rule is now enforced for all statuses in
--     validate_reference_links.
--  D. ideas: `created_by` was rewritable/nullable, `current_version` could be
--     set arbitrarily (breaking version numbering / lineage), and the legacy
--     `analysis*` columns were writable. New trigger
--     `ideas_verify_versioning` (runs after the snapshot trigger) requires
--     current_version to match the content-versioning outcome and freezes the
--     legacy analysis columns for session callers.
--  E. extracted_elements: `reference_id` could be repointed to another
--     reference in the same project, changing claimed source grounding.
--     protect_content_provenance now keeps reference_id immutable.
--  F. Hard-deleting ideas was allowed to editors by RLS
--     (`ideas_delete_editor`, can_edit_project) although the API policy is
--     owner-only (project:delete). The policy is replaced with
--     `ideas_delete_owner` (is_project_owner).
--  G. idea_analyses accepted direct INSERT from authenticated editors: a
--     client could fabricate an "AI" analysis row (arbitrary output/prompt/
--     model) and trigger lineage + activity without any provider call.
--     INSERT is revoked and the insert policy dropped; inserts now go through
--     the SECURITY DEFINER RPC `persist_idea_analysis` which re-checks editor
--     permission and same-project / same-idea-version links and records the
--     session user as created_by.

-- ---------------------------------------------------------------------------
-- A. Membership management rules enforced in the database
-- ---------------------------------------------------------------------------
create function public.enforce_membership_management()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_actor_role public.project_role;
  v_actor_rank integer;
  v_target_rank integer;
  v_new_rank integer;
begin
  -- Privileged contexts (service role, FK cascades from account deletion,
  -- owner-membership creation trigger) have no session user and are not
  -- interactive membership changes.
  if v_uid is null then
    return coalesce(new, old);
  end if;

  -- Project-deletion cascade: the owning project row is already gone when its
  -- memberships are removed (mirrors protect_project_owner_membership).
  if tg_op = 'DELETE'
     and not exists (select 1 from public.projects p where p.id = old.project_id) then
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.role = 'owner' then
      -- The owner membership is created with the project by its owner.
      if new.user_id <> v_uid then
        raise exception 'the owner role cannot be assigned';
      end if;
      if new.invited_by is not null and new.invited_by <> v_uid then
        raise exception 'membership inviter must match the authenticated user';
      end if;
      return new;
    end if;

    if new.user_id = v_uid then
      raise exception 'you cannot add yourself as a project member';
    end if;

    select pm.role into v_actor_role
    from public.project_members pm
    where pm.project_id = new.project_id and pm.user_id = v_uid;
    v_actor_rank := case v_actor_role
      when 'owner' then 4 when 'admin' then 3 when 'editor' then 2 when 'viewer' then 1 else 0 end;
    if v_actor_rank < 3 then
      raise exception 'only project owners and admins can manage members';
    end if;

    v_new_rank := case new.role
      when 'owner' then 4 when 'admin' then 3 when 'editor' then 2 when 'viewer' then 1 else 0 end;
    if new.role = 'owner' or v_new_rank >= v_actor_rank then
      raise exception 'you cannot assign this role';
    end if;

    if new.invited_by is not null and new.invited_by <> v_uid then
      raise exception 'membership inviter must match the authenticated user';
    end if;
    return new;
  end if;

  -- UPDATE / DELETE: identity is immutable.
  if tg_op = 'UPDATE' then
    if new.project_id <> old.project_id or new.user_id <> old.user_id then
      raise exception 'membership identity cannot be changed';
    end if;
    if new.invited_by is distinct from old.invited_by then
      raise exception 'membership inviter cannot be changed';
    end if;
  end if;

  if old.user_id = v_uid then
    raise exception 'you cannot change your own membership role';
  end if;
  if old.role = 'owner' then
    raise exception 'the project owner membership cannot be modified';
  end if;

  select pm.role into v_actor_role
  from public.project_members pm
  where pm.project_id = old.project_id and pm.user_id = v_uid;
  v_actor_rank := case v_actor_role
    when 'owner' then 4 when 'admin' then 3 when 'editor' then 2 when 'viewer' then 1 else 0 end;
  if v_actor_rank < 3 then
    raise exception 'only project owners and admins can manage members';
  end if;

  v_target_rank := case old.role
    when 'owner' then 4 when 'admin' then 3 when 'editor' then 2 when 'viewer' then 1 else 0 end;
  if v_target_rank >= v_actor_rank then
    raise exception 'you cannot manage a member with an equal or higher role';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  v_new_rank := case new.role
    when 'owner' then 4 when 'admin' then 3 when 'editor' then 2 when 'viewer' then 1 else 0 end;
  if new.role = 'owner' or v_new_rank >= v_actor_rank then
    raise exception 'you cannot assign this role';
  end if;
  return new;
end;
$$;

create trigger project_members_enforce_management
  before insert or update or delete on public.project_members
  for each row execute function public.enforce_membership_management();

revoke all on function public.enforce_membership_management() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- B. Attribution columns: session-bound on insert, immutable on update
-- ---------------------------------------------------------------------------
create function public.protect_attribution()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_column text;
  v_label text;
  v_old uuid;
  v_new uuid;
begin
  case tg_table_name
    when 'ideas' then v_column := 'created_by'; v_label := 'idea creator';
    when 'references' then v_column := 'created_by'; v_label := 'reference creator';
    when 'evaluation_criteria' then v_column := 'created_by'; v_label := 'evaluation criterion creator';
    when 'evaluations' then v_column := 'created_by'; v_label := 'evaluation creator';
    when 'evidence_records' then v_column := 'collected_by'; v_label := 'evidence collector';
    when 'assumptions' then v_column := 'created_by'; v_label := 'assumption creator';
    when 'blueprints' then v_column := 'created_by'; v_label := 'blueprint creator';
    when 'decisions' then v_column := 'decided_by'; v_label := 'decision actor';
    else
      raise exception 'unsupported attribution table %', tg_table_name;
  end case;

  if tg_op = 'INSERT' then
    v_new := (to_jsonb(new) ->> v_column)::uuid;
    if v_uid is not null and (v_new is null or v_new <> v_uid) then
      raise exception '% must match the authenticated user', v_label;
    end if;
    return new;
  end if;

  v_old := (to_jsonb(old) ->> v_column)::uuid;
  v_new := (to_jsonb(new) ->> v_column)::uuid;
  if v_new is distinct from v_old then
    -- Only the FK cascade from deleting a profile may null the actor.
    if not (
      v_new is null
      and v_old is not null
      and not exists (select 1 from public.profiles p where p.id = v_old)
    ) then
      raise exception '% cannot be changed', v_label;
    end if;
  end if;
  return new;
end;
$$;

create trigger ideas_protect_attribution
  before insert or update of created_by on public.ideas
  for each row execute function public.protect_attribution();

create trigger references_protect_attribution
  before insert or update of created_by on public.references
  for each row execute function public.protect_attribution();

create trigger evaluation_criteria_protect_attribution
  before insert or update of created_by on public.evaluation_criteria
  for each row execute function public.protect_attribution();

create trigger evaluations_protect_attribution
  before insert or update of created_by on public.evaluations
  for each row execute function public.protect_attribution();

create trigger evidence_records_protect_attribution
  before insert or update of collected_by on public.evidence_records
  for each row execute function public.protect_attribution();

create trigger assumptions_protect_attribution
  before insert or update of created_by on public.assumptions
  for each row execute function public.protect_attribution();

create trigger blueprints_protect_attribution
  before insert or update of created_by on public.blueprints
  for each row execute function public.protect_attribution();

create trigger decisions_protect_attribution
  before insert or update of decided_by on public.decisions
  for each row execute function public.protect_attribution();

revoke all on function public.protect_attribution() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- C. Reference approval metadata requires approved status
-- ---------------------------------------------------------------------------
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

  if tg_op = 'UPDATE' and new.origin <> old.origin then
    raise exception 'reference origin cannot be changed';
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

  -- The recorded approver must be the authenticated user (human decision).
  if new.approved_by is not null and (select auth.uid()) is not null then
    if new.approved_by <> (select auth.uid()) then
      raise exception 'reference approver must match the authenticated user';
    end if;
  end if;

  -- Approval metadata only exists for an approved reference: rejecting or
  -- reverting a reference clears the approver, and approver fields cannot be
  -- populated while the reference is not approved.
  if new.status <> 'approved'
     and (new.approved_by is not null or new.approved_at is not null) then
    raise exception 'reference approval metadata requires approved status';
  end if;

  return new;
end;
$$;

revoke all on function public.validate_reference_links() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- D. Ideas: versioning consistency + legacy analysis columns
-- ---------------------------------------------------------------------------
-- Trigger firing order is alphabetical: ideas_snapshot_version_on_update runs
-- before ideas_verify_versioning, so this sees the post-snapshot row.
create function public.ideas_verify_versioning()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_content_changed boolean;
  v_expected integer;
begin
  v_content_changed :=
    new.title is distinct from old.title
    or new.raw_idea is distinct from old.raw_idea
    or new.problem_description is distinct from old.problem_description
    or new.target_users is distinct from old.target_users;

  v_expected := case when v_content_changed then old.current_version + 1 else old.current_version end;
  if new.current_version is distinct from v_expected then
    raise exception 'idea current version is managed by content versioning';
  end if;

  -- The legacy single-slot analysis columns are never written by the API;
  -- analysis runs live in idea_analyses. Session callers cannot modify them.
  if (select auth.uid()) is not null
     and (new.analysis is distinct from old.analysis
          or new.analysis_model is distinct from old.analysis_model
          or new.analysis_prompt_version is distinct from old.analysis_prompt_version
          or new.analysis_generated_at is distinct from old.analysis_generated_at) then
    raise exception 'idea analysis columns are managed by the analysis pipeline';
  end if;

  return new;
end;
$$;

create trigger ideas_verify_versioning
  before update on public.ideas
  for each row execute function public.ideas_verify_versioning();

revoke all on function public.ideas_verify_versioning() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- E. Extracted element provenance: source reference is immutable
-- ---------------------------------------------------------------------------
create or replace function public.protect_content_provenance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'concepts' then
    if new.origin is distinct from old.origin
       or new.generation_model is distinct from old.generation_model
       or new.generation_prompt_version is distinct from old.generation_prompt_version
       or new.generation_instructions is distinct from old.generation_instructions
       or new.generation_run_id is distinct from old.generation_run_id then
      raise exception 'concept provenance cannot be changed';
    end if;
  elsif tg_table_name = 'extracted_elements' then
    if new.origin is distinct from old.origin
       or new.extraction_run_id is distinct from old.extraction_run_id
       or new.reference_id is distinct from old.reference_id then
      raise exception 'extracted element provenance cannot be changed';
    end if;
  end if;

  -- created_by is immutable; it may only be nulled by the FK cascade when
  -- the creator's account has been deleted.
  if new.created_by is distinct from old.created_by then
    if not (
      new.created_by is null
      and old.created_by is not null
      and not exists (select 1 from public.profiles p where p.id = old.created_by)
    ) then
      raise exception 'content creator cannot be changed';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.protect_content_provenance() from public, anon, authenticated;

-- Recreate the element trigger so reference_id changes are also caught by the
-- column list (0034 fired only on origin / created_by / extraction_run_id).
drop trigger if exists extracted_elements_protect_provenance on public.extracted_elements;
create trigger extracted_elements_protect_provenance
  before update of origin, created_by, extraction_run_id, reference_id
  on public.extracted_elements
  for each row execute function public.protect_content_provenance();

-- ---------------------------------------------------------------------------
-- F. Idea hard-deletion is owner-only (matches project:delete in the API)
-- ---------------------------------------------------------------------------
drop policy if exists "ideas_delete_editor" on public.ideas;
drop policy if exists "ideas_delete_owner" on public.ideas;
create policy "ideas_delete_owner"
  on public.ideas for delete to authenticated
  using (private.is_project_owner(project_id));

-- ---------------------------------------------------------------------------
-- G. idea_analyses: INSERT only through the SECURITY DEFINER RPC
-- ---------------------------------------------------------------------------
drop policy if exists "idea_analyses_insert_editor" on public.idea_analyses;
revoke insert on table public.idea_analyses from authenticated;

create function public.persist_idea_analysis(
  p_project_id uuid,
  p_idea_id uuid,
  p_idea_version_id uuid,
  p_analysis_type text,
  p_output jsonb,
  p_prompt_id text,
  p_prompt_version text,
  p_model_id text,
  p_request_group_id uuid,
  p_corrected boolean
)
returns setof public.idea_analyses
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_idea_project uuid;
  v_version_idea uuid;
  v_row public.idea_analyses;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if not private.can_edit_project(p_project_id) then
    raise exception 'not authorized to persist an analysis for this project';
  end if;

  if p_analysis_type is null
     or p_analysis_type not in ('idea_analysis', 'problem_identification', 'idea_dna') then
    raise exception 'invalid analysis type';
  end if;

  if p_output is null or jsonb_typeof(p_output) <> 'object' then
    raise exception 'invalid analysis output';
  end if;

  select i.project_id into v_idea_project from public.ideas i where i.id = p_idea_id;
  if v_idea_project is null or v_idea_project <> p_project_id then
    raise exception 'idea analysis idea is not available in this project';
  end if;

  select iv.idea_id into v_version_idea from public.idea_versions iv where iv.id = p_idea_version_id;
  if v_version_idea is null or v_version_idea <> p_idea_id then
    raise exception 'idea analysis version does not belong to this idea';
  end if;

  insert into public.idea_analyses
    (project_id, idea_id, idea_version_id, created_by, analysis_type, origin,
     output, prompt_id, prompt_version, model_id, request_group_id, corrected,
     validation_status, review_status)
  values
    (p_project_id, p_idea_id, p_idea_version_id, v_uid, p_analysis_type, 'ai_suggestion',
     p_output, p_prompt_id, p_prompt_version, p_model_id, p_request_group_id,
     coalesce(p_corrected, false), 'schema_validated', 'unreviewed')
  returning * into v_row;

  return next v_row;
  return;
end;
$$;

revoke all on function public.persist_idea_analysis(
  uuid, uuid, uuid, text, jsonb, text, text, text, uuid, boolean
) from public, anon;
grant execute on function public.persist_idea_analysis(
  uuid, uuid, uuid, text, jsonb, text, text, text, uuid, boolean
) to authenticated, service_role;
