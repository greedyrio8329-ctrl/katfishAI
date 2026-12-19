create table public.katfish_memories (
  user_id uuid primary key references auth.users (id) on delete cascade,
  content text not null default '',
  updated_at timestamptz not null default now(),
  constraint katfish_memories_content_length check (char_length(content) <= 4000)
);

alter table public.katfish_memories enable row level security;

create policy "Users can read their own Katfish memory"
  on public.katfish_memories for select to authenticated
  using (auth.uid() = user_id);

create policy "Users can create their own Katfish memory"
  on public.katfish_memories for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update their own Katfish memory"
  on public.katfish_memories for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own Katfish memory"
  on public.katfish_memories for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.katfish_memories to authenticated;
revoke all on public.katfish_memories from anon;

create function public.set_katfish_memory_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_katfish_memory_updated_at
before update on public.katfish_memories
for each row execute function public.set_katfish_memory_updated_at();
