-- Schedula il cron per allerte-push (notifiche Protezione Civile).
-- Riusa il MOD_SECRET da un cron esistente che già chiama una EF con header x-mod-secret,
-- così non devi incollare il secret a mano. Esegui nel SQL Editor di Supabase.

do $$
declare
  v_secret text;
  v_url text := 'https://<PROJECT_REF>.supabase.co/functions/v1/allerte-push';
begin
  -- estrae il valore di x-mod-secret da un cron esistente (gestisce sia stile
  -- jsonb_build_object('x-mod-secret','VALORE') sia JSON "x-mod-secret":"VALORE")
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

  -- evita doppioni se rilanci lo script
  if exists (select 1 from cron.job where jobname = 'allerte-push') then
    perform cron.unschedule('allerte-push');
  end if;

  perform cron.schedule(
    'allerte-push',
    '*/30 * * * *',
    format(
      'select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
      v_url, v_secret
    )
  );

  raise notice 'Cron allerte-push schedulato (ogni 30 min).';
end $$;

-- verifica:
-- select jobname, schedule, active from cron.job where jobname = 'allerte-push';
