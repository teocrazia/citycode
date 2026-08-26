-- Schedula la lettura dello stato delle metropolitane di Milano.
--
--   • milano-metro → ogni 30 minuti, nelle ore in cui la metro è in servizio.
--
-- Cadenza consigliata: 48 letture al giorno. Il dato che conta è «la linea che prendo è in
-- servizio?», e una risposta vecchia al massimo di mezz'ora è sufficiente — mentre bussare a una
-- fonte che non ci ha dato un'API va fatto con misura. Di notte non si legge: la metro è chiusa.
--
-- 03:00-23:59 UTC copre le 05:00-01:59 italiane d'estate (e le 04:00-00:59 d'inverno), cioè tutto
-- il servizio compresi i prolungamenti del sabato sera.
--
-- Riusa il MOD_SECRET da un cron esistente. Esegui nel SQL Editor di Supabase DOPO la migration
-- 0075 e dopo il deploy della function.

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

  if exists (select 1 from cron.job where jobname = 'milano-metro') then
    perform cron.unschedule('milano-metro');
  end if;

  perform cron.schedule(
    'milano-metro', '0,30 3-23 * * *',
    format('select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
           v_base || 'milano-metro', v_secret));

  raise notice 'Cron milano-metro schedulato ogni 30 minuti, 03:00-23:30 UTC.';
end $$;

-- verifica:
-- select jobname, schedule, active from cron.job where jobname = 'milano-metro';
-- select * from public.milano_metro order by linea;
