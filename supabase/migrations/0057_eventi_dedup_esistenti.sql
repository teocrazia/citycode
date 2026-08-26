-- Vigevano.city — pulizia doppioni eventi già in tabella (one-off, idempotente).
-- Il dedup a runtime è stato rafforzato (firma esatta + fuzzy stesso-giorno in eventi-fetch),
-- ma i doppioni accumulati prima restano: li rimuovo qui. Per ogni gruppo (titolo normalizzato +
-- giorno di inizio) tengo UNA riga, preferendo la fonte strutturata dell'API ('Esempiopoli Network')
-- e poi la più vecchia; cancello le altre. Rieseguire non fa danni (niente più doppioni → no-op).
with ranked as (
  select id,
    row_number() over (
      partition by regexp_replace(lower(titolo), '[^a-z0-9]+', '', 'g'),
                   (inizio at time zone 'Europe/Rome')::date
      order by (fonte <> 'Esempiopoli Network')::int, created_at
    ) as rn
  from public.eventi
  where inizio is not null
)
delete from public.eventi where id in (select id from ranked where rn > 1);
