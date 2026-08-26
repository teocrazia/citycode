-- Vigevano.city — sezione Segnalazioni (M3)
-- Tabella segnalazioni + Storage foto + RLS. Auth utenti via magic link.

-- ---------------------------------------------------------------------------
-- segnalazioni
-- ---------------------------------------------------------------------------
create table if not exists public.segnalazioni (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  categoria    text not null
               check (categoria in ('buche','perdite','incidenti','furti','rifiuti')),
  descrizione  text,
  foto_path    text,                 -- path nel bucket Storage 'segnalazioni'
  lat          double precision not null,
  lon          double precision not null,
  via          text,
  stato        text not null default 'in_attesa'
               check (stato in ('in_attesa','pubblicata','rifiutata')),
  created_at   timestamptz not null default now(),
  moderato_at  timestamptz
);

create index if not exists idx_segn_stato on public.segnalazioni (stato, created_at desc);
create index if not exists idx_segn_user  on public.segnalazioni (user_id);

alter table public.segnalazioni enable row level security;

-- lettura pubblica: solo le segnalazioni pubblicate
drop policy if exists "segn public read" on public.segnalazioni;
create policy "segn public read" on public.segnalazioni
  for select using (stato = 'pubblicata');

-- l'utente vede le proprie (qualsiasi stato)
drop policy if exists "segn own read" on public.segnalazioni;
create policy "segn own read" on public.segnalazioni
  for select to authenticated using (auth.uid() = user_id);

-- insert: solo utenti autenticati, come se stessi, stato iniziale in_attesa
drop policy if exists "segn auth insert" on public.segnalazioni;
create policy "segn auth insert" on public.segnalazioni
  for insert to authenticated
  with check (auth.uid() = user_id and stato = 'in_attesa');

-- update/delete: nessuna policy per anon/authenticated → solo service_role
-- (la moderazione via bot Telegram userà la service key lato Edge Function)

-- ---------------------------------------------------------------------------
-- Storage: bucket foto (pubblico in lettura)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('segnalazioni', 'segnalazioni', true)
on conflict (id) do nothing;

-- upload: solo utenti autenticati nel bucket segnalazioni
drop policy if exists "segn foto upload" on storage.objects;
create policy "segn foto upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'segnalazioni');

-- lettura pubblica del bucket
drop policy if exists "segn foto read" on storage.objects;
create policy "segn foto read" on storage.objects
  for select using (bucket_id = 'segnalazioni');
