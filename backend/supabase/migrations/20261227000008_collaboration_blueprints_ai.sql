-- KARSAVENA — 0008: collaboration, blueprints, AI usage
-- Covers: comments, activity_logs, blueprints, ai_usage_logs.

-- ---------------------------------------------------------------------------
-- comments: threaded discussion attached to a project or one of its records.
-- ---------------------------------------------------------------------------
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  target_type text not null check (target_type in (
    'project', 'idea', 'reference', 'extracted_element', 'concept', 'evaluation', 'evidence', 'blueprint'
  )),
  target_id uuid not null,
  parent_comment_id uuid references public.comments (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index comments_project_id_idx on public.comments (project_id);
create index comments_target_idx on public.comments (target_type, target_id);
create index comments_parent_comment_id_idx on public.comments (parent_comment_id);
create index comments_author_id_idx on public.comments (author_id);

-- ---------------------------------------------------------------------------
-- activity_logs: append-only audit trail of contributor actions.
-- ---------------------------------------------------------------------------
create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (char_length(btrim(action)) between 1 and 100),
  entity_type text check (char_length(entity_type) <= 60),
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index activity_logs_project_id_created_at_idx on public.activity_logs (project_id, created_at desc);
create index activity_logs_actor_id_idx on public.activity_logs (actor_id);

-- ---------------------------------------------------------------------------
-- blueprints: generated innovation blueprint documents.
-- content is a JSON snapshot assembled from real project data at generation
-- time; source_generated_at records when the snapshot was taken.
-- ---------------------------------------------------------------------------
create table public.blueprints (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  version integer not null default 1 check (version >= 1),
  generation_type public.blueprint_generation_type not null default 'manual',
  content jsonb not null,
  generation_model text,
  generation_prompt_version text,
  source_generated_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint blueprints_project_version_key unique (project_id, version)
);

create index blueprints_project_id_idx on public.blueprints (project_id);

-- ---------------------------------------------------------------------------
-- ai_usage_logs: one row per AI request. Never stores prompts or API keys.
-- estimated_cost is nullable and only populated when reliable pricing exists.
-- ---------------------------------------------------------------------------
create table public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  project_id uuid references public.projects (id) on delete set null,
  feature_name text not null check (char_length(btrim(feature_name)) between 1 and 80),
  model_id text not null check (char_length(btrim(model_id)) between 1 and 200),
  input_tokens integer check (input_tokens is null or input_tokens >= 0),
  output_tokens integer check (output_tokens is null or output_tokens >= 0),
  total_tokens integer check (total_tokens is null or total_tokens >= 0),
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  request_status public.ai_request_status not null,
  estimated_cost numeric(12, 6) check (estimated_cost is null or estimated_cost >= 0),
  provider_request_id text,
  created_at timestamptz not null default now()
);

create index ai_usage_logs_user_id_idx on public.ai_usage_logs (user_id, created_at desc);
create index ai_usage_logs_project_id_idx on public.ai_usage_logs (project_id, created_at desc);
create index ai_usage_logs_created_at_idx on public.ai_usage_logs (created_at desc);

create trigger comments_set_updated_at
  before update on public.comments
  for each row execute function public.set_updated_at();

create trigger blueprints_set_updated_at
  before update on public.blueprints
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Target validation for comments (same project, existing row).
-- Uses a static CASE mapping (no dynamic SQL) so the singular target_type
-- names cannot be confused with table names.
-- ---------------------------------------------------------------------------
create function public.validate_comment_target()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_project_id uuid;
begin
  if new.target_type = 'project' then
    if new.target_id <> new.project_id then
      raise exception 'comment on a project must target the same project';
    end if;
    return new;
  end if;

  case new.target_type
    when 'idea' then
      select project_id into row_project_id from public.ideas where id = new.target_id;
    when 'reference' then
      select project_id into row_project_id from public.references where id = new.target_id;
    when 'extracted_element' then
      select project_id into row_project_id from public.extracted_elements where id = new.target_id;
    when 'concept' then
      select project_id into row_project_id from public.concepts where id = new.target_id;
    when 'evaluation' then
      select project_id into row_project_id from public.evaluations where id = new.target_id;
    when 'evidence' then
      select project_id into row_project_id from public.evidence_records where id = new.target_id;
    when 'blueprint' then
      select project_id into row_project_id from public.blueprints where id = new.target_id;
    else
      raise exception 'unsupported comment target type %', new.target_type;
  end case;

  -- Single error message for "missing" and "other project" so the trigger
  -- cannot be used to probe for the existence of rows in other projects.
  if row_project_id is null or row_project_id <> new.project_id then
    raise exception 'comment target is not available in this project';
  end if;

  return new;
end;
$$;

create trigger comments_validate_target
  before insert or update of project_id, target_type, target_id on public.comments
  for each row execute function public.validate_comment_target();

-- A reply's parent must belong to the same project.
create function public.validate_comment_parent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent_project uuid;
begin
  if new.parent_comment_id is null then
    return new;
  end if;
  select project_id into parent_project from public.comments where id = new.parent_comment_id;
  if parent_project is null or parent_project <> new.project_id then
    raise exception 'parent comment must belong to the same project';
  end if;
  return new;
end;
$$;

create trigger comments_validate_parent
  before insert or update of parent_comment_id, project_id on public.comments
  for each row execute function public.validate_comment_parent();
