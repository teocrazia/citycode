-- 0059 — luoghi_proposti: descrizione pubblica + utente proponente.
-- (1) descrizione: testo pubblico mostrato nel popup della mappa (le "note" restano solo per chi
--     modera, non vengono mai pubblicate — comportamento già esistente, invariato).
-- (2) user_id: come per gli eventi (0058), lega la proposta all'account di chi la invia (JWT non
--     spoofabile) così l'EF di moderazione può notificargli l'esito (approvata/rifiutata).

alter table public.luoghi_proposti
  add column if not exists descrizione text,
  add column if not exists user_id uuid references auth.users(id) on delete set null;

create index if not exists idx_luoghi_proposti_user on public.luoghi_proposti (user_id);

drop policy if exists "luoghi_proposti own read" on public.luoghi_proposti;
create policy "luoghi_proposti own read" on public.luoghi_proposti
  for select to authenticated using (auth.uid() = user_id);
