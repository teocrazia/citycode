-- Treni Trenord a Vigevano — CACHE dell'ultimo feed GTFS (Static + Realtime) via API E015.
--
-- ⚠️ La policy Trenord vieta esplicitamente la STORICIZZAZIONE dei dati: qui non c'è nessuna tabella
-- di storico. Ogni tabella è una fotografia dell'ULTIMO feed, sovrascritta a ogni aggiornamento, e le
-- date passate vengono potate. Nessun dato viene manipolato: i ritardi sono esposti come li manda
-- Trenord (in MINUTI: verificato, deviano dallo standard GTFS che vorrebbe i secondi).
--
-- Vigevano è la fermata `S01061`, sulla linea R31 Mortara–Milano.

-- Orario: le corse che fermano a Vigevano (dal GTFS Static, ~98). Rinfrescato una volta al giorno.
create table if not exists public.treni_corse (
  trip_id       text primary key,
  numero        text not null,   -- trip_short_name, es. "R31 - 10016"
  linea         text not null,   -- route_short_name, es. "R31"
  origine       text not null,   -- prima fermata della corsa
  destinazione  text not null,   -- ultima fermata della corsa
  -- ATTENZIONE: orari come TESTO, non `time`. Il GTFS usa ore ≥ 24 per le corse che proseguono dopo
  -- mezzanotte (es. "24:23:00" = 00:23 del giorno dopo), che il tipo `time` di Postgres rifiuta. La
  -- policy Trenord vieta di manipolare i dati: li teniamo verbatim e li normalizziamo in visualizzazione.
  partenza      text not null,   -- "HH:MM:SS" di partenza DA Vigevano (l'ora può essere ≥ 24)
  arrivo        text,            -- "HH:MM:SS" di arrivo A Vigevano
  service_id    text not null
);

-- Giorni in cui ciascun service_id è attivo (da calendar_dates.txt), solo da oggi in avanti.
create table if not exists public.treni_date (
  service_id text not null,
  data       date not null,
  primary key (service_id, data)
);
create index if not exists treni_date_data_idx on public.treni_date (data);

-- Stato in tempo reale dell'ultimo feed: ritardo e soppressioni. Sovrascritto ogni minuto.
create table if not exists public.treni_realtime (
  trip_id       text primary key,
  ritardo_min   int,                      -- come da feed Trenord: minuti, può essere negativo (in anticipo)
  soppresso     boolean not null default false,
  aggiornato_at timestamptz not null default now()
);

-- Ultimo aggiornamento dei dati: la policy ne impone l'esposizione all'utenza.
create table if not exists public.treni_meta (
  id            int primary key default 1,
  feed_ts       timestamptz,   -- timestamp dichiarato dal feed realtime di Trenord
  static_ts     timestamptz,   -- quando abbiamo preso l'ultimo GTFS static
  aggiornato_at timestamptz not null default now(),
  constraint treni_meta_riga_unica check (id = 1)
);
insert into public.treni_meta (id) values (1) on conflict (id) do nothing;

alter table public.treni_corse    enable row level security;
alter table public.treni_date     enable row level security;
alter table public.treni_realtime enable row level security;
alter table public.treni_meta     enable row level security;

drop policy if exists "treni_corse_read" on public.treni_corse;
create policy "treni_corse_read" on public.treni_corse for select using (true);
drop policy if exists "treni_date_read" on public.treni_date;
create policy "treni_date_read" on public.treni_date for select using (true);
drop policy if exists "treni_realtime_read" on public.treni_realtime;
create policy "treni_realtime_read" on public.treni_realtime for select using (true);
drop policy if exists "treni_meta_read" on public.treni_meta;
create policy "treni_meta_read" on public.treni_meta for select using (true);
