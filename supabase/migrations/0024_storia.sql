-- Vigevano.city — sezione Storia: articoli editoriali pubblicati da una pagina partner
-- (es. una pagina locale di storia del territorio) tramite un bot Telegram DEDICATO, con
-- approvazione dell'admin. Il partner manda al bot un messaggio (prima riga = titolo, resto =
-- testo) con foto facoltative (anche album multi-foto). Arriva all'admin per l'ok → diventa
-- 'pubblicato' e compare in app; con "Approva + FB" viene anche postato sulla pagina Facebook
-- (con credito alla pagina partner).

create table if not exists public.storia_articoli (
  id          uuid primary key default gen_random_uuid(),
  titolo      text not null,
  contenuto   text not null,
  image_url   text,                 -- copertina (= prima foto)
  images      jsonb not null default '[]'::jsonb,  -- galleria completa (array di URL)
  autore      text,                 -- nome della pagina/persona che lo invia (solo display)
  tg_group    text,                 -- media_group_id di Telegram, per raggruppare gli album
  notificato  boolean not null default false,      -- evita doppie notifiche admin sugli album
  stato       text not null default 'in_attesa'
              check (stato in ('in_attesa', 'pubblicato', 'rifiutato')),
  created_at  timestamptz not null default now(),
  moderato_at timestamptz
);

create index if not exists idx_storia_pub on public.storia_articoli (stato, created_at desc);
-- un album (tg_group) = un solo articolo. NB: i NULL non confliggono → i messaggi singoli
-- (senza media_group_id) creano sempre un nuovo articolo.
create unique index if not exists idx_storia_group on public.storia_articoli (tg_group);

alter table public.storia_articoli enable row level security;

-- lettura pubblica: solo gli articoli pubblicati. Scrittura solo service_role (Edge Function bot).
drop policy if exists "storia public read" on public.storia_articoli;
create policy "storia public read" on public.storia_articoli
  for select using (stato = 'pubblicato');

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

  -- notifica una sola volta, quando l'articolo ha un titolo vero
  update public.storia_articoli a set notificato = true
    where a.id = v_id and a.notificato = false
      and a.titolo is not null and a.titolo <> '' and a.titolo <> '(senza titolo)'
    returning true into v_notif;

  return query select v_id, coalesce(v_notif, false);
end$$;

revoke execute on function public.storia_ingest(text, text, text, text, text) from public;
grant execute on function public.storia_ingest(text, text, text, text, text) to service_role;

-- bucket Storage per le immagini degli articoli (pubblico in lettura; scrive solo la EF service_role).
insert into storage.buckets (id, name, public)
values ('storia', 'storia', true)
on conflict (id) do nothing;

drop policy if exists "storia img read" on storage.objects;
create policy "storia img read" on storage.objects
  for select using (bucket_id = 'storia');
