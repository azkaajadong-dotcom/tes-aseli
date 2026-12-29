-- KARSAVENA — 0024: Phase 4E project AI assistant
--
-- The assistant answers a user question using ONLY a bounded, RLS-scoped
-- project context (ideas, references, concepts, decisions, extracted elements)
-- and returns validated citations limited to the exact authorized source keys
-- included in that context. Each answered question is stored as an immutable
-- record for traceability (question, validated answer, prompt/model metadata,
-- request group, what context was included, citations removed).
--
-- Writes go through the SECURITY DEFINER RPC submit_assistant_query so the
-- caller's editor permission (ai:invoke) is re-checked in the database and
-- the record cannot be fabricated for another actor. Authenticated gets
-- SELECT only on the table with RLS (writes only via the RPC); no
-- UPDATE/DELETE/TRUNCATE.

create table public.assistant_queries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  idea_id uuid references public.ideas (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  prompt_id text not null check (char_length(btrim(prompt_id)) between 1 and 120),
  prompt_version text not null check (char_length(btrim(prompt_version)) between 1 and 60),
  model_id text not null check (char_length(btrim(model_id)) between 1 and 200),
  request_group_id uuid,
  corrected boolean not null default false,
  validation_status text not null default 'schema_validated'
    check (validation_status = 'schema_validated'),
  question text not null check (char_length(btrim(question)) between 1 and 4000),
  output jsonb not null,
  rejected_citations integer not null default 0 check (rejected_citations >= 0),
  context_included jsonb not null default '{}'::jsonb,
  context_truncated boolean not null default false,
  created_at timestamptz not null default now()
);

create index assistant_queries_project_created_idx
  on public.assistant_queries (project_id, created_at desc);
create index assistant_queries_user_created_idx
  on public.assistant_queries (created_by, created_at desc);

alter table public.assistant_queries enable row level security;
alter table public.assistant_queries force row level security;

create policy "assistant_queries_select_member"
  on public.assistant_queries for select to authenticated
  using (private.is_project_member(project_id));

revoke all on table public.assistant_queries from anon, public, authenticated;
grant select on table public.assistant_queries to authenticated;
grant all on table public.assistant_queries to service_role;

create function public.protect_assistant_query_mutation()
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
    raise exception 'assistant queries are immutable and cannot be deleted';
  end if;

  -- Allow only FK cascades that null created_by / idea_id (user/idea deletion),
  -- with every other column unchanged.
  if ((new.created_by is null and old.created_by is not null)
      or (new.idea_id is null and old.idea_id is not null))
     and new.id = old.id
     and new.project_id = old.project_id
     and new.prompt_id = old.prompt_id
     and new.prompt_version = old.prompt_version
     and new.model_id = old.model_id
     and new.request_group_id is not distinct from old.request_group_id
     and new.corrected = old.corrected
     and new.validation_status = old.validation_status
     and new.question = old.question
     and new.output is not distinct from old.output
     and new.rejected_citations = old.rejected_citations
     and new.context_included is not distinct from old.context_included
     and new.context_truncated = old.context_truncated
     and new.created_at = old.created_at
     and (new.created_by is not distinct from old.created_by or new.created_by is null)
     and (new.idea_id is not distinct from old.idea_id or new.idea_id is null) then
    return new;
  end if;

  raise exception 'assistant queries are immutable and cannot be modified';
end;
$$;

create trigger assistant_queries_protect
  before update or delete on public.assistant_queries
  for each row execute function public.protect_assistant_query_mutation();

-- Atomic insert with the assistant permission checked in the database.
create function public.submit_assistant_query(
  p_project_id uuid,
  p_idea_id uuid,
  p_prompt_id text,
  p_prompt_version text,
  p_model_id text,
  p_request_group_id uuid,
  p_corrected boolean,
  p_question text,
  p_output jsonb,
  p_rejected_citations integer,
  p_context_included jsonb,
  p_context_truncated boolean
)
returns setof public.assistant_queries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.assistant_queries;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if not private.can_edit_project(p_project_id) then
    raise exception 'not authorized to use the project assistant';
  end if;
  if p_idea_id is not null and not exists (
    select 1 from public.ideas i where i.id = p_idea_id and i.project_id = p_project_id
  ) then
    raise exception 'assistant idea is not available in this project';
  end if;
  if p_question is null or char_length(btrim(p_question)) < 1 or char_length(btrim(p_question)) > 4000 then
    raise exception 'invalid assistant question';
  end if;

  insert into public.assistant_queries
    (project_id, idea_id, created_by, prompt_id, prompt_version, model_id,
     request_group_id, corrected, validation_status, question, output,
     rejected_citations, context_included, context_truncated)
  values
    (p_project_id, p_idea_id, v_uid, p_prompt_id, p_prompt_version, p_model_id,
     p_request_group_id, coalesce(p_corrected, false), 'schema_validated', btrim(p_question),
     p_output, coalesce(p_rejected_citations, 0), coalesce(p_context_included, '{}'::jsonb),
     coalesce(p_context_truncated, false))
  returning * into v_row;

  return next v_row;
  return;
end;
$$;

revoke all on function public.submit_assistant_query(
  uuid, uuid, text, text, text, uuid, boolean, text, jsonb, integer, jsonb, boolean
) from public, anon;
grant execute on function public.submit_assistant_query(
  uuid, uuid, text, text, text, uuid, boolean, text, jsonb, integer, jsonb, boolean
) to authenticated, service_role;

revoke all on function public.protect_assistant_query_mutation() from public, anon, authenticated;
