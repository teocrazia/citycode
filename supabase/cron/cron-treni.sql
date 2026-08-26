-- Schedula i cron dei treni Trenord (via API E015).
--
--   • treni-static   → una volta al giorno (l'orario cambia di rado; lo ZIP è ~1,6 MB)
--   • treni-realtime → ogni minuto (ritardi e soppressioni)
--
-- ⚠️ La policy Trenord dice che «le tempistiche di aggiornamento vanno concordate con Trenord»:
-- il minuto è una scelta ragionevole (il feed dichiara un timestamp che si muove ogni ~60s), ma va
-- confermata per iscritto. Se Trenord chiede una cadenza diversa, si cambia solo lo schedule qui.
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

  if exists (select 1 from cron.job where jobname = 'treni-static') then
    perform cron.unschedule('treni-static');
  end if;
  if exists (select 1 from cron.job where jobname = 'treni-realtime') then
    perform cron.unschedule('treni-realtime');
  end if;

  -- 03:20 UTC = 05:20 in Italia d'estate: orario tranquillo, prima dei primi treni del mattino.
  perform cron.schedule(
    'treni-static', '20 3 * * *',
    format('select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
           v_base || 'treni-static', v_secret));

  perform cron.schedule(
    'treni-realtime', '* * * * *',
    format('select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
           v_base || 'treni-realtime', v_secret));

  raise notice 'Cron treni-static (giornaliero) e treni-realtime (ogni minuto) schedulati.';
end $$;

-- Primo popolamento (treni-realtime fallisce con 409 finché treni_corse è vuota):
--   select net.http_post(url:='https://<PROJECT_REF>.supabase.co/functions/v1/treni-static',
--     headers:=jsonb_build_object('Content-Type','application/json','x-mod-secret','<MOD_SECRET>'), body:='{}'::jsonb);

-- verifica:
-- select jobname, schedule, active from cron.job where jobname like 'treni-%';
