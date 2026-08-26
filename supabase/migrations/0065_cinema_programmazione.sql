-- Programmazione film del Movie Planet Parona (unico cinema della zona con una fonte ufficiale
-- strutturata e analizzabile: printProg.php sul sito del gruppo). Cache sovrascritta a ogni fetch,
-- non un archivio storico — stesso spirito delle tabelle treni_*.
create table public.cinema_programmazione (
  id            uuid primary key default gen_random_uuid(),
  cinema        text not null,        -- slug, es. 'movie-planet-parona'
  film          text not null,
  giorno        date not null,
  orari         text[] not null,      -- es. ['17:30','20:30','21:00']
  aggiornato_at timestamptz not null default now()
);
create index idx_cinema_prog_cinema_giorno on public.cinema_programmazione (cinema, giorno);

alter table public.cinema_programmazione enable row level security;
create policy "cinema_programmazione: lettura pubblica"
  on public.cinema_programmazione for select
  to anon, authenticated
  using (true);
-- Nessuna policy di scrittura per anon/authenticated: solo la Edge Function (service role).
