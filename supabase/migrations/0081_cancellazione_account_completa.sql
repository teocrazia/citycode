-- 0082 — Cancellazione account completa (17/09/2026). Da docs/VERIFICA-SICUREZZA-2026-09-15.md, S4.
--
-- PRIMA: cancellando l'account, segnalazioni e annunci animali sparivano (FK cascade), ma feedback,
-- eventi, luoghi e comunicati passavano a user_id NULL e si portavano dietro nomi, recapiti e note
-- scritti a mano. Con il collegamento all'account perso, nessuno poteva più ripulirli.
--
-- ADESSO la Edge Function account-delete chiama questa funzione PRIMA di eliminare l'utente:
--  - suggerimenti e segnalazioni di errori (feedback): cancellati;
--  - eventi, luoghi e comunicati NON pubblicati: cancellati;
--  - eventi, luoghi e comunicati PUBBLICATI: restano (sono informazioni per la città), ma senza
--    «proposto da», note private e recapito per la redazione.
-- È ripetibile: se la pulizia dei file fallisce, la Edge Function si ferma prima di eliminare
-- l'account e al nuovo tentativo si riparte da qui senza danni.

create or replace function public.anonimizza_account(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb := '{}';
  n int;
begin
  delete from public.feedback where user_id = p_user;
  get diagnostics n = row_count; r := r || jsonb_build_object('feedback_cancellati', n);

  delete from public.eventi where user_id = p_user and stato <> 'pubblicato';
  get diagnostics n = row_count; r := r || jsonb_build_object('eventi_cancellati', n);
  update public.eventi set proposto_da = null, image_attesa = null where user_id = p_user;
  get diagnostics n = row_count; r := r || jsonb_build_object('eventi_anonimizzati', n);

  delete from public.luoghi_proposti where user_id = p_user and stato <> 'pubblicato';
  get diagnostics n = row_count; r := r || jsonb_build_object('luoghi_cancellati', n);
  update public.luoghi_proposti set proposto_da = null, note = null where user_id = p_user;
  get diagnostics n = row_count; r := r || jsonb_build_object('luoghi_anonimizzati', n);

  delete from public.comunicati where user_id = p_user and stato <> 'pubblicato';
  get diagnostics n = row_count; r := r || jsonb_build_object('comunicati_cancellati', n);
  update public.comunicati set contatto = null where user_id = p_user;
  get diagnostics n = row_count; r := r || jsonb_build_object('comunicati_anonimizzati', n);

  -- segnalazioni, animali, preferenze, notifiche, stato moderazione: cascade alla cancellazione
  -- dell'utente; si cancellano già qui perché il conteggio arrivi nell'esito.
  delete from public.segnalazioni where user_id = p_user;
  get diagnostics n = row_count; r := r || jsonb_build_object('segnalazioni_cancellate', n);
  delete from public.animali where user_id = p_user;
  get diagnostics n = row_count; r := r || jsonb_build_object('animali_cancellati', n);

  return r;
end $$;
revoke all on function public.anonimizza_account(uuid) from public, anon, authenticated;
