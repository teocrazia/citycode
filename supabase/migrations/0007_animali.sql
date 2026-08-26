-- Vigevano.city — sezione Animali (smarriti/ritrovati).
-- Stessa struttura di segnalazioni (0002+0005+0006) ma:
--  - categorie: scomparsi / ritrovati
--  - bucket Storage 'animali'
--  - NIENTE scadenza 3h (un animale smarrito resta finché non è "risolto")
--  - il trigger chiama la STESSA Edge Function della moderazione (un solo bot Telegram),
--    passando "tabella":"animali" nel body.

create table if not exists public.animali (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  categoria    text not null check (categoria in ('scomparsi','ritrovati')),
  specie       text check (specie in ('cane','gatto','altro')),
  descrizione  text,
  foto_path    text,
  lat          double precision not null,
  lon          double precision not null,
  via          text,
  nome         text,
  recapito     text,
  stato        text not null default 'in_attesa'
               check (stato in ('in_attesa','pubblicata','rifiutata','risolta')),
  created_at   timestamptz not null default now(),
  moderato_at  timestamptz
);

create index if not exists idx_animali_stato on public.animali (stato, created_at desc);
create index if not exists idx_animali_user  on public.animali (user_id);

alter table public.animali enable row level security;

-- lettura pubblica: solo gli annunci pubblicati (niente finestra temporale)
drop policy if exists "animali public read" on public.animali;
create policy "animali public read" on public.animali
  for select using (stato = 'pubblicata');

-- l'utente vede i propri (qualsiasi stato)
drop policy if exists "animali own read" on public.animali;
create policy "animali own read" on public.animali
  for select to authenticated using (auth.uid() = user_id);

-- insert: solo utenti autenticati, come se stessi, stato iniziale in_attesa
drop policy if exists "animali auth insert" on public.animali;
create policy "animali auth insert" on public.animali
  for insert to authenticated
  with check (auth.uid() = user_id and stato = 'in_attesa');

-- update/delete: solo service_role (moderazione via Edge Function), nessuna policy.

-- ---------------------------------------------------------------------------
-- Storage: bucket foto (pubblico in lettura)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('animali', 'animali', true)
on conflict (id) do nothing;

drop policy if exists "animali foto upload" on storage.objects;
create policy "animali foto upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'animali');

drop policy if exists "animali foto read" on storage.objects;
create policy "animali foto read" on storage.objects
  for select using (bucket_id = 'animali');

-- ---------------------------------------------------------------------------
-- Trigger: notifica Telegram su nuovo annuncio (riusa la Edge Function moderazione)
-- ---------------------------------------------------------------------------
create extension if not exists pg_net;

create or replace function public.notifica_animale()
returns trigger
language plpgsql
security definer
as $$
begin
  perform net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/segnalazioni-moderazione', -- ⬅️ il ref del TUO progetto Supabase
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', '<PUBLISHABLE_KEY>',                -- ⬅️ la publishable/anon key del TUO progetto
      'Authorization', 'Bearer <PUBLISHABLE_KEY>',  -- ⬅️ la publishable/anon key del TUO progetto
      -- Sostituire col MOD_SECRET corrente (vedi Supabase Secrets). NON committare il valore.
      'x-mod-secret', '<MOD_SECRET>'
    ),
    body := jsonb_build_object('tabella', 'animali', 'record', to_jsonb(NEW))
  );
  return NEW;
end;
$$;

drop trigger if exists trg_notifica_animale on public.animali;
create trigger trg_notifica_animale
  after insert on public.animali
  for each row execute function public.notifica_animale();
