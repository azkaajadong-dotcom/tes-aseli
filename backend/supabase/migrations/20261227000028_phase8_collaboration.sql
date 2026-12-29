-- KARSAVENA — 0028: Phase 8 collaboration
--
-- Completes collaboration on top of the existing comments / activity_logs
-- tables (0008):
--
-- 1. comments integrity: the author, project and target are immutable after
--    creation; only the body may be edited (by the author or a project
--    manager, as enforced by the existing RLS policies). On insert the author
--    must match the authenticated user.
-- 2. Trustworthy activity history: activity rows are written ONLY by
--    SECURITY DEFINER triggers on real human/AI-assist actions (or the service
--    role). Authenticated users lose INSERT on activity_logs so an API caller
--    can never fabricate history (nor attribute an action to someone else).
--    Each trigger derives the actor from the row's own actor column
--    (created_by / decided_by / reviewer_id / …), which is itself validated
--    against the session elsewhere. Triggers skip cascade deletes (project
--    already gone) so cleanup never fails and no orphan rows are written.
-- 3. Contributor attribution + activity indicator RPCs:
--      * project_contributors(p_project_id): per-member counts derived from
--        activity_logs (comment_count, decision_count, activity_count,
--        last_active_at). Members only.
--      * project_activity_summary(p_project_id, p_since): bounded summary
--        (total, latest, counts by action and by actor). Members only.
-- 4. No schema columns are added to existing tables; all historical
--    migrations stay untouched.

-- ---------------------------------------------------------------------------
-- 1. comments: immutable identity, session-bound author
-- ---------------------------------------------------------------------------
create function public.validate_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.project_id <> old.project_id
       or new.target_type <> old.target_type
       or new.target_id <> old.target_id
       or new.author_id <> old.author_id
       or new.parent_comment_id is distinct from old.parent_comment_id
       or new.created_at <> old.created_at then
      raise exception 'comment identity (author, target, project) cannot be changed';
    end if;
    return new;
  end if;

  -- INSERT
  if (select auth.uid()) is not null and new.author_id <> (select auth.uid()) then
    raise exception 'comment author must match the authenticated user';
  end if;
  return new;
end;
$$;

create trigger comments_validate
  before insert or update on public.comments
  for each row execute function public.validate_comment();

-- ---------------------------------------------------------------------------
-- 2. Activity recording helper + triggers
-- ---------------------------------------------------------------------------
create function public.record_activity(
  p_project_id uuid,
  p_actor_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := p_actor_id;
begin
  if p_project_id is null then
    return;
  end if;
  -- Skip cascade deletes: the owning project is already gone.
  if not exists (select 1 from public.projects p where p.id = p_project_id) then
    return;
  end if;
  if v_actor is null then
    v_actor := (select auth.uid());
  end if;
  -- A deleted actor profile cannot be attributed (FK would reject).
  if v_actor is not null
     and not exists (select 1 from public.profiles pr where pr.id = v_actor) then
    v_actor := null;
  end if;

  insert into public.activity_logs
    (project_id, actor_id, action, entity_type, entity_id, metadata)
  values
    (p_project_id, v_actor, left(btrim(p_action), 100), left(p_entity_type, 60),
     p_entity_id, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

-- Projects --------------------------------------------------------------
create function public.activity_on_project_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.id, new.owner_id, 'project.created', 'project', new.id,
    jsonb_build_object('status', new.status)
  );
  return new;
end;
$$;

create trigger projects_record_activity
  after insert on public.projects
  for each row execute function public.activity_on_project_insert();

-- Members ---------------------------------------------------------------
create function public.activity_on_member_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, coalesce(new.invited_by, new.user_id), 'member.added', 'project_member', new.id,
    jsonb_build_object('user_id', new.user_id, 'role', new.role)
  );
  return new;
end;
$$;

create function public.activity_on_member_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role is distinct from old.role then
    perform public.record_activity(
      new.project_id, (select auth.uid()), 'member.role_changed', 'project_member', new.id,
      jsonb_build_object('user_id', new.user_id, 'old_role', old.role, 'new_role', new.role)
    );
  end if;
  return new;
end;
$$;

create function public.activity_on_member_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    old.project_id, (select auth.uid()), 'member.removed', 'project_member', old.id,
    jsonb_build_object('user_id', old.user_id, 'role', old.role)
  );
  return old;
end;
$$;

create trigger project_members_record_insert_activity
  after insert on public.project_members
  for each row execute function public.activity_on_member_insert();
create trigger project_members_record_update_activity
  after update of role on public.project_members
  for each row execute function public.activity_on_member_update();
create trigger project_members_record_delete_activity
  after delete on public.project_members
  for each row execute function public.activity_on_member_delete();

-- Ideas -----------------------------------------------------------------
create function public.activity_on_idea_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.created_by, 'idea.created', 'idea', new.id,
    jsonb_build_object('title', new.title, 'status', new.status, 'current_version', new.current_version)
  );
  return new;
end;
$$;

create function public.activity_on_idea_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    perform public.record_activity(
      new.project_id, (select auth.uid()), 'idea.status_changed', 'idea', new.id,
      jsonb_build_object('old_status', old.status, 'new_status', new.status)
    );
  elsif new.current_version is distinct from old.current_version then
    perform public.record_activity(
      new.project_id, (select auth.uid()), 'idea.updated', 'idea', new.id,
      jsonb_build_object('version', new.current_version)
    );
  end if;
  return new;
end;
$$;

create function public.activity_on_idea_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    old.project_id, (select auth.uid()), 'idea.deleted', 'idea', old.id,
    jsonb_build_object('title', old.title)
  );
  return old;
end;
$$;

create trigger ideas_record_insert_activity
  after insert on public.ideas
  for each row execute function public.activity_on_idea_insert();
create trigger ideas_record_update_activity
  after update of status, current_version on public.ideas
  for each row execute function public.activity_on_idea_update();
create trigger ideas_record_delete_activity
  after delete on public.ideas
  for each row execute function public.activity_on_idea_delete();

-- References ------------------------------------------------------------
create function public.activity_on_reference_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.created_by, 'reference.created', 'reference', new.id,
    jsonb_build_object('title', new.title, 'origin', new.origin, 'status', new.status)
  );
  return new;
end;
$$;

create function public.activity_on_reference_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    perform public.record_activity(
      new.project_id, coalesce(new.approved_by, (select auth.uid())),
      'reference.decision_changed', 'reference', new.id,
      jsonb_build_object('old_status', old.status, 'new_status', new.status, 'origin', new.origin)
    );
  end if;
  return new;
end;
$$;

create function public.activity_on_reference_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    old.project_id, (select auth.uid()), 'reference.deleted', 'reference', old.id,
    jsonb_build_object('title', old.title)
  );
  return old;
end;
$$;

create trigger references_record_insert_activity
  after insert on public.references
  for each row execute function public.activity_on_reference_insert();
create trigger references_record_update_activity
  after update of status on public.references
  for each row execute function public.activity_on_reference_update();
create trigger references_record_delete_activity
  after delete on public.references
  for each row execute function public.activity_on_reference_delete();

-- Extracted elements ----------------------------------------------------
create function public.activity_on_element_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.created_by, 'extracted_element.created', 'extracted_element', new.id,
    jsonb_build_object('reference_id', new.reference_id, 'origin', new.origin, 'label', new.label)
  );
  return new;
end;
$$;

create function public.activity_on_element_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Skip the cascade from deleting the parent reference (reference gone),
  -- the reference.deleted activity already records it.
  if exists (select 1 from public.references r where r.id = old.reference_id) then
    perform public.record_activity(
      old.project_id, (select auth.uid()), 'extracted_element.deleted', 'extracted_element', old.id,
      jsonb_build_object('reference_id', old.reference_id, 'label', old.label)
    );
  end if;
  return old;
end;
$$;

create trigger extracted_elements_record_insert_activity
  after insert on public.extracted_elements
  for each row execute function public.activity_on_element_insert();
create trigger extracted_elements_record_delete_activity
  after delete on public.extracted_elements
  for each row execute function public.activity_on_element_delete();

-- Concepts --------------------------------------------------------------
create function public.activity_on_concept_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.created_by, 'concept.created', 'concept', new.id,
    jsonb_build_object('idea_id', new.idea_id, 'title', new.title, 'origin', new.origin, 'status', new.status)
  );
  return new;
end;
$$;

create function public.activity_on_concept_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    perform public.record_activity(
      new.project_id, (select auth.uid()), 'concept.status_changed', 'concept', new.id,
      jsonb_build_object('old_status', old.status, 'new_status', new.status)
    );
  end if;
  return new;
end;
$$;

create function public.activity_on_concept_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    old.project_id, (select auth.uid()), 'concept.deleted', 'concept', old.id,
    jsonb_build_object('title', old.title)
  );
  return old;
end;
$$;

create trigger concepts_record_insert_activity
  after insert on public.concepts
  for each row execute function public.activity_on_concept_insert();
create trigger concepts_record_update_activity
  after update of status on public.concepts
  for each row execute function public.activity_on_concept_update();
create trigger concepts_record_delete_activity
  after delete on public.concepts
  for each row execute function public.activity_on_concept_delete();

-- Decisions and selections ------------------------------------------------
create function public.activity_on_decision_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.decided_by, 'decision.created', 'decision', new.id,
    jsonb_build_object('concept_id', new.concept_id, 'outcome', new.outcome, 'title', new.title)
  );
  return new;
end;
$$;

create function public.activity_on_selection_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.selected_by, 'concept.selected', 'concept_selection', new.id,
    jsonb_build_object('idea_id', new.idea_id, 'concept_id', new.concept_id)
  );
  return new;
end;
$$;

create trigger decisions_record_insert_activity
  after insert on public.decisions
  for each row execute function public.activity_on_decision_insert();
create trigger concept_selections_record_insert_activity
  after insert on public.concept_selections
  for each row execute function public.activity_on_selection_insert();

-- Analyses and reviews ----------------------------------------------------
create function public.activity_on_analysis_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.created_by, 'analysis.created', 'idea_analysis', new.id,
    jsonb_build_object(
      'analysis_type', new.analysis_type, 'idea_id', new.idea_id,
      'idea_version_id', new.idea_version_id, 'prompt_id', new.prompt_id,
      'prompt_version', new.prompt_version, 'origin', new.origin
    )
  );
  return new;
end;
$$;

create function public.activity_on_analysis_review_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.reviewer_id, 'analysis.reviewed', 'idea_analysis_review', new.id,
    jsonb_build_object(
      'analysis_id', new.analysis_id, 'analysis_type', new.analysis_type,
      'decision', new.decision
    )
  );
  return new;
end;
$$;

create trigger idea_analyses_record_insert_activity
  after insert on public.idea_analyses
  for each row execute function public.activity_on_analysis_insert();
create trigger idea_analysis_reviews_record_insert_activity
  after insert on public.idea_analysis_reviews
  for each row execute function public.activity_on_analysis_review_insert();

-- Evaluations, evidence, assumptions -------------------------------------
create function public.activity_on_evaluation_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.created_by, 'evaluation.created', 'evaluation', new.id,
    jsonb_build_object(
      'evaluation_type', new.evaluation_type,
      'data_classification', new.data_classification,
      'concept_id', new.concept_id, 'idea_id', new.idea_id
    )
  );
  return new;
end;
$$;

create function public.activity_on_evaluation_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.data_classification is distinct from old.data_classification
     or new.validation_outcome is distinct from old.validation_outcome then
    perform public.record_activity(
      new.project_id, (select auth.uid()), 'evaluation.updated', 'evaluation', new.id,
      jsonb_build_object(
        'data_classification', new.data_classification,
        'validation_outcome', new.validation_outcome
      )
    );
  end if;
  return new;
end;
$$;

create function public.activity_on_evidence_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.collected_by, 'evidence.created', 'evidence_record', new.id,
    jsonb_build_object(
      'evidence_type', new.evidence_type, 'stance', new.stance,
      'evaluation_id', new.evaluation_id, 'concept_id', new.concept_id
    )
  );
  return new;
end;
$$;

create function public.activity_on_evidence_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.verification_status is distinct from old.verification_status then
    perform public.record_activity(
      new.project_id, coalesce(new.verified_by, (select auth.uid())),
      'evidence.verification_changed', 'evidence_record', new.id,
      jsonb_build_object(
        'old_status', old.verification_status, 'new_status', new.verification_status
      )
    );
  end if;
  return new;
end;
$$;

create function public.activity_on_assumption_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.created_by, 'assumption.created', 'assumption', new.id,
    jsonb_build_object('origin', new.origin, 'idea_id', new.idea_id, 'concept_id', new.concept_id)
  );
  return new;
end;
$$;

create function public.activity_on_assumption_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    perform public.record_activity(
      new.project_id, coalesce(new.validated_by, (select auth.uid())),
      'assumption.validation_changed', 'assumption', new.id,
      jsonb_build_object('old_status', old.status, 'new_status', new.status)
    );
  end if;
  return new;
end;
$$;

create trigger evaluations_record_insert_activity
  after insert on public.evaluations
  for each row execute function public.activity_on_evaluation_insert();
create trigger evaluations_record_update_activity
  after update of data_classification, validation_outcome on public.evaluations
  for each row execute function public.activity_on_evaluation_update();
create trigger evidence_records_record_insert_activity
  after insert on public.evidence_records
  for each row execute function public.activity_on_evidence_insert();
create trigger evidence_records_record_update_activity
  after update of verification_status on public.evidence_records
  for each row execute function public.activity_on_evidence_update();
create trigger assumptions_record_insert_activity
  after insert on public.assumptions
  for each row execute function public.activity_on_assumption_insert();
create trigger assumptions_record_update_activity
  after update of status on public.assumptions
  for each row execute function public.activity_on_assumption_update();

-- Blueprints --------------------------------------------------------------
create function public.activity_on_blueprint_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.created_by, 'blueprint.generated', 'blueprint', new.id,
    jsonb_build_object(
      'version', new.version, 'generation_type', new.generation_type,
      'idea_id', new.idea_id, 'concept_id', new.concept_id
    )
  );
  return new;
end;
$$;

create trigger blueprints_record_insert_activity
  after insert on public.blueprints
  for each row execute function public.activity_on_blueprint_insert();

-- Comments ----------------------------------------------------------------
create function public.activity_on_comment_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.author_id, 'comment.created', 'comment', new.id,
    jsonb_build_object('target_type', new.target_type, 'target_id', new.target_id)
  );
  return new;
end;
$$;

create function public.activity_on_comment_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.body is distinct from old.body then
    perform public.record_activity(
      new.project_id, new.author_id, 'comment.updated', 'comment', new.id,
      jsonb_build_object('target_type', new.target_type, 'target_id', new.target_id)
    );
  end if;
  return new;
end;
$$;

create function public.activity_on_comment_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    old.project_id, (select auth.uid()), 'comment.deleted', 'comment', old.id,
    jsonb_build_object('target_type', old.target_type, 'target_id', old.target_id, 'author_id', old.author_id)
  );
  return old;
end;
$$;

create trigger comments_record_insert_activity
  after insert on public.comments
  for each row execute function public.activity_on_comment_insert();
create trigger comments_record_update_activity
  after update of body on public.comments
  for each row execute function public.activity_on_comment_update();
create trigger comments_record_delete_activity
  after delete on public.comments
  for each row execute function public.activity_on_comment_delete();

-- AI-assisted feature usage recorded as activity (actor = requesting human) --
create function public.activity_on_assistant_query_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.created_by, 'assistant.query_answered', 'assistant_query', new.id,
    jsonb_build_object('idea_id', new.idea_id, 'prompt_version', new.prompt_version)
  );
  return new;
end;
$$;

create function public.activity_on_reference_extraction_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.created_by, 'reference.extraction_completed', 'reference_extraction', new.id,
    jsonb_build_object('reference_id', new.reference_id, 'extracted_count', new.extracted_count)
  );
  return new;
end;
$$;

create function public.activity_on_reference_discovery_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.created_by, 'reference.discovery_completed', 'reference_discovery_run', new.id,
    jsonb_build_object('idea_id', new.idea_id)
  );
  return new;
end;
$$;

create function public.activity_on_element_transformation_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.record_activity(
    new.project_id, new.created_by, 'transformation.proposed', 'element_transformation_run', new.id,
    jsonb_build_object('element_id', new.element_id)
  );
  return new;
end;
$$;

create trigger assistant_queries_record_insert_activity
  after insert on public.assistant_queries
  for each row execute function public.activity_on_assistant_query_insert();
create trigger reference_extractions_record_insert_activity
  after insert on public.reference_extractions
  for each row execute function public.activity_on_reference_extraction_insert();
create trigger reference_discovery_runs_record_insert_activity
  after insert on public.reference_discovery_runs
  for each row execute function public.activity_on_reference_discovery_insert();
create trigger element_transformation_runs_record_insert_activity
  after insert on public.element_transformation_runs
  for each row execute function public.activity_on_element_transformation_insert();

-- ---------------------------------------------------------------------------
-- 3. Lock down activity_logs: triggers/service role only (no client inserts)
-- ---------------------------------------------------------------------------
drop policy if exists "activity_logs_insert_member" on public.activity_logs;
revoke insert, update, delete, truncate, references, trigger
  on table public.activity_logs from authenticated;
grant select on table public.activity_logs to authenticated;
grant all on table public.activity_logs to service_role;

-- ---------------------------------------------------------------------------
-- 4. Contributor attribution and activity indicator RPCs (members only)
-- ---------------------------------------------------------------------------
create function public.project_contributors(p_project_id uuid)
returns table (
  user_id uuid,
  display_name text,
  role public.project_role,
  activity_count bigint,
  comment_count bigint,
  decision_count bigint,
  last_active_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_project_member(p_project_id) then
    raise exception 'not authorized to view project contributors';
  end if;

  return query
  select
    pm.user_id,
    pr.display_name,
    pm.role,
    coalesce(act.activity_count, 0)::bigint,
    coalesce(act.comment_count, 0)::bigint,
    coalesce(act.decision_count, 0)::bigint,
    act.last_active_at
  from public.project_members pm
  left join public.profiles pr on pr.id = pm.user_id
  left join (
    select
      l.actor_id,
      count(*) as activity_count,
      count(*) filter (where l.action = 'comment.created') as comment_count,
      count(*) filter (where l.action in ('decision.created', 'concept.selected')) as decision_count,
      max(l.created_at) as last_active_at
    from public.activity_logs l
    where l.project_id = p_project_id
      and l.actor_id is not null
    group by l.actor_id
  ) act on act.actor_id = pm.user_id
  where pm.project_id = p_project_id
  order by coalesce(act.activity_count, 0) desc, pm.created_at asc;
end;
$$;

create function public.project_activity_summary(p_project_id uuid, p_since timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_since timestamptz := coalesce(p_since, now() - interval '7 days');
  v_total bigint;
  v_latest timestamptz;
  v_by_action jsonb;
  v_by_actor jsonb;
begin
  if not private.is_project_member(p_project_id) then
    raise exception 'not authorized to view project activity';
  end if;

  select count(*), max(created_at) into v_total, v_latest
  from public.activity_logs
  where project_id = p_project_id and created_at >= v_since;

  select coalesce(jsonb_agg(jsonb_build_object('action', t.action, 'count', t.n) order by t.n desc), '[]'::jsonb)
  into v_by_action
  from (
    select action, count(*) as n
    from public.activity_logs
    where project_id = p_project_id and created_at >= v_since
    group by action
    order by n desc
    limit 25
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object(
           'actorId', t.actor_id,
           'displayName', pr.display_name,
           'count', t.n) order by t.n desc), '[]'::jsonb)
  into v_by_actor
  from (
    select actor_id, count(*) as n
    from public.activity_logs
    where project_id = p_project_id and created_at >= v_since and actor_id is not null
    group by actor_id
    order by n desc
    limit 25
  ) t
  left join public.profiles pr on pr.id = t.actor_id;

  return jsonb_build_object(
    'projectId', p_project_id,
    'since', v_since,
    'total', coalesce(v_total, 0),
    'latestActivityAt', v_latest,
    'byAction', coalesce(v_by_action, '[]'::jsonb),
    'byActor', coalesce(v_by_actor, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.project_contributors(uuid) from public, anon;
grant execute on function public.project_contributors(uuid) to authenticated, service_role;

revoke all on function public.project_activity_summary(uuid, timestamptz) from public, anon;
grant execute on function public.project_activity_summary(uuid, timestamptz) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Trigger/helper execute grants (functions fire as triggers regardless)
-- ---------------------------------------------------------------------------
revoke all on function public.validate_comment() from public, anon, authenticated;
revoke all on function public.record_activity(uuid, uuid, text, text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.activity_on_project_insert() from public, anon, authenticated;
revoke all on function public.activity_on_member_insert() from public, anon, authenticated;
revoke all on function public.activity_on_member_update() from public, anon, authenticated;
revoke all on function public.activity_on_member_delete() from public, anon, authenticated;
revoke all on function public.activity_on_idea_insert() from public, anon, authenticated;
revoke all on function public.activity_on_idea_update() from public, anon, authenticated;
revoke all on function public.activity_on_idea_delete() from public, anon, authenticated;
revoke all on function public.activity_on_reference_insert() from public, anon, authenticated;
revoke all on function public.activity_on_reference_update() from public, anon, authenticated;
revoke all on function public.activity_on_reference_delete() from public, anon, authenticated;
revoke all on function public.activity_on_element_insert() from public, anon, authenticated;
revoke all on function public.activity_on_element_delete() from public, anon, authenticated;
revoke all on function public.activity_on_concept_insert() from public, anon, authenticated;
revoke all on function public.activity_on_concept_update() from public, anon, authenticated;
revoke all on function public.activity_on_concept_delete() from public, anon, authenticated;
revoke all on function public.activity_on_decision_insert() from public, anon, authenticated;
revoke all on function public.activity_on_selection_insert() from public, anon, authenticated;
revoke all on function public.activity_on_analysis_insert() from public, anon, authenticated;
revoke all on function public.activity_on_analysis_review_insert() from public, anon, authenticated;
revoke all on function public.activity_on_evaluation_insert() from public, anon, authenticated;
revoke all on function public.activity_on_evaluation_update() from public, anon, authenticated;
revoke all on function public.activity_on_evidence_insert() from public, anon, authenticated;
revoke all on function public.activity_on_evidence_update() from public, anon, authenticated;
revoke all on function public.activity_on_assumption_insert() from public, anon, authenticated;
revoke all on function public.activity_on_assumption_update() from public, anon, authenticated;
revoke all on function public.activity_on_blueprint_insert() from public, anon, authenticated;
revoke all on function public.activity_on_comment_insert() from public, anon, authenticated;
revoke all on function public.activity_on_comment_update() from public, anon, authenticated;
revoke all on function public.activity_on_comment_delete() from public, anon, authenticated;
revoke all on function public.activity_on_assistant_query_insert() from public, anon, authenticated;
revoke all on function public.activity_on_reference_extraction_insert() from public, anon, authenticated;
revoke all on function public.activity_on_reference_discovery_insert() from public, anon, authenticated;
revoke all on function public.activity_on_element_transformation_insert() from public, anon, authenticated;
