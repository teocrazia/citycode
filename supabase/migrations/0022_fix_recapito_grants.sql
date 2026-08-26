-- Vigevano.city — privacy recapito: FIX di 0015 (che era inefficace).
--
-- 0015 faceva `revoke select (recapito) ... from anon, authenticated`, ma in PostgreSQL un
-- REVOKE a livello-COLONNA non sottrae nulla da un GRANT a livello-TABELLA: anon/authenticated
-- hanno `GRANT SELECT` sull'intera tabella (default Supabase), quindi continuavano a poter
-- leggere `recapito` via REST diretto (`?select=recapito` → HTTP 200, non 403). Verificato.
--
-- Soluzione corretta: revocare il SELECT di TABELLA e ri-concederlo SOLO sulle colonne non
-- sensibili (tutte tranne `recapito`). Così `recapito` non è più selezionabile da anon/
-- authenticated, mentre service_role (moderazione Telegram) — che ha grant propri e bypassa
-- l'RLS — continua a leggerlo. L'app non legge mai `recapito` lato client (usa liste di
-- colonne esplicite), quindi nessun impatto sul frontend. INSERT/UPDATE/DELETE invariati
-- (privilegi separati, gestiti dalle policy RLS).

-- segnalazioni: colonne = id,user_id,categoria,descrizione,foto_path,lat,lon,via,stato,
--               created_at,moderato_at,nome,recapito  → escludo recapito
revoke select on public.segnalazioni from anon, authenticated;
grant select (
  id, user_id, categoria, descrizione, foto_path, lat, lon, via,
  stato, created_at, moderato_at, nome
) on public.segnalazioni to anon, authenticated;

-- animali: colonne = id,user_id,categoria,specie,descrizione,foto_path,lat,lon,via,nome,
--          recapito,stato,created_at,moderato_at  → escludo recapito
revoke select on public.animali from anon, authenticated;
grant select (
  id, user_id, categoria, specie, descrizione, foto_path, lat, lon, via,
  nome, stato, created_at, moderato_at
) on public.animali to anon, authenticated;
