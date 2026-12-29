-- KARSAVENA — 0003: ideas and version history
-- Covers: ideas, idea_versions.
-- Every content edit to an idea snapshots a new immutable version row so the
-- creative lineage can always reference the exact state that existed.

create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  -- Nullable so a user account can be deleted without destroying the idea;
  -- attribution also lives in idea_versions.created_by.
  created_by uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  raw_idea text not null check (char_length(btrim(raw_idea)) between 1 and 10000),
  problem_description text check (char_length(problem_description) <= 5000),
  target_users text check (char_length(target_users) <= 2000),
  status public.idea_status not null default 'draft',
  current_version integer not null default 1 check (current_version >= 1),
  -- AI idea-analysis output (spec §7A). Nullable until analysis runs.
  -- Stored with provenance metadata; never treated as verified evidence.
  analysis jsonb,
  analysis_model text,
  analysis_prompt_version text,
  analysis_generated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index ideas_project_id_idx on public.ideas (project_id);
create index ideas_created_by_idx on public.ideas (created_by);

create table public.idea_versions (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas (id) on delete cascade,
  version_number integer not null check (version_number >= 1),
  title text not null,
  raw_idea text not null,
  problem_description text,
  target_users text,
  change_summary text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint idea_versions_idea_version_key unique (idea_id, version_number)
);

create index idea_versions_idea_id_idx on public.idea_versions (idea_id, version_number desc);

-- ---------------------------------------------------------------------------
-- Versioning triggers
-- ---------------------------------------------------------------------------

-- Record version 1 when an idea is created.
create function public.snapshot_idea_version_on_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.idea_versions (
    idea_id, version_number, title, raw_idea, problem_description, target_users, created_by
  )
  values (
    new.id, 1, new.title, new.raw_idea, new.problem_description, new.target_users, new.created_by
  );
  return new;
end;
$$;

create trigger ideas_snapshot_version_on_insert
  after insert on public.ideas
  for each row execute function public.snapshot_idea_version_on_insert();

-- Snapshot a new version whenever content fields change. Status/analysis
-- changes do not create content versions.
create function public.snapshot_idea_version_on_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_version integer;
begin
  if new.title is not distinct from old.title
     and new.raw_idea is not distinct from old.raw_idea
     and new.problem_description is not distinct from old.problem_description
     and new.target_users is not distinct from old.target_users then
    return new;
  end if;

  next_version := old.current_version + 1;
  new.current_version := next_version;

  insert into public.idea_versions (
    idea_id, version_number, title, raw_idea, problem_description, target_users, created_by
  )
  values (
    new.id, next_version, new.title, new.raw_idea, new.problem_description, new.target_users, new.created_by
  );

  return new;
end;
$$;

create trigger ideas_snapshot_version_on_update
  before update on public.ideas
  for each row execute function public.snapshot_idea_version_on_update();

create trigger ideas_set_updated_at
  before update on public.ideas
  for each row execute function public.set_updated_at();
