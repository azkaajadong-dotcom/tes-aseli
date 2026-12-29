-- KARSAVENA — 0005: concepts, concept branches, decisions
-- Covers: concepts, concept_branches, decisions.
-- A concept is a generated or human-authored alternative derived from an idea.
-- concept_branches records the parent -> child exploration tree so previous
-- versions and alternative development paths are never lost.

create table public.concepts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  idea_id uuid references public.ideas (id) on delete set null,
  parent_concept_id uuid references public.concepts (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null check (char_length(btrim(description)) between 1 and 10000),
  differences text,
  benefits text,
  limitations text,
  next_steps text,
  status public.concept_status not null default 'draft',
  origin public.lineage_origin not null default 'human',
  -- AI generation metadata, populated only for AI-generated concepts.
  generation_model text,
  generation_prompt_version text,
  generation_instructions text,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index concepts_project_id_idx on public.concepts (project_id);
create index concepts_idea_id_idx on public.concepts (idea_id);
create index concepts_parent_concept_id_idx on public.concepts (parent_concept_id);

-- Append-only record of branching events (a concept branching into an
-- alternative development path). Never updated or deleted except via cascade.
create table public.concept_branches (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  source_concept_id uuid not null references public.concepts (id) on delete cascade,
  target_concept_id uuid not null references public.concepts (id) on delete cascade,
  branch_reason text check (char_length(branch_reason) <= 3000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint concept_branches_source_target_key unique (source_concept_id, target_concept_id),
  constraint concept_branches_no_self_reference check (source_concept_id <> target_concept_id)
);

create index concept_branches_project_id_idx on public.concept_branches (project_id);
create index concept_branches_source_concept_id_idx on public.concept_branches (source_concept_id);
create index concept_branches_target_concept_id_idx on public.concept_branches (target_concept_id);

-- Human decisions recorded against a concept (or project-level decision).
-- Decisions are always human-authored and carry actor_id.
create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  concept_id uuid references public.concepts (id) on delete set null,
  -- Required at creation; set null only when the deciding user is deleted.
  decided_by uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  rationale text not null check (char_length(btrim(rationale)) between 1 and 5000),
  outcome text,
  decided_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index decisions_project_id_idx on public.decisions (project_id);
create index decisions_concept_id_idx on public.decisions (concept_id);

create trigger concepts_set_updated_at
  before update on public.concepts
  for each row execute function public.set_updated_at();
