-- 0078 — Pannello admin nell'app (14 settembre 2026).
--
-- Chi è in `amministratori` vede nell'app la sezione /admin: coda da moderare, ricerca su tutti i
-- contenuti inviati dagli utenti, gestione degli account. Le LETTURE passano da queste funzioni
-- (security definer, controllano sono_admin()); le AZIONI (approva, FB, rifiuta, risolvi, rimuovi,
-- modifica) passano dalla Edge Function segnalazioni-moderazione, la stessa del bot Telegram, che
-- verifica il token dell'utente e la stessa tabella.

create table if not exists public.amministratori (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.amministratori enable row level security;
-- Nessuna policy: nessuno la legge o la scrive dall'app. Si gestisce da SQL.

create or replace function public.sono_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from public.amministratori a where a.user_id = auth.uid())
$$;
revoke all on function public.sono_admin() from public, anon;
grant execute on function public.sono_admin() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Contenuti: una vista unica sulle 5 tabelle moderate
-- ---------------------------------------------------------------------------------------------
-- p_filtro: 'coda' (in attesa / in carico) · 'pubblicati' · 'chiusi' (risolti e rifiutati) ·
--           'limbo' · 'tutti'.  p_tabella: null = tutte.  p_q: testo, via, titolo, nome o email.
create or replace function public.admin_contenuti(
  p_q text default null, p_filtro text default 'coda', p_tabella text default null, p_lim int default 50
)
returns table (
  tabella text, id uuid, stato text, categoria text, titolo text, testo text, luogo text,
  inizio timestamptz, foto_path text, image_url text, lat double precision, lon double precision,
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
                     s.via as luogo, null::timestamptz as inizio, s.foto_path, null::text as image_url, s.lat, s.lon,
                     s.nome, s.recapito, s.user_id, s.limbo_motivo, s.created_at, s.moderato_at
              from public.segnalazioni s
    union all select 'animali', a.id, a.stato, a.categoria, a.specie, a.descrizione, a.via, null, a.foto_path, null, a.lat, a.lon,
                     a.nome, a.recapito, a.user_id, a.limbo_motivo, a.created_at, a.moderato_at
              from public.animali a
    union all select 'eventi', e.id, e.stato, e.fonte, e.titolo, e.descrizione, e.luogo, e.inizio, null, e.image_url, null, null,
                     e.proposto_da, null, e.user_id, e.limbo_motivo, e.created_at, e.moderato_at
              from public.eventi e
    union all select 'luoghi_proposti', l.id, l.stato, l.tipo, l.nome, l.descrizione, l.indirizzo, null, null, null, l.lat, l.lng,
                     l.proposto_da, concat_ws(' · ', l.tel, l.email, l.note), l.user_id, l.limbo_motivo, l.created_at, l.moderato_at
              from public.luoghi_proposti l
    union all select 'comunicati', c.id, c.stato, c.ente, c.titolo, c.testo, c.link, null, null, null, null, null,
                     c.ente, c.contatto, c.user_id, c.limbo_motivo, c.created_at, c.moderato_at
              from public.comunicati c
  )
  select t.tabella, t.id, t.stato, t.categoria, t.titolo, t.testo, t.luogo, t.inizio, t.foto_path, t.image_url, t.lat, t.lon,
         t.nome, t.recapito, u.email::text, t.limbo_motivo, t.created_at, t.moderato_at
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
    -- le proposte di eventi dei cittadini sì, i ~centinaia di eventi importati dai feed solo se cercati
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

-- ---------------------------------------------------------------------------------------------
-- Account: le stesse funzioni del bot (/utenti), aperte agli amministratori
-- ---------------------------------------------------------------------------------------------
create or replace function public.admin_cerca_utenti(q text default null, lim int default 20, solo_sospesi boolean default false)
returns table (
  user_id uuid, email text, nome text, iscritto_at timestamptz, ultimo_accesso timestamptz,
  bannato_at timestamptz, ban_motivo text, invii bigint, in_limbo bigint
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.sono_admin() then
    raise exception 'Solo per amministratori.' using errcode = '42501';
  end if;
  return query select * from public.cerca_utenti(q, lim, solo_sospesi);
end $$;
revoke all on function public.admin_cerca_utenti(text, int, boolean) from public, anon;
grant execute on function public.admin_cerca_utenti(text, int, boolean) to authenticated;

create or replace function public.admin_imposta_ban(p_user uuid, p_sospeso boolean, p_motivo text default null, p_nascondi boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.sono_admin() then
    raise exception 'Solo per amministratori.' using errcode = '42501';
  end if;
  if p_user = auth.uid() and p_sospeso then
    raise exception 'Non puoi sospendere il tuo account.';
  end if;
  return public.imposta_ban(p_user, p_sospeso, p_motivo, p_nascondi);
end $$;
revoke all on function public.admin_imposta_ban(uuid, boolean, text, boolean) from public, anon;
grant execute on function public.admin_imposta_ban(uuid, boolean, text, boolean) to authenticated;

-- Primo amministratore: METTI QUI L'EMAIL del tuo account (quello con cui accedi all'app).
-- Deve esistere in auth.users, quindi accedi almeno una volta prima di eseguire questa migration.
insert into public.amministratori (user_id)
select id from auth.users where email = 'tua.email@example.com'
on conflict do nothing;
