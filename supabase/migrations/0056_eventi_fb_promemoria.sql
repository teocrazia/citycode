-- Vigevano.city — promemoria Facebook "il giorno prima" per gli eventi.
-- Colonna marker: quando un evento viene postato su FB come promemoria del giorno prima,
-- si valorizza fb_promemoria_at → il cron non lo ripubblica (idempotenza anche se gira due volte).
alter table public.eventi add column if not exists fb_promemoria_at timestamptz;
