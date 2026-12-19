create table public.katfish_chats (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  title text not null default 'New chat',
  messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  constraint katfish_chats_pkey primary key (user_id, id),
  constraint katfish_chats_id_length check (char_length(id) <= 80),
  constraint katfish_chats_title_length check (char_length(title) <= 120),
  constraint katfish_chats_messages_array check (jsonb_typeof(messages) = 'array'),
  constraint katfish_chats_messages_size check (octet_length(messages::text) <= 2000000)
);

create index katfish_chats_user_updated_at_idx
  on public.katfish_chats (user_id, updated_at desc);

alter table public.katfish_chats enable row level security;

create policy "Users can read their own Katfish chats"
  on public.katfish_chats for select to authenticated
  using (auth.uid() = user_id);

create policy "Users can create their own Katfish chats"
  on public.katfish_chats for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update their own Katfish chats"
  on public.katfish_chats for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own Katfish chats"
  on public.katfish_chats for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.katfish_chats to authenticated;
revoke all on public.katfish_chats from anon;

create function public.set_katfish_chat_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_katfish_chat_updated_at
before update on public.katfish_chats
for each row execute function public.set_katfish_chat_updated_at();
