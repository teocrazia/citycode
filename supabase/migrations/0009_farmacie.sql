-- Vigevano.city — sezione Farmacie di turno.
-- Fonte UFFICIALE: Federfarma Pavia (GET /Actions/PharmaciesOnDuty/{yyyyMMdd}).
-- Una Edge Function schedulata (farmacie-turni) pre-carica una finestra di giorni e fa
-- upsert qui. L'app legge la farmacia di turno "di oggi" (e i prossimi giorni) da qui,
-- così resta consultabile anche se la fonte è momentaneamente irraggiungibile.

create table if not exists public.farmacie_turni (
  data       date not null,            -- giorno di turno (chiave)
  nome       text not null,            -- ragione sociale (Title Case)
  indirizzo  text not null,
  cap        text,
  localita   text not null default 'Vigevano',
  telefono   text,
  orario     text,                     -- es. "dalle 8:30 fino alle 8:30 del giorno dopo"
  lat        double precision,
  lng        double precision,
  updated_at timestamptz not null default now(),
  primary key (data, nome)             -- più farmacie nello stesso giorno = righe distinte
);

create index if not exists idx_farmacie_turni_data on public.farmacie_turni (data);

alter table public.farmacie_turni enable row level security;

-- lettura pubblica: i turni non sono dati sensibili
drop policy if exists "farmacie_turni public read" on public.farmacie_turni;
create policy "farmacie_turni public read" on public.farmacie_turni
  for select using (true);

-- insert/update/delete: nessuna policy → solo service_role (la Edge Function).
