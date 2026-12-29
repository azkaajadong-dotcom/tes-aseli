-- KARSAVENA — 0004: references and extracted elements
-- Covers: references, extracted_elements.
-- A reference is a real source with real provenance. AI may suggest a
-- reference (status = 'suggested'), but only a human approves it, and a
-- reference must carry actual source information (never fabricated URLs).

create table public.references (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  idea_id uuid references public.ideas (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 300),
  source_type text not null check (char_length(btrim(source_type)) between 1 and 60),
  source_url text,
  author text,
  publication text,
  published_at date,
  summary text check (char_length(summary) <= 5000),
  relevance_explanation text check (char_length(relevance_explanation) <= 3000),
  status public.reference_status not null default 'suggested',
  origin public.lineage_origin not null default 'human',
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A reference must have actual source information: either a URL or a
  -- publication/author citation. Reject bare, unsourced entries.
  constraint references_has_source_info check (
    source_url is not null and char_length(btrim(source_url)) > 0
    or publication is not null and char_length(btrim(publication)) > 0
    or author is not null and char_length(btrim(author)) > 0
  ),
  -- Only http(s) URLs are accepted.
  constraint references_url_http_only check (
    source_url is null or source_url ~* '^https?://'
  ),
  -- Approval metadata must agree with status.
  constraint references_approval_consistency check (
    (status = 'approved' and approved_by is not null and approved_at is not null)
    or (status <> 'approved')
  )
);

create index references_project_id_idx on public.references (project_id);
create index references_idea_id_idx on public.references (idea_id);
create index references_status_idx on public.references (status);

create table public.extracted_elements (
  id uuid primary key default gen_random_uuid(),
  reference_id uuid not null references public.references (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 200),
  element_type text not null default 'other' check (char_length(btrim(element_type)) between 1 and 60),
  content text not null check (char_length(btrim(content)) between 1 and 5000),
  rationale text check (char_length(rationale) <= 3000),
  origin public.lineage_origin not null default 'human',
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index extracted_elements_reference_id_idx on public.extracted_elements (reference_id);
create index extracted_elements_project_id_idx on public.extracted_elements (project_id);

create trigger references_set_updated_at
  before update on public.references
  for each row execute function public.set_updated_at();

create trigger extracted_elements_set_updated_at
  before update on public.extracted_elements
  for each row execute function public.set_updated_at();
