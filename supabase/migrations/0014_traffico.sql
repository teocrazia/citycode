-- Vigevano.city — Traffico sulle strade provinciali (stato verde/giallo/rosso + push incidenti).
-- La Edge Function `traffico` (cron ~15 min) interroga TomTom (flow per ogni punto della tratta +
-- incidenti su tutta l'area) e aggiorna livello/descrizione qui. Ogni tratta copre un tratto di
-- strada (più punti campionati sulla carreggiata via OSRM), non un singolo punto. La sezione
-- Traffico legge questa tabella; chi si iscrive a una strada riceve una push quando peggiora.

create table if not exists public.traffico (
  id           text primary key,            -- es. 'esempiopoli-capoluogo'
  nome         text not null,               -- es. 'SP1 → Capoluogo'
  ordine       int not null default 0,
  punti        jsonb not null,              -- array di [lat, lng] lungo la tratta
  livello      int not null default -1 check (livello in (-1,0,1,2)), -- -1 n/d, 0 verde, 1 giallo, 2 rosso
  descrizione  text,
  incidente    boolean not null default false,
  updated_at   timestamptz
);

-- SEGMENTI D'ESEMPIO — sostituisci con le direttrici della tua città
insert into public.traffico (id, nome, ordine, punti) values
  ('esempiopoli-capoluogo','SP1 → Capoluogo',0,
    '[[45.001,9.001],[45.012,9.015],[45.025,9.03],[45.04,9.045]]'::jsonb),
  ('esempiopoli-borgo','Verso Borgo Esempio',1,
    '[[45.001,8.999],[44.99,8.985],[44.98,8.97]]'::jsonb)
on conflict (id) do nothing;

alter table public.traffico enable row level security;
drop policy if exists "traffico public read" on public.traffico;
create policy "traffico public read" on public.traffico for select using (true);
-- update: solo service_role (la Edge Function).

-- Iscrizioni push per singola strada (riusa la PushSubscription del browser).
create table if not exists public.traffico_iscrizioni (
  endpoint   text not null,
  tratta     text not null references public.traffico (id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now(),
  primary key (endpoint, tratta)
);

create index if not exists idx_traffico_isc_tratta on public.traffico_iscrizioni (tratta);

alter table public.traffico_iscrizioni enable row level security;
drop policy if exists "traffico isc insert" on public.traffico_iscrizioni;
create policy "traffico isc insert" on public.traffico_iscrizioni for insert with check (true);
drop policy if exists "traffico isc delete" on public.traffico_iscrizioni;
create policy "traffico isc delete" on public.traffico_iscrizioni for delete using (true);
-- niente SELECT pubblica: le legge solo la Edge Function (service role).
