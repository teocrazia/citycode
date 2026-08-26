-- Serve per sapere quando una corsa finisce DAVVERO (non alla stazione chiave, alla sua vera
-- destinazione finale — spesso fuori dalle stazioni chiave, es. Alessandria): così un treno già
-- passato dalla stazione scelta ma ancora in viaggio resta visibile (opacizzato) finché non arriva
-- a fine corsa, invece di sparire dopo pochi minuti fissi.
alter table public.treni_corse add column if not exists arrivo_capolinea text;
