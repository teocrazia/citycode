-- Storage: togliere la possibilità di ELENCARE i bucket delle foto.
--
-- IL PROBLEMA. Le policy originali erano `for select using (bucket_id = '<nome>')`, senza filtro
-- e senza ruolo: valgono quindi per PUBLIC. Su `storage.objects` la SELECT governa anche `list()`,
-- perciò con la sola chiave pubblica — che sta nel bundle JavaScript, per costruzione — chiunque
-- poteva chiedere l'elenco completo dei file, cartella per cartella. Verificato dal vivo il
-- 14/08/2026: la chiamata restituiva l'intero indice del bucket `segnalazioni`.
--
-- Perché è grave anche se le foto pubblicate sono, appunto, pubbliche: i percorsi sono
-- `<user_id>/<timestamp>`, quindi l'elenco permette di RAGGRUPPARE tutte le foto della stessa
-- persona e di raccogliere in blocco anche quelle non più in bacheca. Le foto delle segnalazioni
-- rifiutate — scartate dalla moderazione proprio perché mostravano volti o targhe — erano
-- scaricabili come le altre.
--
-- LA CORREZIONE. Si rimuovono le policy di SELECT. Conseguenze verificate:
--   · `list()` e `/object/authenticated/` smettono di rispondere a chi non è service_role;
--   · `/object/public/<bucket>/<path>` continua a funzionare, perché i bucket sono `public: true`
--     e quell'endpoint non passa dalle policy → l'app non cambia di una riga (usa `getPublicUrl()`,
--     che compone la stringa lato client senza interrogare l'API);
--   · le Edge Function usano la service_role, che ignora la RLS: `foto-audit`, `account-delete` e
--     la ricompressione continuano a funzionare.
-- I percorsi restano quindi raggiungibili solo da chi li conosce già, e non sono indovinabili:
-- UUID più timestamp al millisecondo.
--
-- NB: questo non sostituisce la cancellazione dei file rifiutati (fatta a mano il 14/08 e ora
-- automatica alla moderazione). Le due cose sono complementari.

-- I nomi sono quelli originali delle rispettive migration (0002, 0007, 0021, 0024/0026):
-- attenzione, per storia è «img» e non «foto».
drop policy if exists "segn foto read"    on storage.objects;
drop policy if exists "animali foto read" on storage.objects;
drop policy if exists "eventi foto read"  on storage.objects;
drop policy if exists "storia img read"   on storage.objects;

-- verifica — dopo l'esecuzione non deve restare nessuna policy di SELECT sui bucket foto:
-- select policyname, cmd, roles
--   from pg_policies
--  where schemaname = 'storage' and tablename = 'objects'
--  order by policyname;
--
-- e questa, con la chiave PUBBLICA, deve tornare vuota o negata:
-- curl -X POST '<url>/storage/v1/object/list/segnalazioni' \
--   -H 'apikey: <anon>' -H 'Content-Type: application/json' -d '{"prefix":"","limit":3}'
--
-- mentre questa deve continuare a rispondere 200:
-- curl -I '<url>/storage/v1/object/public/segnalazioni/<percorso-noto>'
