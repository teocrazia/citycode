-- 0083 — Quota di caricamento foto per utente (17/09/2026). Da VERIFICA-SICUREZZA S5.
--
-- Gli invii hanno limiti per account (0080), ma lo Storage è un canale separato: si potevano
-- caricare foto senza mai inviare nulla. Nei bucket privati delle foto in attesa (0081) si
-- caricano al massimo 40 file nelle ultime 24 ore per utente: più di quanti ne servano ai limiti
-- degli invii (15 segnalazioni + 8 annunci + 15 eventi al giorno). Policy RESTRITTIVA: si somma a
-- quelle che permettono il caricamento nella propria cartella.
-- I file hanno già il limite di 2 MB e il formato immagine (0081): al massimo ~80 MB al giorno.

create or replace function public.foto_caricate_oggi() returns int
language sql stable security definer set search_path = public, storage as $$
  select count(*)::int from storage.objects o
  where o.owner = auth.uid()
    and o.bucket_id in ('segnalazioni-attesa', 'animali-attesa', 'eventi-attesa')
    and o.created_at > now() - interval '24 hours'
$$;
revoke all on function public.foto_caricate_oggi() from public, anon;
grant execute on function public.foto_caricate_oggi() to authenticated;

drop policy if exists "quota caricamento foto" on storage.objects;
create policy "quota caricamento foto" on storage.objects
  as restrictive for insert to authenticated
  with check (
    bucket_id not in ('segnalazioni-attesa', 'animali-attesa', 'eventi-attesa')
    or public.foto_caricate_oggi() < 40
  );
