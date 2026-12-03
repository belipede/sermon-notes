-- Sync v2 + sharing groundwork. Run once in Supabase > SQL Editor, BEFORE the new app version goes live.
-- Safe to run more than once. Changes nothing in existing notes.

-- 1. Server-side timestamp on every saved note. Devices pull by this, not by the phone's clock,
--    so notes written offline and uploaded later are never missed.
alter table public.notes add column if not exists server_updated_at timestamptz not null default clock_timestamp();

create or replace function public.set_server_updated_at() returns trigger
language plpgsql as $$
begin
  new.server_updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists notes_server_updated_at on public.notes;
create trigger notes_server_updated_at before insert or update on public.notes
  for each row execute function public.set_server_updated_at();

create index if not exists notes_user_server on public.notes (user_id, server_updated_at);

-- 2. Sharing groundwork: "same sermon" key (church|date|service), readable by the server
--    so friends' notes on one sermon can be matched later. Filled from the note itself.
alter table public.notes add column if not exists sermon_key text generated always as (nullif(data->>'sermonKey', '')) stored;
create index if not exists notes_sermon_key on public.notes (sermon_key) where sermon_key is not null;

-- 3. Profiles: a display name per account (for sharing and groups later).
create table if not exists public.profiles (
  id            uuid primary key default auth.uid() references auth.users on delete cascade,
  display_name  text check (char_length(display_name) <= 60),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for all to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);
grant select, insert, update, delete on public.profiles to authenticated;

-- 4. Private photo storage. Each person's photos sit in a folder named after their user id;
--    only they can read or write it. Sharing will later add a read rule for group members.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "own photos read" on storage.objects;
drop policy if exists "own photos insert" on storage.objects;
drop policy if exists "own photos update" on storage.objects;
drop policy if exists "own photos delete" on storage.objects;
create policy "own photos read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own photos insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own photos update" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
