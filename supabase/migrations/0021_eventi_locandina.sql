-- Vigevano.city — bucket Storage per le locandine degli eventi proposti dai cittadini.
-- Pubblico in lettura; upload solo da utenti autenticati (la proposta evento richiede login).

insert into storage.buckets (id, name, public)
values ('eventi', 'eventi', true)
on conflict (id) do nothing;

drop policy if exists "eventi foto upload" on storage.objects;
create policy "eventi foto upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'eventi');

drop policy if exists "eventi foto read" on storage.objects;
create policy "eventi foto read" on storage.objects
  for select using (bucket_id = 'eventi');
