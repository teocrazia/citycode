-- 0036 — (no-op nel template) Fix di dati reali di Vigevano.
-- Nell'app d'origine questa migration aggiungeva le coordinate lat/lon mancanti a una via
-- dell'elenco `vie` (assente da OpenStreetMap, quindi invisibile nella mappa rifiuti).
-- Nel template quei dati non esistono: il file resta come segnaposto per non alterare la
-- numerazione delle migration. Se nel tuo seed una via è senza coordinate, correggila così:
--   update public.vie set lat = ..., lon = ... where chiave = '...' and lat is null;
select 1;
