--
-- citycode — STORAGE: bucket e policy (schema "storage")
--
-- Complemento di schema.sql (che copre solo lo schema "public"): il dump di
-- Supabase non include i bucket. Questo file riproduce lo stato FINALE a cui
-- arrivano le migration. Da eseguire nell'SQL Editor dopo schema.sql.
--

-- Bucket pubblici: i file si servono via /object/public/<bucket>/<path>
-- (l'app costruisce l'URL client-side con getPublicUrl(), senza interrogare l'API).
insert into storage.buckets (id, name, public) values
  ('segnalazioni', 'segnalazioni', true),
  ('animali',      'animali',      true),
  ('eventi',       'eventi',       true),
  ('storia',       'storia',       true)
on conflict (id) do nothing;

-- Upload: solo utenti autenticati, ciascuno nel proprio bucket di destinazione.
drop policy if exists "segn foto upload" on storage.objects;
create policy "segn foto upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'segnalazioni');

drop policy if exists "animali foto upload" on storage.objects;
create policy "animali foto upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'animali');

drop policy if exists "eventi foto upload" on storage.objects;
create policy "eventi foto upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'eventi');

-- (il bucket 'storia' è scritto solo dalla Edge Function con service_role: niente policy di upload)

-- Cancellazione: l'autore può togliere le proprie foto (usato dalla cancellazione account).
drop policy if exists "segn foto delete" on storage.objects;
create policy "segn foto delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'segnalazioni' and owner = auth.uid());

-- ⚠️ NESSUNA policy di SELECT, di proposito (lezione dell'app originale).
-- Su storage.objects la SELECT governa anche list(): una policy
-- `for select using (bucket_id = '...')` senza ruolo vale per PUBLIC e permette
-- a chiunque, con la sola chiave pubblica del bundle, di scaricare l'INDICE
-- completo dei file — e siccome i percorsi sono <user_id>/<timestamp>, di
-- raggruppare tutte le foto della stessa persona. I bucket sono `public`,
-- quindi i singoli file restano scaricabili dall'URL diretto: è l'elenco che
-- deve restare chiuso. Non aggiungere policy di SELECT su questi bucket.
