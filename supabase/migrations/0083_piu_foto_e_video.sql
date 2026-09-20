-- 0084 — Fino a 3 foto e 1 video per segnalazione e annuncio animale (17/09/2026).
--
-- `foto_path` resta la PRIMA foto (bacheca, mappa, Telegram e Facebook la usano già); le altre due
-- stanno in `foto_extra`, il video in `video_path`. Stesse regole delle foto (0080-0083):
--  - file nella cartella dell'autore, privati fino alla pubblicazione, poi spostati dal server;
--  - video: bucket dedicati da 20 MB, solo MP4, MOV e WebM (la durata massima di 30 secondi la
--    controlla l'app: il database non può leggere la durata di un video);
--  - quota: al massimo 10 video caricati in 24 ore per utente.

-- ---------------------------------------------------------------------------------------------
-- Bucket video
-- ---------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('segnalazioni-video-attesa', 'segnalazioni-video-attesa', false, 20971520, array['video/mp4', 'video/quicktime', 'video/webm']),
  ('animali-video-attesa',      'animali-video-attesa',      false, 20971520, array['video/mp4', 'video/quicktime', 'video/webm']),
  ('segnalazioni-video',        'segnalazioni-video',        true,  20971520, array['video/mp4', 'video/quicktime', 'video/webm']),
  ('animali-video',             'animali-video',             true,  20971520, array['video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------------------------
-- Policy Storage: caricamento e lettura dei file in attesa estesi ai video
-- ---------------------------------------------------------------------------------------------
drop policy if exists "foto in attesa upload" on storage.objects;
create policy "foto in attesa upload" on storage.objects for insert to authenticated
  with check (
    bucket_id in ('segnalazioni-attesa', 'animali-attesa', 'eventi-attesa', 'segnalazioni-video-attesa', 'animali-video-attesa')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "foto in attesa lettura" on storage.objects;
create policy "foto in attesa lettura" on storage.objects for select to authenticated
  using (
    bucket_id in ('segnalazioni-attesa', 'animali-attesa', 'eventi-attesa', 'segnalazioni-video-attesa', 'animali-video-attesa')
    and ((storage.foldername(name))[1] = auth.uid()::text or public.sono_admin())
  );

create or replace function public.video_caricati_oggi() returns int
language sql stable security definer set search_path = public, storage as $$
  select count(*)::int from storage.objects o
  where o.owner = auth.uid()
    and o.bucket_id in ('segnalazioni-video-attesa', 'animali-video-attesa')
    and o.created_at > now() - interval '24 hours'
$$;
revoke all on function public.video_caricati_oggi() from public, anon;
grant execute on function public.video_caricati_oggi() to authenticated;

drop policy if exists "quota caricamento video" on storage.objects;
create policy "quota caricamento video" on storage.objects
  as restrictive for insert to authenticated
  with check (
    bucket_id not in ('segnalazioni-video-attesa', 'animali-video-attesa')
    or public.video_caricati_oggi() < 10
  );

-- ---------------------------------------------------------------------------------------------
-- Colonne
-- ---------------------------------------------------------------------------------------------
alter table public.segnalazioni add column if not exists foto_extra text[] not null default '{}';
alter table public.segnalazioni add column if not exists video_path text;
alter table public.animali      add column if not exists foto_extra text[] not null default '{}';
alter table public.animali      add column if not exists video_path text;

grant insert (foto_extra, video_path) on public.segnalazioni to authenticated;
grant insert (foto_extra, video_path) on public.animali to authenticated;
-- Leggibili come la foto principale: le bacheche pubbliche le mostrano.
grant select (foto_extra, video_path) on public.segnalazioni to anon, authenticated;
grant select (foto_extra, video_path) on public.animali to anon, authenticated;

-- Un percorso valido sta nella cartella dell'autore, senza sottocartelle né «..».
create or replace function public.percorso_dell_autore(p text, uid uuid) returns boolean
language sql immutable as $$
  select p is not null and uid is not null
     and p like uid::text || '/%'
     and p not like '%..%'
     and position('/' in substr(p, length(uid::text) + 2)) = 0
$$;

create or replace function public.controlla_foto_autore() returns trigger
language plpgsql set search_path = public as $$
declare
  x text;
begin
  if NEW.foto_path is not null and not public.percorso_dell_autore(NEW.foto_path, NEW.user_id) then
    raise exception 'Foto non valida: carica di nuovo l''immagine.' using hint = 'foto_non_valida';
  end if;
  if coalesce(array_length(NEW.foto_extra, 1), 0) > 2 then
    raise exception 'Puoi allegare al massimo 3 foto.' using hint = 'foto_non_valida';
  end if;
  if coalesce(array_length(NEW.foto_extra, 1), 0) > 0 and NEW.foto_path is null then
    raise exception 'Foto non valida: carica di nuovo le immagini.' using hint = 'foto_non_valida';
  end if;
  foreach x in array coalesce(NEW.foto_extra, '{}') loop
    if not public.percorso_dell_autore(x, NEW.user_id) then
      raise exception 'Foto non valida: carica di nuovo le immagini.' using hint = 'foto_non_valida';
    end if;
  end loop;
  if NEW.video_path is not null and not public.percorso_dell_autore(NEW.video_path, NEW.user_id) then
    raise exception 'Video non valido: caricalo di nuovo.' using hint = 'foto_non_valida';
  end if;
  NEW.foto_in_attesa := NEW.foto_path is not null or NEW.video_path is not null;
  return NEW;
end $$;

-- ---------------------------------------------------------------------------------------------
-- «Le mie segnalazioni» e pannello admin: anche le foto in più e il video
-- ---------------------------------------------------------------------------------------------
drop function if exists public.mie_segnalazioni();
create function public.mie_segnalazioni()
returns table (
  id uuid, categoria text, descrizione text, foto_path text, foto_extra text[], video_path text, foto_in_attesa boolean,
  lat double precision, lon double precision, via text, nome text, facebook text, instagram text,
  stato text, risposta text, risposta_at timestamptz, moderato_at timestamptz, created_at timestamptz
)
language sql security definer set search_path = public stable as $$
  select s.id, s.categoria, s.descrizione, s.foto_path, s.foto_extra, s.video_path, s.foto_in_attesa, s.lat, s.lon, s.via, s.nome,
         s.facebook, s.instagram, s.stato, s.risposta, s.risposta_at, s.moderato_at, s.created_at
  from public.segnalazioni s
  where s.user_id = auth.uid()
  order by s.created_at desc
  limit 100;
$$;
revoke all on function public.mie_segnalazioni() from public, anon;
grant execute on function public.mie_segnalazioni() to authenticated;

drop function if exists public.admin_contenuti(text, text, text, int);
create function public.admin_contenuti(
  p_q text default null, p_filtro text default 'coda', p_tabella text default null, p_lim int default 50
)
returns table (
  tabella text, id uuid, stato text, categoria text, titolo text, testo text, luogo text,
  inizio timestamptz, foto_path text, foto_extra text[], video_path text, foto_in_attesa boolean, image_url text,
  lat double precision, lon double precision,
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
                     s.via as luogo, null::timestamptz as inizio, s.foto_path, s.foto_extra, s.video_path, s.foto_in_attesa,
                     null::text as image_url, s.lat, s.lon,
                     s.nome, s.recapito, s.user_id, s.limbo_motivo, s.created_at, s.moderato_at
              from public.segnalazioni s
    union all select 'animali', a.id, a.stato, a.categoria, a.specie, a.descrizione, a.via, null, a.foto_path, a.foto_extra, a.video_path,
                     a.foto_in_attesa, null, a.lat, a.lon,
                     a.nome, a.recapito, a.user_id, a.limbo_motivo, a.created_at, a.moderato_at
              from public.animali a
    union all select 'eventi', e.id, e.stato, e.fonte, e.titolo, e.descrizione, e.luogo, e.inizio,
                     e.image_attesa, '{}'::text[], null, e.image_attesa is not null, e.image_url, null, null,
                     e.proposto_da, null, e.user_id, e.limbo_motivo, e.created_at, e.moderato_at
              from public.eventi e
    union all select 'luoghi_proposti', l.id, l.stato, l.tipo, l.nome, l.descrizione, l.indirizzo, null, null, '{}'::text[], null, false,
                     null, l.lat, l.lng,
                     l.proposto_da, concat_ws(' · ', l.tel, l.email, l.note), l.user_id, l.limbo_motivo, l.created_at, l.moderato_at
              from public.luoghi_proposti l
    union all select 'comunicati', c.id, c.stato, c.ente, c.titolo, c.testo, c.link, null, null, '{}'::text[], null, false,
                     null, null, null,
                     c.ente, c.contatto, c.user_id, c.limbo_motivo, c.created_at, c.moderato_at
              from public.comunicati c
  )
  select t.tabella, t.id, t.stato, t.categoria, t.titolo, t.testo, t.luogo, t.inizio, t.foto_path, t.foto_extra, t.video_path,
         t.foto_in_attesa, t.image_url, t.lat, t.lon, t.nome, t.recapito, u.email::text, t.limbo_motivo, t.created_at, t.moderato_at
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
