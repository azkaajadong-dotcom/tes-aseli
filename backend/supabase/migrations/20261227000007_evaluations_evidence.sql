-- KARSAVENA — 0007: evaluations and evidence
-- Covers: evaluations, evidence_records.
--
-- Provenance rules (spec §7E):
-- * Every evaluation row carries data_classification so callers can separate
--   verified facts, user-provided data, assumptions and AI predictions.
-- * AI predictions must not be recorded as verified_fact. Enforced below.
-- * Evidence records require real provenance; AI cannot fabricate them.

create table public.evaluations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  concept_id uuid references public.concepts (id) on delete set null,
  idea_id uuid references public.ideas (id) on delete set null,
  evaluation_type public.evaluation_type not null,
  data_classification public.data_classification not null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  content text not null check (char_length(btrim(content)) between 1 and 10000),
  score numeric(5, 2) check (score is null or (score >= 0 and score <= 100)),
  source_model text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- AI predictions cannot be classified as verified facts.
  constraint evaluations_ai_not_verified check (
    not (data_classification = 'verified_fact' and source_model is not null)
  )
);

create index evaluations_project_id_idx on public.evaluations (project_id);
create index evaluations_concept_id_idx on public.evaluations (concept_id);
create index evaluations_idea_id_idx on public.evaluations (idea_id);
create index evaluations_type_idx on public.evaluations (evaluation_type);

create table public.evidence_records (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  evaluation_id uuid references public.evaluations (id) on delete set null,
  concept_id uuid references public.concepts (id) on delete set null,
  evidence_type public.evidence_type not null default 'other',
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null check (char_length(btrim(description)) between 1 and 5000),
  -- Real provenance: how this evidence was obtained (test log, measurement,
  -- external URL, observation notes). Required — no invented evidence.
  provenance text not null check (char_length(btrim(provenance)) between 1 and 2000),
  source_url text check (source_url is null or source_url ~* '^https?://'),
  collected_by uuid references public.profiles (id) on delete set null,
  collected_at timestamptz not null default now(),
  verification_status public.evidence_verification_status not null default 'unverified',
  verified_by uuid references public.profiles (id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint evidence_verified_consistency check (
    verification_status <> 'verified' or (verified_by is not null and verified_at is not null)
  )
);

create index evidence_records_project_id_idx on public.evidence_records (project_id);
create index evidence_records_evaluation_id_idx on public.evidence_records (evaluation_id);
create index evidence_records_concept_id_idx on public.evidence_records (concept_id);

create trigger evaluations_set_updated_at
  before update on public.evaluations
  for each row execute function public.set_updated_at();

create trigger evidence_records_set_updated_at
  before update on public.evidence_records
  for each row execute function public.set_updated_at();
