-- Vigevano.city — Segnalazioni/Animali:
--   1) nuovo stato "in_carico" (presa in carico dall'amministrazione, via Telegram);
--   2) colonna sollecitato_at = ultimo sollecito Telegram (loop re-notifica per i record
--      rimasti in_attesa oltre 3h);
--   3) tabella push_utenti = iscrizione push legata all'ACCOUNT (per avvisare l'utente sui
--      cambi di stato della sua segnalazione/annuncio). Scritta solo dalle Edge Function (service role).

-- 1) Stato "in_carico" -------------------------------------------------------
-- segnalazioni: il vincolo si chiama segnalazioni_stato_check (vedi 0006).
alter table public.segnalazioni drop constraint if exists segnalazioni_stato_check;
alter table public.segnalazioni
  add constraint segnalazioni_stato_check
  check (stato in ('in_attesa','in_carico','pubblicata','rifiutata','risolta'));

-- animali: il vincolo è inline (nome auto-generato) → trovalo e sostituiscilo.
do $$
declare c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace ns on ns.oid = rel.relnamespace
    where ns.nspname = 'public' and rel.relname = 'animali' and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%in_attesa%'
  loop
    execute format('alter table public.animali drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.animali
  add constraint animali_stato_check
  check (stato in ('in_attesa','in_carico','pubblicata','rifiutata','risolta'));

-- 2) sollecitato_at ----------------------------------------------------------
alter table public.segnalazioni add column if not exists sollecitato_at timestamptz;
alter table public.animali      add column if not exists sollecitato_at timestamptz;

-- 3) push_utenti (iscrizione push per account) -------------------------------
create table if not exists public.push_utenti (
  user_id    uuid not null references auth.users (id) on delete cascade,
  endpoint   text not null,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, endpoint)
);
create index if not exists idx_push_utenti_user on public.push_utenti (user_id);

alter table public.push_utenti enable row level security;
-- Nessuna policy pubblica: solo le Edge Function (service role) leggono/scrivono questa tabella.
