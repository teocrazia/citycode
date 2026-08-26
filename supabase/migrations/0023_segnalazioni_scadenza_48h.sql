-- Vigevano.city — bacheca segnalazioni: estendo la scadenza da 3h a 48h.
-- Le 3 ore di 0006 erano troppo poche (un disservizio resta rilevante per giorni).
-- La segnalazione resta comunque nel DB e visibile al proprietario in "Le mie"; qui
-- cambia solo per quanto tempo compare nella bacheca PUBBLICA dopo la moderazione.

drop policy if exists "segn public read" on public.segnalazioni;
create policy "segn public read" on public.segnalazioni
  for select using (
    stato = 'pubblicata'
    and moderato_at is not null
    and moderato_at > now() - interval '48 hours'
  );
