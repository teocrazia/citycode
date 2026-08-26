-- Vigevano.city — Storia: ingest "bufferizzato" per chat. Telegram spezza una foto con
-- didascalia lunga (>1024 caratteri) in foto + messaggio di testo separato, e gli album
-- arrivano come messaggi distinti. Qui uniamo i messaggi ravvicinati dalla stessa chat
-- (o stesso album) in UN SOLO articolo, così foto e testo non si "sganciano".

alter table public.storia_articoli add column if not exists tg_chat text;

-- la firma precedente aveva nomi parametro diversi (p_url/p_titolo/p_contenuto): create-or-replace
-- non può rinominarli → va droppata prima (stessa lista di tipi).
drop function if exists public.storia_ingest(text, text, text, text, text);

-- nuova firma: (p_group, p_chat, p_url, p_raw, p_autore). p_raw = testo grezzo del messaggio
-- (1ª riga = titolo solo quando si crea un nuovo articolo).
create or replace function public.storia_ingest(
  p_group text, p_chat text, p_url text, p_raw text, p_autore text
) returns table(id uuid, notifica boolean)
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_notif boolean := false;
  v_titolo text := nullif(split_part(coalesce(p_raw, ''), E'\n', 1), '');
  v_resto  text := nullif(regexp_replace(coalesce(p_raw, ''), '^[^\n]*\n?', ''), '');
begin
  -- bozza da unire: stesso album, oppure ultima bozza dalla stessa chat negli ultimi 90s
  if p_group is not null then
    select a.id into v_id from public.storia_articoli a
      where a.tg_group = p_group and a.stato = 'in_attesa' limit 1;
  end if;
  if v_id is null and p_chat is not null then
    select a.id into v_id from public.storia_articoli a
      where a.tg_chat = p_chat and a.stato = 'in_attesa'
        and a.created_at > now() - interval '90 seconds'
      order by a.created_at desc limit 1;
  end if;

  if v_id is null then
    begin
      insert into public.storia_articoli (titolo, contenuto, autore, tg_group, tg_chat, images, image_url, stato)
      values (
        coalesce(v_titolo, '(senza titolo)'), coalesce(v_resto, ''),
        p_autore, p_group, p_chat,
        case when p_url is not null then jsonb_build_array(p_url) else '[]'::jsonb end,
        p_url, 'in_attesa')
      returning public.storia_articoli.id into v_id;
    exception when unique_violation then
      -- corsa tra foto dello stesso album: l'altra ha già creato la riga
      select a.id into v_id from public.storia_articoli a
        where a.tg_group = p_group and a.stato = 'in_attesa' limit 1;
    end;
  end if;

  if v_id is not null then
    update public.storia_articoli a set
      images = case when p_url is not null then a.images || jsonb_build_array(p_url) else a.images end,
      image_url = coalesce(a.image_url, p_url),
      titolo = case when (a.titolo is null or a.titolo = '' or a.titolo = '(senza titolo)') and v_titolo is not null
                    then v_titolo else a.titolo end,
      contenuto = case
        when coalesce(p_raw, '') = '' then a.contenuto
        when (a.titolo is null or a.titolo = '' or a.titolo = '(senza titolo)')
          then trim(both E'\n' from coalesce(a.contenuto, '') || E'\n' || coalesce(v_resto, ''))
        else trim(both E'\n' from coalesce(a.contenuto, '') || E'\n' || p_raw)
      end
    where a.id = v_id
      and (a.titolo is null or a.titolo = '' or a.titolo = '(senza titolo)'
           or coalesce(a.contenuto, '') = '' or p_url is not null
           or position(p_raw in coalesce(a.contenuto, '')) = 0);  -- evita doppioni se rielaborato
  end if;

  update public.storia_articoli a set notificato = true
    where a.id = v_id and a.notificato = false
      and a.titolo is not null and a.titolo <> '' and a.titolo <> '(senza titolo)'
    returning true into v_notif;

  return query select v_id, coalesce(v_notif, false);
end$$;

revoke execute on function public.storia_ingest(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.storia_ingest(text, text, text, text, text) to service_role;
