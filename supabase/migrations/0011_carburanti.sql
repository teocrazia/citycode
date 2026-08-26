-- Vigevano.city — layer mappa "Carburanti" (prezzi distributori).
-- Fonte UFFICIALE: MIMIT Osservaprezzi (open data, aggiornamento giornaliero).
--   anagrafica: https://www.mimit.gov.it/images/exportCSV/anagrafica_impianti_attivi.csv
--   prezzi:     https://www.mimit.gov.it/images/exportCSV/prezzo_alle_8.csv
--   separatore '|', riga 1 = "Estrazione del ...", riga 2 = intestazione.
-- Una Edge Function schedulata (carburanti-prezzi) scarica i due CSV, filtra gli impianti
-- di Vigevano (Comune+Provincia), unisce i prezzi e fa upsert qui. L'app legge questa tabella
-- per il layer mappa ⛽, così resta consultabile anche se la fonte è irraggiungibile.

create table if not exists public.carburanti (
  id_impianto      bigint primary key,        -- idImpianto MIMIT (chiave stabile)
  bandiera         text,                      -- marchio (Q8, Eni, Pompe Bianche, ...)
  nome             text,                      -- nome impianto / ragione sociale
  indirizzo        text,
  comune           text not null default 'Vigevano',
  lat              double precision,
  lng              double precision,
  -- prezzi €/litro: preferito il self-service (quello esposto in strada); servito a parte.
  benzina          numeric(5,3),
  benzina_servito  numeric(5,3),
  gasolio          numeric(5,3),
  gasolio_servito  numeric(5,3),
  gpl              numeric(5,3),
  metano           numeric(5,3),
  aggiornato       date,                      -- data ultima comunicazione prezzi (dtComu)
  updated_at       timestamptz not null default now()
);

create index if not exists idx_carburanti_comune on public.carburanti (comune);

alter table public.carburanti enable row level security;

-- lettura pubblica: i prezzi carburanti sono dati aperti, non sensibili
drop policy if exists "carburanti public read" on public.carburanti;
create policy "carburanti public read" on public.carburanti
  for select using (true);

-- insert/update/delete: nessuna policy → solo service_role (la Edge Function).
