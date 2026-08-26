-- Personalizzazione Home per utente registrato: preferiti (in alto), sezioni nascoste, ordine.
-- Account-based: ogni utente legge/scrive SOLO la propria riga (RLS su auth.uid()).

create table if not exists public.home_prefs (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  preferiti  jsonb not null default '[]'::jsonb,  -- path tile fissate in alto, in ordine
  nascoste   jsonb not null default '[]'::jsonb,  -- path tile nascoste
  ordine     jsonb not null default '[]'::jsonb,  -- ordine delle tile non-preferite
  updated_at timestamptz not null default now()
);

alter table public.home_prefs enable row level security;

drop policy if exists "home_prefs own select" on public.home_prefs;
create policy "home_prefs own select" on public.home_prefs
  for select using (auth.uid() = user_id);

drop policy if exists "home_prefs own insert" on public.home_prefs;
create policy "home_prefs own insert" on public.home_prefs
  for insert with check (auth.uid() = user_id);

drop policy if exists "home_prefs own update" on public.home_prefs;
create policy "home_prefs own update" on public.home_prefs
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update on public.home_prefs to authenticated;
