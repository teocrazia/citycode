-- Vigevano.city — campi extra segnalazioni: nome segnalante + recapito.
-- (la colonna `via` esiste già dalla 0002, la riempiamo via reverse-geocoding)
alter table public.segnalazioni add column if not exists nome text;
alter table public.segnalazioni add column if not exists recapito text;
