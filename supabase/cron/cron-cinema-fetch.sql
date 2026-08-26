-- Schedula i cron della programmazione cinema (Movie Planet Parona).
--
--   • cinema-fetch          → ogni giorno, silenzioso (la programmazione cambia di settimana in settimana)
--   • cinema-fetch-recap    → una volta a settimana, con ?notifica=1: manda un riepilogo al bot di
--                             moderazione su Telegram (quanti film/proiezioni trovati, o l'errore),
--                             così ci si accorge se lo scraping smette di funzionare (va a 0).
--
-- Riusa il MOD_SECRET da un cron esistente. Esegui nel SQL Editor di Supabase.

do $$
declare
  v_secret text;
  v_base   text := 'https://<PROJECT_REF>.supabase.co/functions/v1/';
begin
  select coalesce(
           (regexp_match(command, '''x-mod-secret''\s*,\s*''([^'']+)'''))[1],
           (regexp_match(command, '"x-mod-secret"\s*:\s*"([^"]+)"'))[1]
         )
    into v_secret
  from cron.job
  where command like '%x-mod-secret%'
  limit 1;

  if v_secret is null then
    raise exception 'MOD_SECRET non trovato nei cron esistenti — passamelo e te lo metto a mano';
  end if;

  if exists (select 1 from cron.job where jobname = 'cinema-fetch') then
    perform cron.unschedule('cinema-fetch');
  end if;
  if exists (select 1 from cron.job where jobname = 'cinema-fetch-recap') then
    perform cron.unschedule('cinema-fetch-recap');
  end if;

  -- 04:00 UTC = 06:00 in Italia d'estate: prima che qualcuno consulti la programmazione al mattino.
  perform cron.schedule(
    'cinema-fetch', '0 4 * * *',
    format('select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
           v_base || 'cinema-fetch', v_secret));

  -- Lunedì 06:05 IT (estate): dopo il fetch giornaliero della stessa mattina, un riepilogo settimanale.
  perform cron.schedule(
    'cinema-fetch-recap', '5 4 * * 1',
    format('select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
           v_base || 'cinema-fetch?notifica=1', v_secret));

  raise notice 'Cron cinema-fetch (giornaliero) e cinema-fetch-recap (settimanale, lun) schedulati.';
end $$;

-- verifica:
-- select jobname, schedule, active from cron.job where jobname like 'cinema-fetch%';
