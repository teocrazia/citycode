-- Schedula il cron giornaliero per eventi-domani-fb (promemoria Facebook "il giorno prima").
-- Riusa il MOD_SECRET da un cron esistente (header x-mod-secret), così non serve incollarlo a mano.
-- Esegui nel SQL Editor di Supabase. Orario: 16:00 UTC = 18:00 Europe/Rome d'estate.
-- A ottobre (ora solare) rischedulare con '0 17 * * *' per restare alle 18:00 italiane.

do $$
declare
  v_secret text;
  v_url text := 'https://<PROJECT_REF>.supabase.co/functions/v1/eventi-domani-fb';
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

  if exists (select 1 from cron.job where jobname = 'eventi-domani-fb') then
    perform cron.unschedule('eventi-domani-fb');
  end if;

  perform cron.schedule(
    'eventi-domani-fb',
    '0 16 * * *',
    format(
      'select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
      v_url, v_secret
    )
  );

  raise notice 'Cron eventi-domani-fb schedulato (giornaliero, 16:00 UTC = 18:00 Italia estate).';
end $$;

-- verifica:
-- select jobname, schedule, active from cron.job where jobname = 'eventi-domani-fb';
