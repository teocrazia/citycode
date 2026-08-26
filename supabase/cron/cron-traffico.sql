-- Traffico: cron ogni 5 minuti (era ogni 15).
--
-- Da eseguire DOPO la migration 0067, nell'SQL Editor di Supabase.
--
-- PERCHÉ 5 MINUTI. A ogni giro la Edge Function legge gli incidenti (UNA sola richiesta TomTom per
-- tutta l'area, indipendente dal numero di tratte) e rinfresca il flusso solo delle tratte
-- "scadute" secondo `traffico.flow_ogni_min` (30 min per Milano e Pavia, 60 per le altre).
-- Così le notifiche di incidente e strada chiusa arrivano fino a 3 volte più in fretta, mentre il
-- consumo TomTom scende da ~2.496 a ~1.200 chiamate al giorno (dal 100% al 48% della quota free).
--
-- Il job precedente viene rimosso qualunque nome abbia: cerca fra i cron quello che chiama
-- la funzione `traffico`.

do $$
declare
  v_secret  text;
  v_vecchio text;
  v_base    text := 'https://<PROJECT_REF>.supabase.co/functions/v1/';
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

  -- rimuove il vecchio job del traffico, comunque si chiami
  for v_vecchio in
    select jobname from cron.job
     where command like '%/functions/v1/traffico%'
  loop
    perform cron.unschedule(v_vecchio);
    raise notice 'rimosso cron precedente: %', v_vecchio;
  end loop;

  perform cron.schedule(
    'traffico', '*/5 * * * *',
    format('select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
           v_base || 'traffico', v_secret));

  raise notice 'Cron traffico schedulato ogni 5 minuti.';
end $$;

-- verifica:
-- select jobname, schedule, active from cron.job where jobname = 'traffico';
--
-- controllo del consumo, dopo qualche giro (chiamateFlow deve stare quasi sempre a 0 e salire
-- solo quando una tratta scade):
-- select id, flow_ogni_min, flow_agg_at from public.traffico order by flow_ogni_min, id;
