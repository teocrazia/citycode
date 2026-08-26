-- Riepilogo serale del consumo TomTom su Telegram (bot del traffico), ogni giorno alle 21.
--
-- Da eseguire DOPO la migration 0068, nell'SQL Editor di Supabase.
--
-- PERCHÉ. TomTom non dice da API quante richieste abbiamo speso, e a quota esaurita le letture
-- falliscono in silenzio: le tratte restano all'ultimo valore noto e non parte più nessuna
-- notifica, senza che niente lo segnali. Il contatore lo teniamo noi (tabella `traffico_consumo`,
-- scritta a ogni giro) e la sera arriva il riepilogo con la proiezione a fine giornata.
--
-- ⚠️ ORA LEGALE: `0 19 * * *` è UTC, cioè le 21:00 italiane d'ESTATE. A fine ottobre, quando
-- torna l'ora solare, va cambiato in `0 20 * * *` per restare alle 21:00 (stesso accorgimento
-- già annotato per docs/cron-eventi-domani-fb.sql).
--
-- NB: il contatore si azzera a mezzanotte UTC, come la quota TomTom; alle 21 italiane la
-- giornata UTC non è ancora finita, per questo il messaggio include la proiezione.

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

  if exists (select 1 from cron.job where jobname = 'traffico-quota') then
    perform cron.unschedule('traffico-quota');
  end if;

  perform cron.schedule(
    'traffico-quota', '0 19 * * *',
    format('select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
           v_base || 'traffico?quota=1', v_secret));

  raise notice 'Cron traffico-quota schedulato: ogni giorno alle 19:00 UTC (21:00 italiane d''estate).';
end $$;

-- verifica:
-- select jobname, schedule, active from cron.job where jobname = 'traffico-quota';
-- select * from public.traffico_consumo order by giorno desc limit 7;
