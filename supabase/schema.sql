-- Full schema for a NEW Supabase project. Run once in Supabase > SQL Editor.
-- An existing project: run the files in supabase/migrations/ instead, oldest first.
create table if not exists public.notes (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  data        jsonb not null,
  updated_at  bigint not null,
  deleted     boolean not null default false
);
create index if not exists notes_user_updated on public.notes (user_id, updated_at);

alter table public.notes enable row level security;

drop policy if exists "own notes" on public.notes;
create policy "own notes" on public.notes
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.notes to authenticated;

-- Then run: supabase/migrations/2026-12-03-sync-v2-sharing-groundwork.sql
