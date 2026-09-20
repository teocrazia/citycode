-- 0081 — Foto degli utenti private fino all'approvazione + limiti di peso e formato (17/09/2026).
-- Da docs/VERIFICA-SICUREZZA-2026-09-15.md, S3.
--
-- PRIMA: la foto andava subito nel bucket pubblico (segnalazioni/animali/eventi). Chi conosceva
-- l'indirizzo poteva vederla anche se poi veniva rifiutata, e non c'erano limiti di peso o formato.
--
-- ADESSO:
--  - il browser carica nei bucket PRIVATI «<bucket>-attesa», nella propria cartella <user_id>/;
--  - la foto è leggibile solo dall'autore e dagli amministratori (URL firmati a tempo);
--  - quando il contenuto diventa visibile al pubblico il server la sposta nel bucket pubblico con
--    lo stesso percorso (segnalazioni-moderazione, `_shared/foto-attesa.ts`); al rifiuto la cancella;
--  - nei bucket pubblici scrive solo il server;
--  - massimo 2 MB, solo JPEG, PNG e WebP, in tutti e sei i bucket degli utenti.
--
-- `foto_in_attesa` dice dove sta la foto di una riga. Lo imposta il trigger all'inserimento (l'utente
-- non può scriverlo) e lo spegne il server quando la sposta. Le righe già esistenti hanno le foto
-- nei bucket pubblici: restano false.

-- ---------------------------------------------------------------------------------------------
-- Bucket
-- ---------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('segnalazioni-attesa', 'segnalazioni-attesa', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('animali-attesa',      'animali-attesa',      false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('eventi-attesa',       'eventi-attesa',       false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

update storage.buckets
   set file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id in ('segnalazioni', 'animali', 'eventi');

-- ---------------------------------------------------------------------------------------------
-- Policy Storage
-- ---------------------------------------------------------------------------------------------
-- Nei bucket pubblici non carica più nessun utente: solo il server (service role, fuori dalle policy).
drop policy if exists "segn foto upload"    on storage.objects;
drop policy if exists "animali foto upload" on storage.objects;
drop policy if exists "eventi foto upload"  on storage.objects;

drop policy if exists "foto in attesa upload" on storage.objects;
create policy "foto in attesa upload" on storage.objects for insert to authenticated
  with check (
    bucket_id in ('segnalazioni-attesa', 'animali-attesa', 'eventi-attesa')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Lettura (serve a creare l'URL firmato): l'autore la sua cartella, gli amministratori tutto.
drop policy if exists "foto in attesa lettura" on storage.objects;
create policy "foto in attesa lettura" on storage.objects for select to authenticated
  using (
    bucket_id in ('segnalazioni-attesa', 'animali-attesa', 'eventi-attesa')
    and ((storage.foldername(name))[1] = auth.uid()::text or public.sono_admin())
  );
-- La policy restrittiva «upload vietato agli account sospesi» (0076) vale anche qui.

-- ---------------------------------------------------------------------------------------------
-- Dove sta la foto
-- ---------------------------------------------------------------------------------------------
alter table public.segnalazioni add column if not exists foto_in_attesa boolean not null default false;
alter table public.animali      add column if not exists foto_in_attesa boolean not null default false;
-- Eventi proposti: la locandina in attesa è un percorso nel bucket privato; image_url (pubblico)
-- si valorizza solo all'approvazione.
alter table public.eventi add column if not exists image_attesa text;

-- Il trigger della 0080 controlla già che la foto stia nella cartella dell'autore: ora segna anche
-- che è in attesa, qualunque cosa mandi il browser.
create or replace function public.controlla_foto_autore() returns trigger
language plpgsql set search_path = public as $$
begin
  if NEW.foto_path is not null and (
       NEW.user_id is null
       or NEW.foto_path not like NEW.user_id::text || '/%'
       or NEW.foto_path like '%..%'
       or position('/' in substr(NEW.foto_path, length(NEW.user_id::text) + 2)) > 0
     ) then
    raise exception 'Foto non valida: carica di nuovo l''immagine.' using hint = 'foto_non_valida';
  end if;
  NEW.foto_in_attesa := NEW.foto_path is not null;
  return NEW;
end $$;

-- «Le mie segnalazioni» deve sapere se la foto è ancora privata (URL firmato) o già pubblica.
drop function if exists public.mie_segnalazioni();
create function public.mie_segnalazioni()
returns table (
  id uuid, categoria text, descrizione text, foto_path text, foto_in_attesa boolean,
  lat double precision, lon double precision, via text, nome text, facebook text, instagram text,
  stato text, risposta text, risposta_at timestamptz, moderato_at timestamptz, created_at timestamptz
)
language sql security definer set search_path = public stable as $$
  select s.id, s.categoria, s.descrizione, s.foto_path, s.foto_in_attesa, s.lat, s.lon, s.via, s.nome,
         s.facebook, s.instagram, s.stato, s.risposta, s.risposta_at, s.moderato_at, s.created_at
  from public.segnalazioni s
  where s.user_id = auth.uid()
  order by s.created_at desc
  limit 100;
$$;
revoke all on function public.mie_segnalazioni() from public, anon;
grant execute on function public.mie_segnalazioni() to authenticated;

-- Pannello admin: stessa informazione.
drop function if exists public.admin_contenuti(text, text, text, int);
create function public.admin_contenuti(
  p_q text default null, p_filtro text default 'coda', p_tabella text default null, p_lim int default 50
)
returns table (
  tabella text, id uuid, stato text, categoria text, titolo text, testo text, luogo text,
  inizio timestamptz, foto_path text, foto_in_attesa boolean, image_url text, lat double precision, lon double precision,
  nome text, recapito text, email text, limbo_motivo text, created_at timestamptz, moderato_at timestamptz
)
language plpgsql stable security definer set search_path = public, auth as $$
declare
  q text := nullif(trim(coalesce(p_q, '')), '');
begin
  if not public.sono_admin() then
    raise exception 'Solo per amministratori.' using errcode = '42501';
  end if;

  return query
  with tutto as (
              select 'segnalazioni'::text as tabella, s.id, s.stato, s.categoria, null::text as titolo, s.descrizione as testo,
                     s.via as luogo, null::timestamptz as inizio, s.foto_path, s.foto_in_attesa, null::text as image_url, s.lat, s.lon,
                     s.nome, s.recapito, s.user_id, s.limbo_motivo, s.created_at, s.moderato_at
              from public.segnalazioni s
    union all select 'animali', a.id, a.stato, a.categoria, a.specie, a.descrizione, a.via, null, a.foto_path, a.foto_in_attesa, null, a.lat, a.lon,
                     a.nome, a.recapito, a.user_id, a.limbo_motivo, a.created_at, a.moderato_at
              from public.animali a
    union all select 'eventi', e.id, e.stato, e.fonte, e.titolo, e.descrizione, e.luogo, e.inizio,
                     e.image_attesa, e.image_attesa is not null, e.image_url, null, null,
                     e.proposto_da, null, e.user_id, e.limbo_motivo, e.created_at, e.moderato_at
              from public.eventi e
    union all select 'luoghi_proposti', l.id, l.stato, l.tipo, l.nome, l.descrizione, l.indirizzo, null, null, false, null, l.lat, l.lng,
                     l.proposto_da, concat_ws(' · ', l.tel, l.email, l.note), l.user_id, l.limbo_motivo, l.created_at, l.moderato_at
              from public.luoghi_proposti l
    union all select 'comunicati', c.id, c.stato, c.ente, c.titolo, c.testo, c.link, null, null, false, null, null, null,
                     c.ente, c.contatto, c.user_id, c.limbo_motivo, c.created_at, c.moderato_at
              from public.comunicati c
  )
  select t.tabella, t.id, t.stato, t.categoria, t.titolo, t.testo, t.luogo, t.inizio, t.foto_path, t.foto_in_attesa, t.image_url,
         t.lat, t.lon, t.nome, t.recapito, u.email::text, t.limbo_motivo, t.created_at, t.moderato_at
  from tutto t
  left join auth.users u on u.id = t.user_id
  where (p_tabella is null or t.tabella = p_tabella)
    and case coalesce(p_filtro, 'coda')
          when 'coda' then t.stato in ('in_attesa', 'in_carico')
          when 'pubblicati' then t.stato in ('pubblicata', 'pubblicato')
          when 'chiusi' then t.stato in ('risolta', 'rifiutata', 'rifiutato')
          when 'limbo' then t.stato = 'limbo'
          else true
        end
    and (t.tabella <> 'eventi' or t.user_id is not null or q is not null or p_filtro = 'coda')
    and (q is null
         or t.id::text = q
         or concat_ws(' ', t.titolo, t.testo, t.luogo, t.nome, t.categoria, u.email) ilike '%' || q || '%')
  order by case when p_filtro = 'coda' then t.created_at end asc,
           t.created_at desc
  limit greatest(1, least(coalesce(p_lim, 50), 200));
end $$;
revoke all on function public.admin_contenuti(text, text, text, int) from public, anon;
grant execute on function public.admin_contenuti(text, text, text, int) to authenticated;

-- «I miei annunci» (animali) legge la tabella direttamente: serve il permesso sulla nuova colonna.
-- Non è un dato sensibile: dice solo se la foto è ancora privata.
grant select (foto_in_attesa) on public.animali to authenticated;
