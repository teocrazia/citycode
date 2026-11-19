-- Schedula il cron per `locali-osm` (bar e ristoranti da OpenStreetMap, migration 0090).
--
-- Una volta a settimana basta: i locali su OSM cambiano lentamente e i server Overpass pubblici
-- vanno usati con moderazione. Gira il lunedì alle 4:30 UTC.
--
-- Riusa il MOD_SECRET da un cron esistente. Esegui nel SQL Editor di Supabase dopo aver deployato
-- la function (`npx supabase functions deploy locali-osm --no-verify-jwt`). Per riempire subito la
-- tabella senza aspettare lunedì, chiamala una volta a mano:
--   curl -X POST https://<PROJECT_REF>.supabase.co/functions/v1/locali-osm -H "x-mod-secret: <MOD_SECRET>"

do $$
declare
  v_secret text;
  v_url text := 'https://<PROJECT_REF>.supabase.co/functions/v1/locali-osm';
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

  if exists (select 1 from cron.job where jobname = 'locali-osm') then
    perform cron.unschedule('locali-osm');
  end if;

  perform cron.schedule(
    'locali-osm',
    '30 4 * * 1',
    format(
      'select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
      v_url, v_secret
    )
  );

  raise notice 'Cron locali-osm schedulato (lunedì 4:30 UTC).';
end $$;

-- verifica:
-- select jobname, schedule, active from cron.job where jobname = 'locali-osm';
