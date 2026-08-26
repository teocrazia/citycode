-- Vigevano.city — bacheca segnalazioni: estendo la "vita" pubblica da 48h a 7 giorni.
-- Un disservizio resta rilevante per giorni; 48h erano ancora poche. La segnalazione resta
-- comunque nel DB e SEMPRE visibile al proprietario in "Le mie" (policy "segn own read", senza
-- filtro temporale) e apribile via link diretto /segnalazioni/:id. Qui cambia solo per quanto
-- tempo compare nella bacheca PUBBLICA (e quanto a lungo il link è apribile da non-proprietari).
drop policy if exists "segn public read" on public.segnalazioni;
create policy "segn public read" on public.segnalazioni
  for select using (
    stato = 'pubblicata'
    and moderato_at is not null
    and moderato_at > now() - interval '7 days'
  );
