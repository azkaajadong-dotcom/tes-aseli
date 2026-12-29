-- KARSAVENA — 0006: creative lineage graph
-- Covers: lineage_nodes, lineage_edges.
--
-- Design notes:
-- * Every node belongs to a project and carries a type from the spec.
-- * A node MAY reference a real backing record via (ref_table, ref_id). When
--   ref_id is present, ref_table names the public table it points at, and a
--   database trigger validates that the row actually exists and belongs to the
--   same project. This keeps the graph anchored to real data without a single
--   giant nullable-FK column per entity type.
-- * AI-suggested nodes/edges are marked origin = 'ai_suggestion' and must be
--   approved by a human (approval_status) before they count as part of the
--   accepted creative record.

create table public.lineage_nodes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  node_type public.lineage_node_type not null,
  label text not null check (char_length(btrim(label)) between 1 and 300),
  description text check (char_length(description) <= 5000),
  -- Optional pointer to the backing record this node represents.
  ref_table text check (ref_table in (
    'ideas', 'idea_versions', 'references', 'extracted_elements', 'concepts',
    'decisions', 'evaluations', 'evidence_records', 'blueprints'
  )),
  ref_id uuid,
  origin public.lineage_origin not null default 'human',
  -- Defaults to pending; a trigger approves human-authored rows automatically
  -- while AI suggestions must be explicitly approved by a human.
  approval_status public.approval_status not null default 'pending',
  actor_id uuid references public.profiles (id) on delete set null,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- ref_table and ref_id must be supplied together or not at all.
  constraint lineage_nodes_ref_pair check (
    (ref_table is null and ref_id is null) or (ref_table is not null and ref_id is not null)
  ),
  -- Human records are approved by definition. AI suggestions must start
  -- pending (cannot self-approve on insert); an approved AI suggestion must
  -- carry an approval timestamp. (approved_by is checked at approval time by
  -- trigger because it is set null if the approver's account is deleted.)
  constraint lineage_nodes_origin_approval check (
    (origin = 'human' and approval_status = 'approved')
    or (origin = 'ai_suggestion' and approval_status = 'pending')
    or (
      origin = 'ai_suggestion'
      and approval_status = 'approved'
      and approved_at is not null
    )
    or (origin = 'ai_suggestion' and approval_status = 'rejected')
  )
);

create index lineage_nodes_project_id_idx on public.lineage_nodes (project_id);
create index lineage_nodes_node_type_idx on public.lineage_nodes (node_type);
create index lineage_nodes_ref_idx on public.lineage_nodes (ref_table, ref_id);

create table public.lineage_edges (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  source_node_id uuid not null references public.lineage_nodes (id) on delete cascade,
  target_node_id uuid not null references public.lineage_nodes (id) on delete cascade,
  edge_type public.lineage_edge_type not null,
  label text check (char_length(label) <= 300),
  origin public.lineage_origin not null default 'human',
  approval_status public.approval_status not null default 'pending',
  actor_id uuid references public.profiles (id) on delete set null,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lineage_edges_no_self_loop check (source_node_id <> target_node_id),
  constraint lineage_edges_unique_relation unique (source_node_id, target_node_id, edge_type),
  constraint lineage_edges_origin_approval check (
    (origin = 'human' and approval_status = 'approved')
    or (origin = 'ai_suggestion' and approval_status = 'pending')
    or (
      origin = 'ai_suggestion'
      and approval_status = 'approved'
      and approved_at is not null
    )
    or (origin = 'ai_suggestion' and approval_status = 'rejected')
  )
);

create index lineage_edges_project_id_idx on public.lineage_edges (project_id);
create index lineage_edges_source_node_id_idx on public.lineage_edges (source_node_id);
create index lineage_edges_target_node_id_idx on public.lineage_edges (target_node_id);

-- ---------------------------------------------------------------------------
-- Approval defaults
-- ---------------------------------------------------------------------------

-- Human-authored lineage records are approved by definition; AI suggestions
-- remain pending until a human explicitly approves them (supplying
-- approved_by and approved_at, enforced by the origin/approval constraints).
create function public.set_lineage_approval_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.origin = 'human' then
    new.approval_status := 'approved';
    new.approved_by := coalesce(new.approved_by, new.actor_id);
    new.approved_at := coalesce(new.approved_at, now());
  end if;
  return new;
end;
$$;

create trigger lineage_nodes_set_approval_defaults
  before insert on public.lineage_nodes
  for each row execute function public.set_lineage_approval_defaults();

create trigger lineage_edges_set_approval_defaults
  before insert on public.lineage_edges
  for each row execute function public.set_lineage_approval_defaults();

-- An AI suggestion may only become approved when a human approver is recorded
-- on the transition. (Deleting the approver later nulls approved_by via FK.)
create function public.require_lineage_approver()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.origin = 'ai_suggestion'
     and new.approval_status = 'approved'
     and (tg_op = 'INSERT' or old.approval_status is distinct from 'approved')
     and new.approved_by is null then
    raise exception 'lineage_nodes_origin_approval: approved_by is required to approve an AI suggestion';
  end if;
  return new;
end;
$$;

create trigger lineage_nodes_require_approver
  before insert or update of approval_status, approved_by on public.lineage_nodes
  for each row execute function public.require_lineage_approver();

create trigger lineage_edges_require_approver
  before insert or update of approval_status, approved_by on public.lineage_edges
  for each row execute function public.require_lineage_approver();

-- ---------------------------------------------------------------------------
-- Integrity triggers
-- ---------------------------------------------------------------------------

-- A lineage node that points at a backing record must point at a real row in
-- the same project. Uses a static CASE mapping (no dynamic SQL) so every
-- allowed ref_table is explicit and resolvable.
create function public.validate_lineage_node_ref()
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

create trigger lineage_nodes_validate_ref
  before insert or update of ref_table, ref_id, project_id on public.lineage_nodes
  for each row execute function public.validate_lineage_node_ref();

-- Both endpoints of an edge must belong to the same project as the edge.
create function public.validate_lineage_edge_endpoints()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  source_project uuid;
  target_project uuid;
begin
  select project_id into source_project from public.lineage_nodes where id = new.source_node_id;
  select project_id into target_project from public.lineage_nodes where id = new.target_node_id;

  if source_project is null or target_project is null then
    raise exception 'lineage edge endpoints must exist';
  end if;
  if source_project <> new.project_id or target_project <> new.project_id then
    raise exception 'lineage edge endpoints must belong to the same project as the edge';
  end if;

  return new;
end;
$$;

create trigger lineage_edges_validate_endpoints
  before insert or update on public.lineage_edges
  for each row execute function public.validate_lineage_edge_endpoints();

create trigger lineage_nodes_set_updated_at
  before update on public.lineage_nodes
  for each row execute function public.set_updated_at();

create trigger lineage_edges_set_updated_at
  before update on public.lineage_edges
  for each row execute function public.set_updated_at();
