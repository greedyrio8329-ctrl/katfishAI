create table public.katfish_projects (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint katfish_projects_pkey primary key (user_id, id),
  constraint katfish_projects_id_length check (char_length(id) <= 80),
  constraint katfish_projects_name_length check (char_length(btrim(name)) between 1 and 60)
);

create index katfish_projects_user_updated_at_idx
  on public.katfish_projects (user_id, updated_at desc);

alter table public.katfish_chats
  add column project_id text null,
  add constraint katfish_chats_project_owner_fkey
    foreign key (user_id, project_id)
    references public.katfish_projects (user_id, id)
    on delete set null (project_id);

create index katfish_chats_user_project_updated_at_idx
  on public.katfish_chats (user_id, project_id, updated_at desc);

alter table public.katfish_projects enable row level security;

create policy "Users can read their own Katfish projects"
  on public.katfish_projects for select to authenticated
  using (auth.uid() = user_id);

create policy "Users can create their own Katfish projects"
  on public.katfish_projects for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update their own Katfish projects"
  on public.katfish_projects for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own Katfish projects"
  on public.katfish_projects for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.katfish_projects to authenticated;
revoke all on public.katfish_projects from anon;

create function public.set_katfish_project_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_katfish_project_updated_at
before update on public.katfish_projects
for each row execute function public.set_katfish_project_updated_at();
