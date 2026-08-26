-- Vigevano.city — lega gli eventi proposti dai cittadini all'utente che li ha inviati,
-- così può vederli con lo stato nell'area Account (come "Le mie segnalazioni").
-- user_id è NULL per le fonti automatiche (API/RSS/Eventbrite); valorizzato solo dalle proposte
-- (eventi-proponi ricava l'utente dal token JWT — non spoofabile).
alter table public.eventi
  add column if not exists user_id uuid references auth.users(id) on delete set null;
create index if not exists idx_eventi_user on public.eventi (user_id);

-- Il proprietario vede i propri eventi in QUALSIASI stato (in verifica/pubblicato/rifiutato).
-- La lettura pubblica (solo 'pubblicato') resta invariata.
drop policy if exists "eventi own read" on public.eventi;
create policy "eventi own read" on public.eventi
  for select to authenticated using (auth.uid() = user_id);
