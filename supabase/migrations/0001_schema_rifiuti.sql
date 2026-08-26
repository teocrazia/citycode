-- Vigevano.city — M1: schema della sezione Rifiuti
-- Postgres / Supabase. Lettura pubblica (anon), scrittura solo admin.
-- Riferimento: docs/superpowers/specs/2026-06-17-...-design.md §3

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- tipi_rifiuto
-- ---------------------------------------------------------------------------
create table if not exists public.tipi_rifiuto (
  id      uuid primary key default gen_random_uuid(),
  codice  text not null unique
          check (codice in ('plastica','carta','organico','secco','vetro_lattine')),
  nome    text not null,
  colore  text not null,   -- colore UI (hex), convenzione IT
  icona   text,            -- nome icona
  ordine  smallint not null default 0
);

-- ---------------------------------------------------------------------------
-- vie (805 vie: union elenchi + OSM + override)
-- ---------------------------------------------------------------------------
create table if not exists public.vie (
  id      uuid primary key default gen_random_uuid(),
  nome    text not null,
  zona    text not null check (zona in ('centro','citta','misto')),
  chiave  text not null unique,             -- chiave normalizzata per ricerca/match
  lat     double precision,                 -- nullable: vie non in OSM
  lon     double precision,
  fonte   text,                             -- elenco_centro | elenco_citta | osm_default | override_manuale
  note    text                              -- es. caso Trivulzio (misto, split civici)
);

create index if not exists idx_vie_chiave on public.vie (chiave);
create index if not exists idx_vie_zona   on public.vie (zona);

-- ---------------------------------------------------------------------------
-- zone_geo (poligoni GeoJSON per mappa + classificazione GPS)
-- ---------------------------------------------------------------------------
create table if not exists public.zone_geo (
  zona      text primary key check (zona in ('centro','citta')),
  poligono  jsonb not null   -- GeoJSON (Feature/Polygon)
);

-- ---------------------------------------------------------------------------
-- esposizione (regole orari, variano per zona)
-- ---------------------------------------------------------------------------
create table if not exists public.esposizione (
  zona           text primary key check (zona in ('centro','citta')),
  testo_generale text not null,
  testo_vetro    text not null
);

-- ---------------------------------------------------------------------------
-- calendario (output parsing PDF: una riga per raccolta prevista)
-- ---------------------------------------------------------------------------
create table if not exists public.calendario (
  id            uuid primary key default gen_random_uuid(),
  data          date not null,
  zona          text not null check (zona in ('centro','citta')),
  utenza        text not null check (utenza in ('domestica','negozi','bar_ristoranti')),
  tipo_rifiuto  text not null references public.tipi_rifiuto (codice),
  unique (data, zona, utenza, tipo_rifiuto)
);

create index if not exists idx_calendario_lookup on public.calendario (data, zona, utenza);

-- ---------------------------------------------------------------------------
-- centri_conferimento (isole ecologiche)
-- ---------------------------------------------------------------------------
create table if not exists public.centri_conferimento (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null unique,
  indirizzo  text,
  lat        double precision,
  lon        double precision,
  materiali  text[] not null default '{}',
  orari      jsonb,           -- giorni/orari di apertura
  accesso    text,            -- requisiti (TARI, documento, residenza)
  note       text
);

-- ---------------------------------------------------------------------------
-- impostazioni (chiave/valore: anno attivo, contatti ASM ISA, ingombranti...)
-- ---------------------------------------------------------------------------
create table if not exists public.impostazioni (
  chiave  text primary key,
  valore  jsonb not null
);

-- ---------------------------------------------------------------------------
-- RLS: lettura pubblica (anon), scrittura riservata (service_role / admin)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'tipi_rifiuto','vie','zone_geo','esposizione',
    'calendario','centri_conferimento','impostazioni'
  ] loop
    execute format('alter table public.%I enable row level security;', t);
    execute format(
      'drop policy if exists "public read %1$s" on public.%1$I;', t);
    execute format(
      'create policy "public read %1$s" on public.%1$I for select using (true);', t);
  end loop;
end $$;
