-- 0079 — Traffico in città (14 settembre 2026).
--
-- Gli incidenti TomTom si leggevano già con UNA richiesta per un riquadro che copre tutte le
-- tratte (e quindi tutta la città), ma si tenevano solo quelli sulle tratte extraurbane. Da qui in
-- poi la Edge Function `traffico` salva anche quelli dentro il confine comunale: incidenti,
-- chiusure, lavori e pericoli. Nessuna chiamata TomTom in più.
--
-- Durata: TomTom restituisce solo gli eventi IN CORSO (timeValidityFilter=present). Quando un
-- evento non compare più in una lettura riuscita, qui diventa `attivo = false` con l'ora di fine;
-- le righe concluse si cancellano dopo 7 giorni.

create table if not exists public.traffico_citta (
  id            text primary key,          -- id TomTom (o posizione+categoria se manca)
  tipo          text not null check (tipo in ('incidente', 'chiusura', 'lavori', 'pericolo')),
  categoria     int,                       -- iconCategory TomTom
  descrizione   text,
  da            text,                      -- tratto interessato, come lo descrive TomTom
  a             text,
  strada        text,                      -- sigla strada (roadNumbers), se c'è
  lat           double precision not null,
  lng           double precision not null,
  geometria     jsonb,                     -- [[lat,lng],…] del tratto, se è una linea
  ritardo_s     int,
  lunghezza_m   int,
  magnitudo     int,
  inizio        timestamptz,               -- startTime TomTom
  fine_prevista timestamptz,               -- endTime TomTom (stima)
  luogo         text,                      -- indirizzo da reverse-geocoding (incidenti e chiusure)
  preciso       boolean,
  attivo        boolean not null default true,
  visto_dal     timestamptz not null default now(),
  visto_ultima  timestamptz not null default now(),
  terminato_at  timestamptz
);
create index if not exists traffico_citta_attivo_idx on public.traffico_citta (attivo, tipo);

alter table public.traffico_citta enable row level security;
drop policy if exists "traffico_citta lettura pubblica" on public.traffico_citta;
create policy "traffico_citta lettura pubblica" on public.traffico_citta
  for select to anon, authenticated using (attivo or terminato_at > now() - interval '1 day');
-- Scrive solo la Edge Function (service role).
