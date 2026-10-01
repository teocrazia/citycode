-- 0088 — Il pannello admin conosce l'autore (26/09/2026).
--
-- `admin_contenuti` restituiva l'email di chi ha inviato ma non il suo id: senza, dal pannello non
-- si può scrivere alla persona (messaggi, migration 0090). Stessa funzione, una colonna in più.

drop function if exists public.admin_contenuti(text, text, text, int);
create function public.admin_contenuti(
  p_q text default null, p_filtro text default 'coda', p_tabella text default null, p_lim int default 50
)
returns table (
  tabella text, id uuid, stato text, categoria text, titolo text, testo text, luogo text, user_id uuid,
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
  select t.tabella, t.id, t.stato, t.categoria, t.titolo, t.testo, t.luogo, t.user_id, t.inizio, t.foto_path, t.foto_extra, t.video_path,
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
