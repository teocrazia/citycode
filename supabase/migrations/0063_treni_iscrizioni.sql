-- Notifiche push per i Treni: fasce orarie + direzione, un'iscrizione per device (come allerte_iscrizioni).
-- Solo giorni feriali (logica in treni-realtime, non qui). Cache di iscrizione, non storicizzazione.

create table public.treni_iscrizioni (
  endpoint    text primary key,
  p256dh      text not null,
  auth        text not null,
  stazione    text not null,              -- stop_id chiave, es. 'S01061' (Vigevano)
  direzione   text,                       -- 'milano' | 'mortara' | null (entrambe le direzioni)
  fasce       text[] not null default '{}', -- sottoinsieme di ('6-9','9-17','17-22'); vuoto = tutte
  created_at  timestamptz not null default now()
);

alter table public.treni_iscrizioni enable row level security;
-- Nessuna policy pubblica: solo la Edge Function (service role) legge/scrive questa tabella,
-- esattamente come traffico_iscrizioni e allerte_iscrizioni.
