-- KARSAVENA — 0010: Row Level Security policies
--
-- Every public table has RLS enabled. Policies delegate role checks to the
-- SECURITY DEFINER helpers in the private schema (migration 0009).
-- service_role bypasses RLS by design and is only used by server-side code
-- after application-level authorization.

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.ideas enable row level security;
alter table public.idea_versions enable row level security;
alter table public.references enable row level security;
alter table public.extracted_elements enable row level security;
alter table public.concepts enable row level security;
alter table public.concept_branches enable row level security;
alter table public.lineage_nodes enable row level security;
alter table public.lineage_edges enable row level security;
alter table public.decisions enable row level security;
alter table public.evaluations enable row level security;
alter table public.evidence_records enable row level security;
alter table public.comments enable row level security;
alter table public.activity_logs enable row level security;
alter table public.blueprints enable row level security;
alter table public.ai_usage_logs enable row level security;

-- Force RLS even for table owners (matters for local testing as postgres).
alter table public.profiles force row level security;
alter table public.projects force row level security;
alter table public.project_members force row level security;
alter table public.ideas force row level security;
alter table public.idea_versions force row level security;
alter table public.references force row level security;
alter table public.extracted_elements force row level security;
alter table public.concepts force row level security;
alter table public.concept_branches force row level security;
alter table public.lineage_nodes force row level security;
alter table public.lineage_edges force row level security;
alter table public.decisions force row level security;
alter table public.evaluations force row level security;
alter table public.evidence_records force row level security;
alter table public.comments force row level security;
alter table public.activity_logs force row level security;
alter table public.blueprints force row level security;
alter table public.ai_usage_logs force row level security;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create policy "profiles_select_self_or_collaborator"
  on public.profiles for select to authenticated
  using (private.shares_project_with(id));

create policy "profiles_update_self"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- projects
-- ---------------------------------------------------------------------------
-- The owner is always allowed to see their project. This also covers the
-- INSERT ... RETURNING check (used by PostgREST's return=representation),
-- which is evaluated before the AFTER INSERT trigger creates the owner
-- membership row.
create policy "projects_select_member"
  on public.projects for select to authenticated
  using (
    private.is_project_member(id)
    or owner_id = (select auth.uid())
  );

create policy "projects_insert_own"
  on public.projects for insert to authenticated
  with check (owner_id = (select auth.uid()));

create policy "projects_update_manager"
  on public.projects for update to authenticated
  using (private.can_manage_project(id))
  with check (private.can_manage_project(id));

create policy "projects_delete_owner"
  on public.projects for delete to authenticated
  using (private.is_project_owner(id));

-- ---------------------------------------------------------------------------
-- project_members
-- ---------------------------------------------------------------------------
create policy "project_members_select_member"
  on public.project_members for select to authenticated
  using (private.is_project_member(project_id));

create policy "project_members_insert_manager"
  on public.project_members for insert to authenticated
  with check (
    private.can_manage_project(project_id)
    and role <> 'owner'
  );

create policy "project_members_update_manager"
  on public.project_members for update to authenticated
  using (private.can_manage_project(project_id) and role <> 'owner')
  with check (private.can_manage_project(project_id) and role <> 'owner');

create policy "project_members_delete_manager"
  on public.project_members for delete to authenticated
  using (private.can_manage_project(project_id) and role <> 'owner');

-- ---------------------------------------------------------------------------
-- ideas
-- ---------------------------------------------------------------------------
create policy "ideas_select_member"
  on public.ideas for select to authenticated
  using (private.is_project_member(project_id));

create policy "ideas_insert_editor"
  on public.ideas for insert to authenticated
  with check (private.can_edit_project(project_id) and created_by = (select auth.uid()));

create policy "ideas_update_editor"
  on public.ideas for update to authenticated
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

create policy "ideas_delete_editor"
  on public.ideas for delete to authenticated
  using (private.can_edit_project(project_id));

-- ---------------------------------------------------------------------------
-- idea_versions (immutable: select for members; writes via trigger only)
-- ---------------------------------------------------------------------------
create policy "idea_versions_select_member"
  on public.idea_versions for select to authenticated
  using (private.is_project_member(private.idea_project_id(idea_id)));

-- ---------------------------------------------------------------------------
-- references
-- ---------------------------------------------------------------------------
create policy "references_select_member"
  on public.references for select to authenticated
  using (private.is_project_member(project_id));

create policy "references_insert_editor"
  on public.references for insert to authenticated
  with check (private.can_edit_project(project_id));

create policy "references_update_editor"
  on public.references for update to authenticated
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

create policy "references_delete_editor"
  on public.references for delete to authenticated
  using (private.can_edit_project(project_id));

-- ---------------------------------------------------------------------------
-- extracted_elements
-- ---------------------------------------------------------------------------
create policy "extracted_elements_select_member"
  on public.extracted_elements for select to authenticated
  using (private.is_project_member(project_id));

create policy "extracted_elements_insert_editor"
  on public.extracted_elements for insert to authenticated
  with check (private.can_edit_project(project_id));

create policy "extracted_elements_update_editor"
  on public.extracted_elements for update to authenticated
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

create policy "extracted_elements_delete_editor"
  on public.extracted_elements for delete to authenticated
  using (private.can_edit_project(project_id));

-- ---------------------------------------------------------------------------
-- concepts
-- ---------------------------------------------------------------------------
create policy "concepts_select_member"
  on public.concepts for select to authenticated
  using (private.is_project_member(project_id));

create policy "concepts_insert_editor"
  on public.concepts for insert to authenticated
  with check (private.can_edit_project(project_id));

create policy "concepts_update_editor"
  on public.concepts for update to authenticated
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

create policy "concepts_delete_editor"
  on public.concepts for delete to authenticated
  using (private.can_edit_project(project_id));

-- ---------------------------------------------------------------------------
-- concept_branches
-- ---------------------------------------------------------------------------
create policy "concept_branches_select_member"
  on public.concept_branches for select to authenticated
  using (private.is_project_member(project_id));

create policy "concept_branches_insert_editor"
  on public.concept_branches for insert to authenticated
  with check (private.can_edit_project(project_id));

create policy "concept_branches_delete_editor"
  on public.concept_branches for delete to authenticated
  using (private.can_edit_project(project_id));

-- ---------------------------------------------------------------------------
-- decisions
-- ---------------------------------------------------------------------------
create policy "decisions_select_member"
  on public.decisions for select to authenticated
  using (private.is_project_member(project_id));

create policy "decisions_insert_editor"
  on public.decisions for insert to authenticated
  with check (
    private.can_edit_project(project_id)
    and decided_by = (select auth.uid())
  );

create policy "decisions_update_editor"
  on public.decisions for update to authenticated
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

create policy "decisions_delete_editor"
  on public.decisions for delete to authenticated
  using (private.can_edit_project(project_id));

-- ---------------------------------------------------------------------------
-- lineage_nodes
-- ---------------------------------------------------------------------------
create policy "lineage_nodes_select_member"
  on public.lineage_nodes for select to authenticated
  using (private.is_project_member(project_id));

create policy "lineage_nodes_insert_editor"
  on public.lineage_nodes for insert to authenticated
  with check (private.can_edit_project(project_id));

create policy "lineage_nodes_update_editor"
  on public.lineage_nodes for update to authenticated
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

create policy "lineage_nodes_delete_editor"
  on public.lineage_nodes for delete to authenticated
  using (private.can_edit_project(project_id));

-- ---------------------------------------------------------------------------
-- lineage_edges
-- ---------------------------------------------------------------------------
create policy "lineage_edges_select_member"
  on public.lineage_edges for select to authenticated
  using (private.is_project_member(project_id));

create policy "lineage_edges_insert_editor"
  on public.lineage_edges for insert to authenticated
  with check (private.can_edit_project(project_id));

create policy "lineage_edges_update_editor"
  on public.lineage_edges for update to authenticated
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

create policy "lineage_edges_delete_editor"
  on public.lineage_edges for delete to authenticated
  using (private.can_edit_project(project_id));

-- ---------------------------------------------------------------------------
-- evaluations
-- ---------------------------------------------------------------------------
create policy "evaluations_select_member"
  on public.evaluations for select to authenticated
  using (private.is_project_member(project_id));

create policy "evaluations_insert_editor"
  on public.evaluations for insert to authenticated
  with check (private.can_edit_project(project_id));

create policy "evaluations_update_editor"
  on public.evaluations for update to authenticated
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

create policy "evaluations_delete_editor"
  on public.evaluations for delete to authenticated
  using (private.can_edit_project(project_id));

-- ---------------------------------------------------------------------------
-- evidence_records
-- ---------------------------------------------------------------------------
create policy "evidence_records_select_member"
  on public.evidence_records for select to authenticated
  using (private.is_project_member(project_id));

create policy "evidence_records_insert_editor"
  on public.evidence_records for insert to authenticated
  with check (private.can_edit_project(project_id));

create policy "evidence_records_update_editor"
  on public.evidence_records for update to authenticated
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

create policy "evidence_records_delete_editor"
  on public.evidence_records for delete to authenticated
  using (private.can_edit_project(project_id));

-- ---------------------------------------------------------------------------
-- comments: members may read; members may comment; authors or managers edit.
-- ---------------------------------------------------------------------------
create policy "comments_select_member"
  on public.comments for select to authenticated
  using (private.is_project_member(project_id));

create policy "comments_insert_member"
  on public.comments for insert to authenticated
  with check (
    private.is_project_member(project_id)
    and author_id = (select auth.uid())
  );

create policy "comments_update_author_or_manager"
  on public.comments for update to authenticated
  using (
    author_id = (select auth.uid())
    or private.can_manage_project(project_id)
  )
  with check (
    author_id = (select auth.uid())
    or private.can_manage_project(project_id)
  );

create policy "comments_delete_author_or_manager"
  on public.comments for delete to authenticated
  using (
    author_id = (select auth.uid())
    or private.can_manage_project(project_id)
  );

-- ---------------------------------------------------------------------------
-- activity_logs: members read; editors append; no update/delete policies.
-- ---------------------------------------------------------------------------
create policy "activity_logs_select_member"
  on public.activity_logs for select to authenticated
  using (private.is_project_member(project_id));

create policy "activity_logs_insert_member"
  on public.activity_logs for insert to authenticated
  with check (
    private.is_project_member(project_id)
    and (actor_id is null or actor_id = (select auth.uid()))
  );

-- ---------------------------------------------------------------------------
-- blueprints
-- ---------------------------------------------------------------------------
create policy "blueprints_select_member"
  on public.blueprints for select to authenticated
  using (private.is_project_member(project_id));

create policy "blueprints_insert_editor"
  on public.blueprints for insert to authenticated
  with check (private.can_edit_project(project_id));

create policy "blueprints_update_editor"
  on public.blueprints for update to authenticated
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

create policy "blueprints_delete_editor"
  on public.blueprints for delete to authenticated
  using (private.can_edit_project(project_id));

-- ---------------------------------------------------------------------------
-- ai_usage_logs: users see their own logs; project managers see project logs.
-- Inserts are performed by the server (service role) after authorization.
-- ---------------------------------------------------------------------------
create policy "ai_usage_logs_select_own_or_manager"
  on public.ai_usage_logs for select to authenticated
  using (
    user_id = (select auth.uid())
    or (project_id is not null and private.can_manage_project(project_id))
  );

-- ---------------------------------------------------------------------------
-- Table privileges
-- ---------------------------------------------------------------------------
-- Supabase grants table access to anon/authenticated by default; revoke from
-- anon entirely (all access requires authentication) and grant to
-- authenticated. RLS then narrows access to permitted rows.
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
