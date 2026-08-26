-- 0053 — Proposte di società sportive / associazioni segnalate dai cittadini.
-- Flusso come gli eventi: il form (EF proponi-luogo) inserisce stato 'in_attesa' + geocodifica
-- l'indirizzo; il bot admin approva/rifiuta (callback ok/no); da 'pubblicato' compaiono in mappa
-- (Sport = tipo 'societa', Comunità = tipo 'associazione') unendosi ai dati statici curati.

create table if not exists public.luoghi_proposti (
  id           uuid primary key default gen_random_uuid(),
  tipo         text not null check (tipo in ('societa','associazione')),
  nome         text not null,
  categoria    text,          -- sport (società) o ambito (associazione)
  indirizzo    text,
  tel          text,
  email        text,
  sito         text,
  facebook     text,
  instagram    text,
  note         text,
  lat          double precision,
  lng          double precision,
  proposto_da  text,
  stato        text not null default 'in_attesa'
               check (stato in ('in_attesa','pubblicato','rifiutato')),
  created_at   timestamptz not null default now(),
  moderato_at  timestamptz
);

create index if not exists idx_luoghi_proposti_stato on public.luoghi_proposti (tipo, stato);

alter table public.luoghi_proposti enable row level security;

-- Lettura pubblica: solo i luoghi approvati. Scritture (insert/update) solo service_role (le EF).
drop policy if exists "luoghi_proposti public read" on public.luoghi_proposti;
create policy "luoghi_proposti public read" on public.luoghi_proposti
  for select using (stato = 'pubblicato');
