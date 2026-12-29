-- KARSAVENA — 0002: identity, projects, membership
-- Covers: profiles, projects, project_members + ownership/membership triggers.

-- ---------------------------------------------------------------------------
-- profiles: one row per auth.users row. Mirrors minimal public profile data.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 100),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- projects: owned by exactly one profile. Additional collaborators live in
-- project_members. owner_id is the ultimate authority for the project.
-- ---------------------------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  description text,
  status public.project_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index projects_owner_id_idx on public.projects (owner_id);
create index projects_status_idx on public.projects (status);

-- ---------------------------------------------------------------------------
-- project_members: role-based access control per project.
-- Exactly one 'owner' membership exists per project (partial unique index)
-- and is kept in sync with projects.owner_id by trigger.
-- ---------------------------------------------------------------------------
create table public.project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.project_role not null default 'viewer',
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_members_project_user_key unique (project_id, user_id)
);

create unique index project_members_one_owner_per_project_idx
  on public.project_members (project_id)
  where role = 'owner';

create index project_members_user_id_idx on public.project_members (user_id);

-- ---------------------------------------------------------------------------
-- Shared trigger functions
-- ---------------------------------------------------------------------------

-- Keep updated_at honest on every UPDATE.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

create trigger project_members_set_updated_at
  before update on public.project_members
  for each row execute function public.set_updated_at();

-- Auto-create a profile when a user signs up through Supabase Auth.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'User'
    ),
    nullif(new.raw_user_meta_data ->> 'avatar_url', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- When a project is created, its creator becomes the owner member.
create function public.add_project_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.project_members (project_id, user_id, role, invited_by)
  values (new.id, new.owner_id, 'owner', new.owner_id)
  on conflict (project_id, user_id) do update set role = 'owner';
  return new;
end;
$$;

create trigger projects_add_owner_membership
  after insert on public.projects
  for each row execute function public.add_project_owner_membership();

-- The owner membership cannot be removed or demoted while the project exists.
-- Cascades from deleting a project or a profile are allowed through.
create function public.protect_project_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role <> 'owner' then
    return coalesce(new, old);
  end if;

  if tg_op = 'DELETE' then
    if not exists (select 1 from public.projects p where p.id = old.project_id)
       or not exists (select 1 from public.profiles pr where pr.id = old.user_id) then
      return old;
    end if;
    raise exception 'The project owner membership cannot be removed';
  end if;

  if new.role <> 'owner' or new.project_id <> old.project_id or new.user_id <> old.user_id then
    raise exception 'The project owner membership cannot be modified';
  end if;

  return new;
end;
$$;

create trigger project_members_protect_owner
  before update or delete on public.project_members
  for each row execute function public.protect_project_owner_membership();

-- Ownership transfer must go through an explicit, audited operation. Prevent
-- accidental drift between projects.owner_id and project_members.
create function public.prevent_project_owner_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_id is distinct from old.owner_id then
    raise exception 'Project ownership cannot be changed directly';
  end if;
  return new;
end;
$$;

create trigger projects_prevent_owner_change
  before update on public.projects
  for each row execute function public.prevent_project_owner_change();
