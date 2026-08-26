-- Componente di caching E015: cron che aggiornano `e015_cache`.
--
-- Da eseguire DOPO la migration 0071, nell'SQL Editor di Supabase.
--
-- PERCHÉ. Le Linee Guida E015 (§3.2.1) prescrivono una componente di caching fra i servizi E015 e
-- l'app: deve invocare le API **periodicamente** e riproporre i dati memorizzati, così che ogni
-- azione dell'utente finale non si traduca in una nuova chiamata al Service Provider.
-- Da qui in poi le Edge Function interrogano E015 SOLO quando le chiama questo cron (che passa
-- `x-mod-secret`); l'app legge la tabella.
--
-- ⚠️ CADENZE — da allineare alla «Frequenza di aggiornamento» dichiarata nel descrittore di
-- ciascun servizio (foglio «Funz., interfaccia e data model»). Quelle qui sotto sono scelte
-- prudenti in attesa di verificare i descrittori:
--   · ricaricaev  ogni 10 min — è l'unico con stato in tempo reale (colonnina libera/occupata)
--   · rem         ogni 30 min — ARPA pubblica misure orarie, mezz'ora è già più fitto del dato
--   · infoaria    ogni ora    — le limitazioni antismog sono una decisione giornaliera
--
-- Gli altri servizi E015 (Allerte, Eventi locali, Trenord) erano già conformi: passano da un
-- cron che scrive su tabelle nostre, hanno i loro file `docs/cron-*.sql`.

do $$
declare
  v_secret text;
  v_base   text := 'https://<PROJECT_REF>.supabase.co/functions/v1/';
  v_job    record;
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

  for v_job in select jobname from cron.job where jobname in ('e015-ricaricaev','e015-rem','e015-infoaria')
  loop
    perform cron.unschedule(v_job.jobname);
  end loop;

  perform cron.schedule('e015-ricaricaev', '*/10 * * * *',
    format('select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
           v_base || 'colonnine-ricaricaev', v_secret));

  perform cron.schedule('e015-rem', '*/30 * * * *',
    format('select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
           v_base || 'rem', v_secret));

  perform cron.schedule('e015-infoaria', '7 * * * *',
    format('select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
           v_base || 'infoaria', v_secret));

  raise notice 'Cron e015-ricaricaev (10 min), e015-rem (30 min), e015-infoaria (oraria) schedulati.';
end $$;

-- verifica (dopo qualche minuto tutte e tre le righe devono comparire):
-- select servizio, aggiornato_at from public.e015_cache order by servizio;
-- select jobname, schedule, active from cron.job where jobname like 'e015-%';
