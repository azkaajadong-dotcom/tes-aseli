-- KARSAVENA — 0022: Phase 4B.4 AI review workflow
--
-- The idea_analyses ledger is immutable for AI output; humans review runs
-- without mutating that output:
--   * idea_analysis_reviews: append-only record of each human review decision
--     (accepted | rejected | revision_requested) with rationale + reviewer.
--   * idea_analyses.review_status / reviewed_by / reviewed_at are the current
--     review state (schema from 0018); only the SECURITY DEFINER RPC
--     review_idea_analysis may change them, so every change is accompanied by
--     an audit row. Authenticated users get no direct UPDATE on idea_analyses.
--   * A trigger keeps the analysis' lineage node approval in sync:
--       accepted  -> lineage node approved (approved_by / approved_at set)
--       rejected  -> lineage node rejected
--       revision  -> lineage node back to pending
--   * A revision request does not alter the original run: a revised version is
--     a new immutable idea_analyses run (new idempotency key) that traces back
--     to the same pinned idea version.

-- ---------------------------------------------------------------------------
-- 1. Append-only review audit trail
-- ---------------------------------------------------------------------------
create table public.idea_analysis_reviews (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  idea_id uuid not null references public.ideas (id) on delete cascade,
  analysis_id uuid not null references public.idea_analyses (id) on delete cascade,
  analysis_type text not null check (analysis_type in ('idea_analysis', 'problem_identification', 'idea_dna')),
  reviewer_id uuid references public.profiles (id) on delete set null,
  decision text not null check (decision in ('accepted', 'rejected', 'revision_requested')),
  rationale text not null check (char_length(btrim(rationale)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index idea_analysis_reviews_analysis_idx
  on public.idea_analysis_reviews (analysis_id, created_at desc);
create index idea_analysis_reviews_project_idx
  on public.idea_analysis_reviews (project_id);
create index idea_analysis_reviews_reviewer_idx
  on public.idea_analysis_reviews (reviewer_id);

alter table public.idea_analysis_reviews enable row level security;
alter table public.idea_analysis_reviews force row level security;

create policy "idea_analysis_reviews_select_member"
  on public.idea_analysis_reviews for select to authenticated
  using (private.is_project_member(project_id));

create policy "idea_analysis_reviews_insert_editor"
  on public.idea_analysis_reviews for insert to authenticated
  with check (
    private.can_edit_project(project_id)
    and reviewer_id = (select auth.uid())
  );

-- Supabase default privileges grant ALL to authenticated on new tables; strip
-- them and give only read + append (no UPDATE/DELETE for authenticated).
revoke all on table public.idea_analysis_reviews from anon, public, authenticated;
grant select, insert on table public.idea_analysis_reviews to authenticated;
grant all on table public.idea_analysis_reviews to service_role;

create function public.validate_idea_analysis_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_analysis public.idea_analyses%rowtype;
begin
  select * into v_analysis from public.idea_analyses where id = new.analysis_id;
  if not found then
    raise exception 'review analysis is not available';
  end if;
  if v_analysis.project_id <> new.project_id or v_analysis.idea_id <> new.idea_id then
    raise exception 'review analysis is not available';
  end if;
  if new.analysis_type <> v_analysis.analysis_type then
    raise exception 'review analysis type does not match the analysis';
  end if;
  if new.reviewer_id is null then
    raise exception 'reviewer is required';
  end if;
  if (select auth.uid()) is not null and new.reviewer_id <> (select auth.uid()) then
    raise exception 'reviewer must match the authenticated user';
  end if;
  return new;
end;
$$;

create trigger idea_analysis_reviews_validate
  before insert on public.idea_analysis_reviews
  for each row execute function public.validate_idea_analysis_review();

create function public.protect_idea_analysis_review_mutation()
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
    raise exception 'idea analysis reviews are append-only and cannot be deleted';
  end if;
  -- Allow the FK cascade that nulls reviewer_id when a user is deleted.
  if new.reviewer_id is null and old.reviewer_id is not null
     and new.id = old.id
     and new.project_id = old.project_id
     and new.idea_id = old.idea_id
     and new.analysis_id = old.analysis_id
     and new.analysis_type = old.analysis_type
     and new.decision = old.decision
     and new.rationale = old.rationale
     and new.created_at = old.created_at then
    return new;
  end if;
  raise exception 'idea analysis reviews are append-only and cannot be modified';
end;
$$;

create trigger idea_analysis_reviews_protect
  before update or delete on public.idea_analysis_reviews
  for each row execute function public.protect_idea_analysis_review_mutation();

-- ---------------------------------------------------------------------------
-- 2. Review-state validation on idea_analyses (identity/output stay immutable)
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

  -- Allow the FK cascade that nulls reviewed_by when a user is deleted.
  if new.review_status = old.review_status
     and new.reviewed_at is not distinct from old.reviewed_at
     and new.reviewed_by is null and old.reviewed_by is not null then
    return new;
  end if;

  if new.review_status is distinct from old.review_status
     or new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at then
    if new.review_status not in ('accepted', 'rejected', 'revised') then
      raise exception 'invalid analysis review status transition';
    end if;
    if new.reviewed_by is null or new.reviewed_at is null then
      raise exception 'review metadata requires a reviewer and timestamp';
    end if;
    if (select auth.uid()) is not null and new.reviewed_by <> (select auth.uid()) then
      raise exception 'reviewer must match the authenticated user';
    end if;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Mirror the review outcome onto the analysis' lineage node
-- ---------------------------------------------------------------------------
create function public.sync_analysis_lineage_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.review_status is distinct from old.review_status then
    if new.review_status = 'accepted' then
      update public.lineage_nodes
         set approval_status = 'approved',
             approved_by = new.reviewed_by,
             approved_at = coalesce(new.reviewed_at, now())
       where project_id = new.project_id
         and ref_table = 'idea_analyses'
         and ref_id = new.id;
    elsif new.review_status = 'rejected' then
      update public.lineage_nodes
         set approval_status = 'rejected',
             approved_by = new.reviewed_by,
             approved_at = coalesce(new.reviewed_at, now())
       where project_id = new.project_id
         and ref_table = 'idea_analyses'
         and ref_id = new.id;
    else
      update public.lineage_nodes
         set approval_status = 'pending',
             approved_by = null,
             approved_at = null
       where project_id = new.project_id
         and ref_table = 'idea_analyses'
         and ref_id = new.id;
    end if;
  end if;
  return new;
end;
$$;

create trigger idea_analyses_sync_lineage_review
  after update of review_status, reviewed_by, reviewed_at on public.idea_analyses
  for each row execute function public.sync_analysis_lineage_review();

-- ---------------------------------------------------------------------------
-- 4. Atomic review RPC: status update + append-only audit row in one transaction
-- ---------------------------------------------------------------------------
create function public.review_idea_analysis(
  p_analysis_id uuid,
  p_decision text,
  p_rationale text
)
returns setof public.idea_analysis_reviews
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_analysis public.idea_analyses%rowtype;
  v_status text;
  v_review public.idea_analysis_reviews;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if p_decision not in ('accepted', 'rejected', 'revision_requested') then
    raise exception 'invalid review decision';
  end if;
  if p_rationale is null
     or char_length(btrim(p_rationale)) < 1
     or char_length(btrim(p_rationale)) > 5000 then
    raise exception 'invalid review rationale';
  end if;

  select * into v_analysis from public.idea_analyses where id = p_analysis_id for update;
  if not found then
    raise exception 'analysis not found';
  end if;
  if not private.can_edit_project(v_analysis.project_id) then
    raise exception 'not authorized to review this analysis';
  end if;

  v_status := case p_decision
    when 'accepted' then 'accepted'
    when 'rejected' then 'rejected'
    else 'revised'
  end;

  update public.idea_analyses
     set review_status = v_status,
         reviewed_by = v_uid,
         reviewed_at = now()
   where id = p_analysis_id;

  insert into public.idea_analysis_reviews
    (project_id, idea_id, analysis_id, analysis_type, reviewer_id, decision, rationale)
  values
    (v_analysis.project_id, v_analysis.idea_id, v_analysis.id, v_analysis.analysis_type,
     v_uid, p_decision, btrim(p_rationale))
  returning * into v_review;

  return next v_review;
  return;
end;
$$;

revoke all on function public.review_idea_analysis(uuid, text, text) from public, anon;
grant execute on function public.review_idea_analysis(uuid, text, text) to authenticated, service_role;

revoke all on function public.validate_idea_analysis_review() from public, anon, authenticated;
revoke all on function public.protect_idea_analysis_review_mutation() from public, anon, authenticated;
revoke all on function public.sync_analysis_lineage_review() from public, anon, authenticated;
