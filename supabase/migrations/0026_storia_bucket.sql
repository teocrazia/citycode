-- Vigevano.city — Storia: assicura il bucket Storage 'storia' (le foto degli articoli).
-- Necessaria perché in alcuni DB la 0024 è stata eseguita senza la parte del bucket → la EF
-- non riusciva a caricare le immagini (image_url restava null). Idempotente.

insert into storage.buckets (id, name, public)
values ('storia', 'storia', true)
on conflict (id) do nothing;

drop policy if exists "storia img read" on storage.objects;
create policy "storia img read" on storage.objects
  for select using (bucket_id = 'storia');
