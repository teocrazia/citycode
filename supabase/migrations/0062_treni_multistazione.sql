-- Treni Trenord — passaggio da "sola Vigevano" a "poche stazioni chiave" sulla linea R31
-- (l'utente sceglie la stazione; entrambe le direzioni). Le tabelle treni sono una CACHE vuota
-- (la policy Trenord vieta la storicizzazione): le rifacciamo pulite.
--
-- Stazioni chiave: Mortara, Parona Lomellina, Vigevano, Abbiategrasso, Albairate,
-- Milano S.Cristoforo, Milano Rogoredo. La lista "di verità" è in _shared/trenord.ts (EF).

drop table if exists public.treni_realtime;
drop table if exists public.treni_fermate;
drop table if exists public.treni_corse cascade;

-- Una riga per corsa (trip): metadati e capolinea.
create table public.treni_corse (
  trip_id       text primary key,
  numero        text not null,   -- trip_short_name, es. "R31 - 10016"
  linea         text not null,   -- route_short_name, es. "R31"
  origine       text not null,   -- prima fermata della corsa
  destinazione  text not null,   -- ultima fermata della corsa (capolinea)
  verso_milano  boolean not null, -- precalcolato: il capolinea è lato Milano
  service_id    text not null
);

-- Una riga per (corsa × stazione chiave in cui ferma): l'orario di passaggio a quella stazione.
-- Gli orari sono TESTO (il GTFS usa ore ≥ 24 dopo mezzanotte, es. "24:23"): dati verbatim.
create table public.treni_fermate (
  trip_id        text not null,
  stop_id        text not null,
  stop_name      text not null,
  partenza       text,            -- "HH:MM:SS" di partenza da questa stazione
  arrivo         text,            -- "HH:MM:SS" di arrivo a questa stazione
  stop_sequence  int  not null,
  ultima_fermata boolean not null default false,  -- capolinea della corsa: qui il treno arriva, non riparte
  primary key (trip_id, stop_id)
);
create index treni_fermate_stop_idx on public.treni_fermate (stop_id);

-- Stato in tempo reale per (corsa × stazione): ritardo alla stazione e soppressione. Sovrascritto ogni minuto.
create table public.treni_realtime (
  trip_id       text not null,
  stop_id       text not null,
  ritardo_min   int,                       -- minuti (Trenord devia dallo standard GTFS che vuole i secondi)
  soppresso     boolean not null default false,
  aggiornato_at timestamptz not null default now(),
  primary key (trip_id, stop_id)
);

alter table public.treni_corse    enable row level security;
alter table public.treni_fermate  enable row level security;
alter table public.treni_realtime enable row level security;

drop policy if exists "treni_corse_read" on public.treni_corse;
create policy "treni_corse_read" on public.treni_corse for select using (true);
drop policy if exists "treni_fermate_read" on public.treni_fermate;
create policy "treni_fermate_read" on public.treni_fermate for select using (true);
drop policy if exists "treni_realtime_read" on public.treni_realtime;
create policy "treni_realtime_read" on public.treni_realtime for select using (true);

-- treni_date e treni_meta restano invariate (create in 0061).
