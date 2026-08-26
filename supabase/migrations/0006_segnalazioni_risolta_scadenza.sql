-- Vigevano.city — segnalazioni: stato "risolta" (rimozione manuale via Telegram)
-- + scadenza automatica della bacheca dopo 3 ore dalla pubblicazione.

-- 1) Consenti il nuovo stato "risolta".
alter table public.segnalazioni drop constraint if exists segnalazioni_stato_check;
alter table public.segnalazioni
  add constraint segnalazioni_stato_check
  check (stato in ('in_attesa','pubblicata','rifiutata','risolta'));

-- 2) La bacheca pubblica mostra solo le segnalazioni pubblicate nelle ultime 3 ore.
--    Trascorse 3h dalla moderazione spariscono da sole (anche senza azione manuale),
--    senza bisogno di un job programmato: è la policy stessa a nasconderle.
drop policy if exists "segn public read" on public.segnalazioni;
create policy "segn public read" on public.segnalazioni
  for select using (
    stato = 'pubblicata'
    and moderato_at is not null
    and moderato_at > now() - interval '3 hours'
  );
