-- Vigevano.city — Storia: aggiunte per gallerie multi-foto + ingest atomico degli album.
-- Necessaria perché la prima 0024 creava la tabella SENZA questi campi/funzione; un secondo
-- "create table if not exists" non aggiunge le colonne → qui le aggiungiamo con ALTER (idempotente).

alter table public.storia_articoli add column if not exists images jsonb not null default '[]'::jsonb;
alter table public.storia_articoli add column if not exists tg_group text;
alter table public.storia_articoli add column if not exists notificato boolean not null default false;

-- un album (tg_group) = un solo articolo. I NULL non confliggono → i messaggi singoli creano sempre nuovo.
create unique index if not exists idx_storia_group on public.storia_articoli (tg_group);

-- Ingest atomico (chiamato dalla EF via RPC). Crea/aggiorna l'articolo del gruppo e appende le foto.
-- Ritorna l'id e se è il momento di notificare l'admin (titolo presente e non ancora notificato).
create or replace function public.storia_ingest(
  p_group text, p_url text, p_titolo text, p_contenuto text, p_autore text
) returns table(id uuid, notifica boolean)
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_notif boolean := false;
begin
  insert into public.storia_articoli (titolo, contenuto, autore, tg_group, images, image_url, stato)
  values (
    coalesce(nullif(p_titolo, ''), '(senza titolo)'),
    coalesce(p_contenuto, ''),
    p_autore, p_group,
    case when p_url is not null then jsonb_build_array(p_url) else '[]'::jsonb end,
    p_url, 'in_attesa'
  )
  on conflict (tg_group) do update set
    images    = public.storia_articoli.images || (case when p_url is not null then jsonb_build_array(p_url) else '[]'::jsonb end),
    image_url = coalesce(public.storia_articoli.image_url, p_url),
    titolo    = case when p_titolo is not null and p_titolo <> '' then p_titolo else public.storia_articoli.titolo end,
    contenuto = case when p_contenuto is not null and p_contenuto <> '' then p_contenuto else public.storia_articoli.contenuto end
  returning public.storia_articoli.id into v_id;

  update public.storia_articoli a set notificato = true
    where a.id = v_id and a.notificato = false
      and a.titolo is not null and a.titolo <> '' and a.titolo <> '(senza titolo)'
    returning true into v_notif;

  return query select v_id, coalesce(v_notif, false);
end$$;

revoke execute on function public.storia_ingest(text, text, text, text, text) from public;
grant execute on function public.storia_ingest(text, text, text, text, text) to service_role;
