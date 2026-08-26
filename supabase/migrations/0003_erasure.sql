-- Vigevano.city — diritto alla cancellazione (GDPR art. 17)
-- Permette all'utente autenticato di cancellare le PROPRIE segnalazioni e foto.
-- (La cancellazione dell'account auth/email richiede service_role → Edge Function,
--  da aggiungere insieme alla moderazione Telegram.)

drop policy if exists "segn own delete" on public.segnalazioni;
create policy "segn own delete" on public.segnalazioni
  for delete to authenticated
  using (auth.uid() = user_id);

drop policy if exists "segn foto delete" on storage.objects;
create policy "segn foto delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'segnalazioni' and owner = auth.uid());
