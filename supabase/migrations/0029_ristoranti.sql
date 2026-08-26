-- Vigevano.city — Ristoranti e Bar.
-- Fonte: Google Places API (New). Architettura anti-costo:
--   1) LISTA base: una Edge Function schedulata (ristoranti-fetch) fa Text Search ~settimanale
--      e fa upsert qui. L'app legge questa tabella (gratis, veloce, sempre disponibile).
--   2) DETTAGLIO (telefono/sito/orari): chiesto ON-TAP dalla EF ristoranti-dettaglio, con
--      cache 7 giorni (ristoranti_dettagli) + TETTO giornaliero di chiamate Google
--      (ristoranti_usage + funzione ristoranti_bump_usage) per blindare il costo entro pochi €.
-- Lettura pubblica sulle prime due tabelle; usage e scritture solo service_role (le EF).

-- 1) lista base ------------------------------------------------------------------------------
create table if not exists public.ristoranti (
  place_id    text primary key,              -- Google Places resource id (es. "ChIJ...")
  nome        text not null,
  categoria   text,                          -- macro-categoria nostra: ristorante|pizzeria|bar|gelateria|pub
  tipi        text[],                         -- places.types grezzi (per filtri futuri)
  indirizzo   text,
  lat         double precision not null,
  lng         double precision not null,
  valutazione real,                           -- places.rating (0..5)
  recensioni  integer,                        -- places.userRatingCount
  prezzo      smallint,                       -- 0..4 da priceLevel (null = ignoto)
  updated_at  timestamptz not null default now()
);
create index if not exists idx_ristoranti_categoria on public.ristoranti (categoria);

alter table public.ristoranti enable row level security;
drop policy if exists "ristoranti public read" on public.ristoranti;
create policy "ristoranti public read" on public.ristoranti for select using (true);
-- insert/update/delete: nessuna policy → solo service_role (la EF ristoranti-fetch).

-- 2) cache dei dettagli on-tap ---------------------------------------------------------------
-- Gli orari/telefono cambiano di rado: la cache abbatte quasi a zero le chiamate a Google.
create table if not exists public.ristoranti_dettagli (
  place_id      text primary key references public.ristoranti(place_id) on delete cascade,
  telefono      text,
  sito          text,
  orari_testo   text[],                       -- regularOpeningHours.weekdayDescriptions (display)
  orari_periodi jsonb,                         -- regularOpeningHours.periods (per calcolo "aperto ora" lato client)
  maps_url      text,                          -- googleMapsUri
  fetched_at    timestamptz not null default now()
);
alter table public.ristoranti_dettagli enable row level security;
drop policy if exists "ristoranti_dettagli public read" on public.ristoranti_dettagli;
create policy "ristoranti_dettagli public read" on public.ristoranti_dettagli for select using (true);
-- insert/update: solo service_role (la EF ristoranti-dettaglio).

-- 3) contatore giornaliero chiamate Google (tetto anti-costo) --------------------------------
create table if not exists public.ristoranti_usage (
  giorno   date primary key,
  chiamate integer not null default 0
);
alter table public.ristoranti_usage enable row level security;
-- nessuna policy → tabella invisibile al pubblico, solo service_role.

-- Incrementa il contatore di oggi SOLO se sotto il tetto. Ritorna true se la chiamata è
-- consentita (e l'ha contata), false se il tetto è già stato raggiunto (nessun incremento).
-- security definer: la EF la chiama come service_role; il for-update evita race.
create or replace function public.ristoranti_bump_usage(p_cap int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare v_count int;
begin
  select chiamate into v_count from public.ristoranti_usage where giorno = current_date for update;
  if v_count is null then
    insert into public.ristoranti_usage (giorno, chiamate) values (current_date, 1)
    on conflict (giorno) do update set chiamate = ristoranti_usage.chiamate + 1;
    return true;
  end if;
  if v_count >= p_cap then
    return false;
  end if;
  update public.ristoranti_usage set chiamate = v_count + 1 where giorno = current_date;
  return true;
end;
$$;
