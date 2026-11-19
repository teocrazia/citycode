-- citycode — Bar e ristoranti da OpenStreetMap (novembre 2026).
--
-- Prima la sezione usava Google Places (migration 0029/0030, function ristoranti-*). Salvare quei
-- dati nel proprio database e mostrarli su una mappa non Google (qui OpenStreetMap) viola i
-- termini di Google Maps Platform (Service Specific Terms §14.2-14.3, clausole «No Scraping» e
-- «No Use With Non-Google Maps»). Ora i locali arrivano da OpenStreetMap (licenza ODbL, si
-- possono salvare con l'attribuzione «© OpenStreetMap contributors») tramite la Edge Function
-- `locali-osm`, che gira una volta a settimana (supabase/cron/cron-locali-osm.sql).
-- Per orari, foto e recensioni l'app rimanda a Google Maps con un semplice link (consentito).
--
-- Se avete anche un elenco vostro (Comune, associazioni, rilievo sul posto) potete inserirlo in
-- questa tabella con fonte = 'elenco': la function OSM non lo tocca.

create table if not exists public.locali (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  categoria   text not null check (categoria in ('ristorante','pizzeria','bar','gelateria','pub')),
  via         text,
  civico      text,
  lat         double precision not null,
  lng         double precision not null,
  -- 'osm' (posizione da OpenStreetMap) | 'manuale' (spostata dall'admin: la sync non la tocca)
  -- | 'centro via' (indicativa, per elenchi propri geolocalizzati solo sulla via)
  precisione  text not null default 'osm',
  fonte       text not null default 'osm',      -- 'osm' | 'elenco'
  osm_id      text unique,                       -- es. 'node/123'
  telefono    text,
  sito        text,
  orari_osm   text,                              -- opening_hours di OSM, testo grezzo
  attivo      boolean not null default true,     -- false = chiuso/nascosto
  nascosto_admin boolean not null default false, -- nascosto a mano: la sync non lo riattiva
  aggiornato  timestamptz not null default now()
);
create index if not exists idx_locali_categoria on public.locali (categoria) where attivo;

alter table public.locali enable row level security;
drop policy if exists "locali lettura pubblica" on public.locali;
create policy "locali lettura pubblica" on public.locali for select using (attivo);

-- Supabase dal 30/10/2026 non dà più i permessi alle tabelle nuove (vedi 0089).
grant select on public.locali to anon, authenticated;
grant select, insert, update, delete on public.locali to service_role;

-- Spostare il pallino di un locale (solo admin).
create or replace function public.admin_sposta_locale(p_id uuid, p_lat double precision, p_lng double precision)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.sono_admin() then
    raise exception 'Solo per amministratori.' using errcode = '42501';
  end if;
  if p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Coordinate non valide.';
  end if;
  update public.locali set lat = p_lat, lng = p_lng, precisione = 'manuale', aggiornato = now()
  where id = p_id;
end $$;
revoke all on function public.admin_sposta_locale(uuid, double precision, double precision) from public, anon;
grant execute on function public.admin_sposta_locale(uuid, double precision, double precision) to authenticated;

-- Nascondere un locale chiuso (solo admin). Conviene anche correggerlo su OpenStreetMap.
create or replace function public.admin_nascondi_locale(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.sono_admin() then
    raise exception 'Solo per amministratori.' using errcode = '42501';
  end if;
  update public.locali set attivo = false, nascosto_admin = true, aggiornato = now() where id = p_id;
end $$;
revoke all on function public.admin_nascondi_locale(uuid) from public, anon;
grant execute on function public.admin_nascondi_locale(uuid) to authenticated;

-- Via le tabelle di Google Places (dati che non si possono conservare).
drop function if exists public.ristoranti_bump_usage(int);
drop table if exists public.ristoranti_dettagli;
drop table if exists public.ristoranti_usage;
drop table if exists public.ristoranti;
