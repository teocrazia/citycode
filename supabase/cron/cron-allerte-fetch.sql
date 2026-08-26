-- Schedula il cron per `allerte-fetch` (ingestion API E015 «Allerte di Protezione Civile»).
--
-- Le linee guida di Regione Lombardia (Appendice A del manuale) impongono:
--   • almeno una chiamata OGNI 15 MINUTI nella fascia 13:30–15:00 (quando escono le previsioni);
--   • almeno una chiamata ALL'ORA nel resto delle 24h, tutti i giorni.
-- Il cron gira quindi ogni 15 minuti e la Edge Function decide se chiamare davvero l'API
-- (dentro la fascia: sempre; fuori: solo all'ora piena). Così la regola vale tutto l'anno senza
-- doversi preoccupare del passaggio ora legale/solare, che qui in UTC sarebbe una noia.
--
-- Riusa il MOD_SECRET da un cron esistente. Esegui nel SQL Editor di Supabase.

do $$
declare
  v_secret text;
  v_url text := 'https://<PROJECT_REF>.supabase.co/functions/v1/allerte-fetch';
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

  if exists (select 1 from cron.job where jobname = 'allerte-fetch') then
    perform cron.unschedule('allerte-fetch');
  end if;

  perform cron.schedule(
    'allerte-fetch',
    '*/15 * * * *',
    format(
      'select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
      v_url, v_secret
    )
  );

  raise notice 'Cron allerte-fetch schedulato (ogni 15 min; la EF filtra fuori fascia).';
end $$;

-- verifica:
-- select jobname, schedule, active from cron.job where jobname = 'allerte-fetch';
